import { describe, expect, it } from "vitest";
import { allocateFifo } from "@/server/domain/allocation";
import { deriveBedState, summarizeOccupancy } from "@/server/domain/beds";
import { cycleInvoiceDates, invoiceStatusFor, prorateRent, transferRentDifference } from "@/server/domain/billing";
import {
  dueDateForPeriod,
  isValidPeriod,
  parseDateOnly,
  periodBounds,
  shiftPeriod,
  todayDateOnly,
} from "@/server/domain/dates";
import { formatINR, parseRupees, paiseToRupeeInput, roundToRupee } from "@/server/domain/money";
import { computeExitDate, computeSettlement, depositHeld, SettlementRuleError } from "@/server/domain/settlement";

const d = (value: string) => parseDateOnly(value)!;

describe("money", () => {
  it.each([
    ["1500", 150000],
    ["1,500.5", 150050],
    ["₹ 8,500.75", 850075],
    ["0", 0],
    [1200, 120000],
  ])("parses %s", (input, expected) => {
    expect(parseRupees(input)).toBe(expected);
  });

  it.each(["", "abc", "-100", "1.234", "1e5", "12345678901"])("rejects %s", (input) => {
    expect(parseRupees(input)).toBeNull();
  });

  it("formats rupees the Indian way", () => {
    expect(formatINR(12345600)).toBe("₹1,23,456");
    expect(formatINR(150050)).toBe("₹1,500.50");
  });

  it("round-trips form values", () => {
    expect(paiseToRupeeInput(150050)).toBe("1500.50");
    expect(paiseToRupeeInput(150000)).toBe("1500");
  });

  it("rounds half away from zero to whole rupees", () => {
    expect(roundToRupee(150049)).toBe(150000);
    expect(roundToRupee(150050)).toBe(150100);
    expect(roundToRupee(-150050)).toBe(-150100);
  });
});

describe("dates", () => {
  it("rejects impossible calendar dates", () => {
    expect(parseDateOnly("2026-02-30")).toBeNull();
    expect(parseDateOnly("2026-13-01")).toBeNull();
    expect(parseDateOnly("2028-02-29")).not.toBeNull();
  });

  it("knows month lengths including leap years", () => {
    expect(periodBounds("2026-02").days).toBe(28);
    expect(periodBounds("2028-02").days).toBe(29);
    expect(periodBounds("2026-12").days).toBe(31);
  });

  it("shifts periods across year boundaries", () => {
    expect(shiftPeriod("2026-12", 1)).toBe("2027-01");
    expect(shiftPeriod("2027-01", -2)).toBe("2026-11");
  });

  it("clamps the due day to the month length", () => {
    expect(dueDateForPeriod("2026-02", 31).toISOString().slice(0, 10)).toBe("2026-02-28");
    expect(dueDateForPeriod("2026-03", 5).toISOString().slice(0, 10)).toBe("2026-03-05");
  });

  it("evaluates today in IST, not UTC", () => {
    // 20:00 UTC on 10 Dec is 01:30 on 11 Dec in India.
    expect(todayDateOnly(new Date("2026-12-10T20:00:00Z")).toISOString().slice(0, 10)).toBe("2026-12-11");
  });

  it("validates billing periods", () => {
    expect(isValidPeriod("2026-12")).toBe(true);
    expect(isValidPeriod("2026-00")).toBe(false);
    expect(isValidPeriod("26-12")).toBe(false);
  });
});

