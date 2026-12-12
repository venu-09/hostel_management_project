import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { periodOf, shiftPeriod } from "@/server/domain/dates";
import { generateCycle, voidInvoice, createAdhocInvoice } from "@/server/services/billing";
import { balanceFor, statementFor } from "@/server/services/ledger";
import { recordAdjustment, recordDeposit, recordPayment, reversePayment } from "@/server/services/payments";
import { allocateBed, giveNotice, transferResident, cancelReservation } from "@/server/services/stays";
import { approveSettlement, completeCheckout, prepareSettlement } from "@/server/services/settlements";
import { updateBed } from "@/server/services/properties";
import {
  createOrganization,
  createPropertyWithBeds,
  createResidentIn,
  createStaff,
  daysAgo,
  key,
  resetDatabase,
  today,
} from "../support/factories";

beforeEach(resetDatabase);
afterAll(() => db.$disconnect());

async function setup() {
  const { owner } = await createOrganization();
  const { property, beds } = await createPropertyWithBeds(owner, { beds: 3 });
  const resident = await createResidentIn(owner, property.id);
  return { owner, property, beds, resident };
}

describe("bed allocation (FR-03)", () => {
  it("gives a contested bed to exactly one of two concurrent requests", async () => {
    const { owner, property, beds } = await setup();
    const a = await createResidentIn(owner, property.id);
    const b = await createResidentIn(owner, property.id);
    const attempt = (residentId: string) =>
      allocateBed(owner, {
        residentId,
        bedId: beds[0].id,
        startDate: today(),
        monthlyRentPaise: 900_000,
        depositPaise: 0,
        mode: "CHECK_IN",
      });
    const results = await Promise.allSettled([attempt(a.id), attempt(b.id)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason.message).toMatch(/just allocated/);
    expect(await db.stay.count({ where: { bedId: beds[0].id, status: "ACTIVE" } })).toBe(1);
  });

  it("refuses a second live bed for the same resident", async () => {
    const { owner, beds, resident } = await setup();
    const input = { residentId: resident.id, startDate: today(), monthlyRentPaise: 900_000, depositPaise: 0, mode: "CHECK_IN" as const };
    await allocateBed(owner, { ...input, bedId: beds[0].id });
    await expect(allocateBed(owner, { ...input, bedId: beds[1].id })).rejects.toThrow(/already has a reserved or active bed/);
  });

  it("rejects beds under maintenance and future check-ins", async () => {
    const { owner, beds, resident } = await setup();
    await updateBed(owner, { bedId: beds[0].id, monthlyRentPaise: 900_000, block: "MAINTENANCE", blockReason: "Leak" });
    const input = { residentId: resident.id, monthlyRentPaise: 900_000, depositPaise: 0, mode: "CHECK_IN" as const };
    await expect(allocateBed(owner, { ...input, bedId: beds[0].id, startDate: today() })).rejects.toThrow(/maintenance/);
    await expect(
      allocateBed(owner, { ...input, bedId: beds[1].id, startDate: new Date(today().getTime() + 86_400_000) }),
    ).rejects.toThrow(/future/);
  });

  it("releases the bed when a reservation is cancelled", async () => {
    const { owner, beds, resident, property } = await setup();
    const stay = await allocateBed(owner, {
      residentId: resident.id,
      bedId: beds[0].id,
      startDate: today(),
      monthlyRentPaise: 900_000,
      depositPaise: 0,
      mode: "RESERVE",
    });
    await cancelReservation(owner, stay.id, "Changed plans");
    const other = await createResidentIn(owner, property.id);
    await expect(
      allocateBed(owner, { residentId: other.id, bedId: beds[0].id, startDate: today(), monthlyRentPaise: 1, depositPaise: 0, mode: "RESERVE" }),
    ).resolves.toBeTruthy();
  });

  it("keeps the original bed when a transfer fails", async () => {
    const { owner, property, beds, resident } = await setup();
    const stay = await allocateBed(owner, {
      residentId: resident.id,
      bedId: beds[0].id,
      startDate: daysAgo(10),
      monthlyRentPaise: 900_000,
      depositPaise: 0,
      mode: "CHECK_IN",
    });
    const other = await createResidentIn(owner, property.id);
    await allocateBed(owner, { residentId: other.id, bedId: beds[1].id, startDate: today(), monthlyRentPaise: 1, depositPaise: 0, mode: "CHECK_IN" });
    await expect(
      transferResident(owner, { stayId: stay.id, bedId: beds[1].id, effectiveDate: today(), monthlyRentPaise: 900_000, reason: "Swap" }),
    ).rejects.toThrow(/just allocated/);
    const unchanged = await db.stay.findUniqueOrThrow({ where: { id: stay.id } });
    expect(unchanged.status).toBe("ACTIVE");
    expect(unchanged.endDate).toBeNull();
  });
});

describe("billing and payments (FR-07, FR-08, FR-09)", () => {
  async function checkedIn(startDaysAgo = 40) {
    const ctx = await setup();
    const stay = await allocateBed(ctx.owner, {
      residentId: ctx.resident.id,
      bedId: ctx.beds[0].id,
      startDate: daysAgo(startDaysAgo),
      monthlyRentPaise: 900_000,
      depositPaise: 1_000_000,
      mode: "CHECK_IN",
    });
    return { ...ctx, stay };
  }

  it("re-running a billing cycle creates no duplicate invoices", async () => {
    const { owner, property, resident } = await checkedIn();
    const period = periodOf(today());
    const first = await generateCycle(owner, property.id, period);
    const second = await generateCycle(owner, property.id, period);
    const concurrent = await Promise.all([generateCycle(owner, property.id, period), generateCycle(owner, property.id, period)]);
    expect(first.created).toBe(1);
    expect(second.created).toBe(0);
    expect(concurrent.every((r) => r.created === 0)).toBe(true);
    expect(await db.invoice.count({ where: { residentId: resident.id, period } })).toBe(1);
  });

  it("allocates partial and advance payments oldest-first and keeps the ledger consistent", async () => {
    const { owner, property, resident } = await checkedIn(45);
    const current = periodOf(today());
    await generateCycle(owner, property.id, shiftPeriod(current, -1));
    await generateCycle(owner, property.id, current);
    const invoices = await db.invoice.findMany({ where: { residentId: resident.id }, orderBy: { dueDate: "asc" } });
    const total = invoices.reduce((s, i) => s + i.totalPaise, 0);

    await recordPayment(owner, { residentId: resident.id, amountPaise: invoices[0].totalPaise + 100_000, method: "UPI", reference: "UTR1", receivedOn: today(), idempotencyKey: key() });
    let [older, newer] = await db.invoice.findMany({ where: { residentId: resident.id }, orderBy: { dueDate: "asc" } });
    expect(older.status).toBe("PAID");
    expect(newer.status).toBe("PARTIAL");
    expect(newer.paidPaise).toBe(100_000);

    // Overpay: the excess becomes advance credit.
    await recordPayment(owner, { residentId: resident.id, amountPaise: total, method: "CASH", receivedOn: today(), idempotencyKey: key() });
    [older, newer] = await db.invoice.findMany({ where: { residentId: resident.id }, orderBy: { dueDate: "asc" } });
    expect(newer.status).toBe("PAID");
    const balance = await balanceFor(resident.id);
    expect(balance.outstandingPaise).toBe(0);
    expect(balance.advanceCreditPaise).toBe(invoices[0].totalPaise + 100_000);

    // Advance credit is consumed automatically by the next invoice.
    await createAdhocInvoice(owner, { residentId: resident.id, kind: "EXTRA", description: "Laundry", amountPaise: 50_000, dueDate: today() });
    expect((await balanceFor(resident.id)).advanceCreditPaise).toBe(invoices[0].totalPaise + 50_000);

    const statement = await statementFor(resident.id);
    expect(statement.at(-1)!.balancePaise).toBe((await balanceFor(resident.id)).netBalancePaise);
  });

  it("treats a repeated submission as one payment", async () => {
    const { owner, resident } = await checkedIn();
    const input = { residentId: resident.id, amountPaise: 100_000, method: "CASH" as const, receivedOn: today(), idempotencyKey: key() };
    const results = await Promise.all([recordPayment(owner, input), recordPayment(owner, input), recordPayment(owner, input)]);
    expect(new Set(results.map((r) => r.payment.id)).size).toBe(1);
    expect(await db.payment.count({ where: { residentId: resident.id } })).toBe(1);
  });

  it("re-opens invoices when a payment is reversed, and refuses a double reversal", async () => {
    const { owner, property, resident } = await checkedIn();
    await generateCycle(owner, property.id, periodOf(today()));
    const invoice = await db.invoice.findFirstOrThrow({ where: { residentId: resident.id } });
    const { payment } = await recordPayment(owner, { residentId: resident.id, amountPaise: invoice.totalPaise, method: "BANK_TRANSFER", reference: "NEFT9", receivedOn: today(), idempotencyKey: key() });
    expect((await db.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe("PAID");
    await reversePayment(owner, { paymentId: payment.id, reason: "Bounced" });
    expect((await db.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe("ISSUED");
    await expect(reversePayment(owner, { paymentId: payment.id, reason: "Again" })).rejects.toThrow(/already been reversed/);
  });

  it("only voids unpaid invoices; corrections use adjustment credits", async () => {
    const { owner, property, resident } = await checkedIn();
    await generateCycle(owner, property.id, periodOf(today()));
    const invoice = await db.invoice.findFirstOrThrow({ where: { residentId: resident.id } });
    await recordPayment(owner, { residentId: resident.id, amountPaise: 1_000, method: "CASH", receivedOn: today(), idempotencyKey: key() });
    await expect(voidInvoice(owner, { invoiceId: invoice.id, reason: "Wrong" })).rejects.toThrow(/adjustment credit/);
    await recordAdjustment(owner, { residentId: resident.id, amountPaise: invoice.totalPaise - 1_000, reason: "Waiver", idempotencyKey: key(), receivedOn: today() });
    expect((await db.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe("PAID");
  });

  it("bills only the rent difference for a transfer after the month was invoiced", async () => {
    const { owner, property, beds, stay } = await checkedIn(40);
    const period = periodOf(today());
    await generateCycle(owner, property.id, period);
    await updateBed(owner, { bedId: beds[1].id, monthlyRentPaise: 1_200_000, block: "NONE" });
    const next = await transferResident(owner, { stayId: stay.id, bedId: beds[1].id, effectiveDate: today(), monthlyRentPaise: 1_200_000, reason: "Upgrade" });
    const again = await generateCycle(owner, property.id, period);
    expect(again.created).toBe(0); // the new stay already has its (difference) invoice
    const diffInvoice = await db.invoice.findFirstOrThrow({ where: { stayId: next.id, period } });
    expect(diffInvoice.totalPaise).toBeGreaterThanOrEqual(0);
    expect(diffInvoice.totalPaise).toBeLessThanOrEqual(300_000);
  });
});

describe("notice, checkout and deposit settlement (FR-10)", () => {
  async function onNotice() {
    const ctx = await setup();
    const stay = await allocateBed(ctx.owner, {
      residentId: ctx.resident.id,
      bedId: ctx.beds[0].id,
      startDate: daysAgo(20),
      monthlyRentPaise: 900_000,
      depositPaise: 1_000_000,
      mode: "CHECK_IN",
    });
    await recordDeposit(ctx.owner, { residentId: ctx.resident.id, amountPaise: 1_000_000, method: "UPI", reference: "DEP1", idempotencyKey: key() });
    await giveNotice(ctx.owner, { stayId: stay.id, noticeDate: today() });
    return { ...ctx, stay };
  }

  it("settles 10,000 − 2,000 deductions = 8,000 refund exactly once and frees the bed", async () => {
    const { owner, property, stay, resident } = await onNotice();
    const accountant = await createStaff(owner, "ACCOUNTANT", [property.id]);
    const manager = await createStaff(owner, "MANAGER", [property.id]);

    const settlement = await prepareSettlement(manager, {
      stayId: stay.id,
      items: [{ description: "Broken chair", amountPaise: 200_000 }],
      applyDepositToDues: false,
    });
    expect(settlement.refundPaise).toBe(800_000);

    // Maker-checker: the manager cannot approve (no permission); the accountant can.
    await expect(approveSettlement(manager, settlement.id)).rejects.toThrow(/permission/);
    await approveSettlement(accountant, settlement.id);

    const complete = () => completeCheckout(owner, { settlementId: settlement.id, exitDate: today(), refundMethod: "CASH" });
    const results = await Promise.allSettled([complete(), complete()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);

    const refunds = await db.depositEntry.findMany({ where: { residentId: resident.id, type: "REFUNDED" } });
    expect(refunds).toHaveLength(1);
    expect(refunds[0].amountPaise).toBe(800_000);
    expect((await balanceFor(resident.id)).depositHeldPaise).toBe(0);
    expect((await db.stay.findUniqueOrThrow({ where: { id: stay.id } })).status).toBe("ENDED");
    expect((await db.resident.findUniqueOrThrow({ where: { id: resident.id } })).status).toBe("CHECKED_OUT");
  });

  it("refuses deductions larger than the deposit", async () => {
    const { owner, stay } = await onNotice();
    await expect(
      prepareSettlement(owner, { stayId: stay.id, items: [{ description: "Damage", amountPaise: 1_500_000 }], applyDepositToDues: false }),
    ).rejects.toThrow(/exceed the deposit/);
  });

  it("stops the preparer from approving their own settlement", async () => {
    const { owner, property, stay } = await onNotice();
    const accountant = await createStaff(owner, "ACCOUNTANT", [property.id]);
    const settlement = await prepareSettlement(accountant, { stayId: stay.id, items: [], applyDepositToDues: false });
    await expect(approveSettlement(accountant, settlement.id)).rejects.toThrow(/different person/);
  });

  it("blocks checkout when dues changed after approval", async () => {
    const { owner, stay, resident } = await onNotice();
    await createAdhocInvoice(owner, { residentId: resident.id, kind: "EXTRA", description: "Electricity", amountPaise: 150_000, dueDate: today() });
    const settlement = await prepareSettlement(owner, { stayId: stay.id, items: [], applyDepositToDues: true });
    expect(settlement.appliedToDuesPaise).toBe(150_000);
    await approveSettlement(owner, settlement.id);
    await createAdhocInvoice(owner, { residentId: resident.id, kind: "EXTRA", description: "Late laundry", amountPaise: 10_000, dueDate: today() });
    await expect(
      completeCheckout(owner, { settlementId: settlement.id, exitDate: today(), refundMethod: "CASH" }),
    ).rejects.toThrow(/changed after approval/);
  });

  it("keeps the original notice and refuses a second one", async () => {
    const { owner, stay } = await onNotice();
    await expect(giveNotice(owner, { stayId: stay.id, noticeDate: today() })).rejects.toThrow(/already given/);
  });
});