describe("rent proration (FR-07)", () => {
  const rent = 900000; // ₹9,000

  it("charges the full rent for a full month", () => {
    const result = prorateRent({ monthlyRentPaise: rent, stayStart: d("2026-01-10"), stayEnd: null, period: "2026-03" });
    expect(result).toMatchObject({ billableDays: 31, amountPaise: rent, isFullPeriod: true });
  });

  it("prorates a mid-month arrival", () => {
    // 16th–30th November = 15 of 30 days.
    const result = prorateRent({ monthlyRentPaise: rent, stayStart: d("2026-11-16"), stayEnd: null, period: "2026-11" });
    expect(result).toMatchObject({ billableDays: 15, amountPaise: 450000, isFullPeriod: false });
  });

  it("prorates a mid-month departure (end date inclusive)", () => {
    const result = prorateRent({
      monthlyRentPaise: rent,
      stayStart: d("2026-01-01"),
      stayEnd: d("2026-02-14"),
      period: "2026-02",
    });
    expect(result).toMatchObject({ billableDays: 14, amountPaise: 450000 });
  });

  it("returns zero outside the stay", () => {
    expect(
      prorateRent({ monthlyRentPaise: rent, stayStart: d("2026-05-01"), stayEnd: null, period: "2026-04" }).amountPaise,
    ).toBe(0);
  });

  it("rounds odd fractions to the nearest rupee", () => {
    // ₹7,000 × 10/31 = ₹2,258.06 → ₹2,258
    const result = prorateRent({ monthlyRentPaise: 700000, stayStart: d("2026-12-22"), stayEnd: null, period: "2026-12" });
    expect(result.amountPaise).toBe(225800);
  });

  it("charges only the rent difference for a mid-month transfer", () => {
    // Moving from ₹6,000 to ₹9,000 on 16 Nov: 15 remaining days of 30.
    expect(
      transferRentDifference({ oldRentPaise: 600000, newRentPaise: 900000, effectiveDate: d("2026-11-16"), period: "2026-11" }),
    ).toEqual({ remainingDays: 15, amountPaise: 150000 });
    // Moving to a cheaper bed yields a credit.
    expect(
      transferRentDifference({ oldRentPaise: 900000, newRentPaise: 600000, effectiveDate: d("2026-11-16"), period: "2026-11" })
        .amountPaise,
    ).toBe(-150000);
  });

  it("derives invoice status", () => {
    expect(invoiceStatusFor(1000, 0)).toBe("ISSUED");
    expect(invoiceStatusFor(1000, 400)).toBe("PARTIAL");
    expect(invoiceStatusFor(1000, 1000)).toBe("PAID");
    expect(invoiceStatusFor(0, 0)).toBe("PAID");
    expect(invoiceStatusFor(1000, 1000, true)).toBe("VOID");
  });
});

describe("FIFO payment allocation (FR-09)", () => {
  const invoices = [
    { id: "feb", number: "INV-2", dueDate: d("2026-02-05"), outstandingPaise: 5000 },
    { id: "jan", number: "INV-1", dueDate: d("2026-01-05"), outstandingPaise: 3000 },
    { id: "mar", number: "INV-3", dueDate: d("2026-03-05"), outstandingPaise: 4000 },
  ];

  it("pays the oldest invoice first", () => {
    expect(allocateFifo(6000, invoices)).toEqual({
      allocations: [
        { invoiceId: "jan", amountPaise: 3000 },
        { invoiceId: "feb", amountPaise: 3000 },
      ],
      remainingPaise: 0,
    });
  });

  it("keeps the excess as advance credit", () => {
    const result = allocateFifo(15000, invoices);
    expect(result.allocations).toHaveLength(3);
    expect(result.remainingPaise).toBe(3000);
  });

  it("ignores settled invoices and handles nothing to pay", () => {
    expect(allocateFifo(1000, [{ ...invoices[0], outstandingPaise: 0 }])).toEqual({ allocations: [], remainingPaise: 1000 });
    expect(allocateFifo(0, invoices).allocations).toEqual([]);
  });

  it("rejects invalid amounts", () => {
    expect(() => allocateFifo(-1, invoices)).toThrow();
    expect(() => allocateFifo(10.5, invoices)).toThrow();
  });
});

describe("deposit settlement (FR-10)", () => {
  it("matches the PRD example: 10,000 deposit − 2,000 deductions = 8,000 refund", () => {
    expect(
      computeSettlement({
        depositHeldPaise: 1_000_000,
        deductions: [{ description: "Broken chair", amountPaise: 200_000 }],
        outstandingDuesPaise: 0,
        applyDepositToDues: false,
      }),
    ).toEqual({ deductionsPaise: 200_000, appliedToDuesPaise: 0, refundPaise: 800_000 });
  });

  it("applies the remaining deposit to unpaid dues when asked", () => {
    expect(
      computeSettlement({
        depositHeldPaise: 1_000_000,
        deductions: [{ description: "Cleaning", amountPaise: 100_000 }],
        outstandingDuesPaise: 300_000,
        applyDepositToDues: true,
      }),
    ).toEqual({ deductionsPaise: 100_000, appliedToDuesPaise: 300_000, refundPaise: 600_000 });
  });

  it("never applies more than the deposit and never refunds below zero", () => {
    const result = computeSettlement({
      depositHeldPaise: 500_000,
      deductions: [],
      outstandingDuesPaise: 900_000,
      applyDepositToDues: true,
    });
    expect(result).toEqual({ deductionsPaise: 0, appliedToDuesPaise: 500_000, refundPaise: 0 });
  });

  it("ignores advance credit (negative dues)", () => {
    expect(
      computeSettlement({ depositHeldPaise: 500_000, deductions: [], outstandingDuesPaise: -20_000, applyDepositToDues: true })
        .appliedToDuesPaise,
    ).toBe(0);
  });

  it("refuses deductions above the deposit and non-positive deductions", () => {
    expect(() =>
      computeSettlement({
        depositHeldPaise: 100_000,
        deductions: [{ description: "Damage", amountPaise: 150_000 }],
        outstandingDuesPaise: 0,
        applyDepositToDues: false,
      }),
    ).toThrow(SettlementRuleError);
    expect(() =>
      computeSettlement({
        depositHeldPaise: 100_000,
        deductions: [{ description: "Zero", amountPaise: 0 }],
        outstandingDuesPaise: 0,
        applyDepositToDues: false,
      }),
    ).toThrow(SettlementRuleError);
  });

  it("computes the exit date from the notice period", () => {
    expect(computeExitDate(d("2026-12-01"), 30).toISOString().slice(0, 10)).toBe("2026-12-31");
    // A later requested date wins; an earlier one cannot shorten the notice.
    expect(computeExitDate(d("2026-12-01"), 30, d("2027-01-15")).toISOString().slice(0, 10)).toBe("2027-01-15");
    expect(computeExitDate(d("2026-12-01"), 30, d("2026-12-10")).toISOString().slice(0, 10)).toBe("2026-12-31");
  });

  it("derives the deposit held from its ledger", () => {
    expect(
      depositHeld([
        { type: "COLLECTED", amountPaise: 1_000_000 },
        { type: "DEDUCTED", amountPaise: 200_000 },
        { type: "REFUNDED", amountPaise: 800_000 },
      ]),
    ).toBe(0);
  });
});

describe("bed states and occupancy (FR-02, FR-16)", () => {
  it("lets a live stay win over a maintenance block", () => {
    expect(deriveBedState("MAINTENANCE", "ACTIVE")).toBe("OCCUPIED");
    expect(deriveBedState("NONE", "RESERVED")).toBe("RESERVED");
    expect(deriveBedState("MAINTENANCE", null)).toBe("MAINTENANCE");
    expect(deriveBedState("NONE", undefined)).toBe("VACANT");
  });

  it("excludes maintenance beds from sellable capacity", () => {
    const summary = summarizeOccupancy(["OCCUPIED", "OCCUPIED", "OCCUPIED", "VACANT", "MAINTENANCE"]);
    expect(summary).toMatchObject({ physicalBeds: 5, sellableBeds: 4, occupied: 3, vacant: 1, occupancyRate: 75 });
    expect(summarizeOccupancy([]).occupancyRate).toBe(0);
  });
});

describe("cycle invoice dates", () => {
  it("never makes rent due before the resident moved in", () => {
    const dates = cycleInvoiceDates({ period: "2026-11", dueDay: 7, stayStart: d("2026-11-21"), today: d("2026-12-11") });
    expect(dates.dueDate.toISOString().slice(0, 10)).toBe("2026-11-21");
    expect(dates.issueDate.toISOString().slice(0, 10)).toBe("2026-11-21");
  });

  it("issues in advance for a future period and uses the due day otherwise", () => {
    const dates = cycleInvoiceDates({ period: "2027-01", dueDay: 5, stayStart: d("2026-06-01"), today: d("2026-12-28") });
    expect(dates.dueDate.toISOString().slice(0, 10)).toBe("2027-01-05");
    expect(dates.issueDate.toISOString().slice(0, 10)).toBe("2026-12-28");
  });
});
