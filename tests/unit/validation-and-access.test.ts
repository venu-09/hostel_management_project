import { describe, expect, it } from "vitest";
import { parseCsv, toCsv } from "@/lib/csv";
import { paymentSchema, phone, residentSchema, settlementSchema, flattenErrors, formToObject } from "@/lib/validation";
import { assertPropertyAccess, scope, type Ctx } from "@/server/auth/context";
import { can, homePathFor, PERMISSIONS } from "@/server/auth/permissions";
import { canTransition } from "@/server/domain/tickets";

describe("permission matrix (PRD §7)", () => {
  it("keeps maintenance staff away from money and identity data", () => {
    for (const permission of ["billing.view", "payment.record", "resident.view", "report.view", "expense.view"] as const) {
      expect(can("MAINTENANCE", permission)).toBe(false);
    }
    expect(can("MAINTENANCE", "ticket.work")).toBe(true);
  });

  it("lets only owners manage staff and read the audit log", () => {
    for (const role of ["MANAGER", "ACCOUNTANT", "MAINTENANCE", "RESIDENT"] as const) {
      expect(can(role, "staff.manage")).toBe(false);
      expect(can(role, "audit.view")).toBe(false);
    }
    expect(can("OWNER", "staff.manage")).toBe(true);
  });

  it("separates settlement approval from preparation", () => {
    expect(can("MANAGER", "settlement.prepare")).toBe(true);
    expect(can("MANAGER", "settlement.approve")).toBe(false);
    expect(can("ACCOUNTANT", "settlement.approve")).toBe(true);
  });

  it("gives residents the portal and nothing else", () => {
    const granted = (Object.keys(PERMISSIONS) as (keyof typeof PERMISSIONS)[]).filter((p) => can("RESIDENT", p));
    expect(granted).toEqual(["portal.use"]);
    expect(homePathFor("RESIDENT")).toBe("/portal");
  });
});

describe("property scoping", () => {
  const ctx = (propertyIds: Ctx["propertyIds"]): Ctx => ({
    userId: "u",
    organizationId: "org",
    organizationName: "Org",
    name: "Test",
    email: "t@example.com",
    role: "MANAGER",
    residentId: null,
    propertyIds,
  });

  it("restricts queries to assigned properties", () => {
    expect(scope(ctx(["p1"]))).toEqual({ organizationId: "org", propertyId: { in: ["p1"] } });
    expect(scope(ctx("ALL"))).toEqual({ organizationId: "org" });
  });

  it("denies other properties", () => {
    expect(() => assertPropertyAccess(ctx(["p1"]), "p2")).toThrow(/access/);
    expect(() => assertPropertyAccess(ctx(["p1"]), "p1")).not.toThrow();
  });
});

describe("validation", () => {
  it("normalises Indian mobile numbers", () => {
    expect(phone().parse("+91 98765 43210")).toBe("9876543210");
    expect(phone().parse("098765-43210")).toBe("9876543210");
    expect(phone().safeParse("12345").success).toBe(false);
    expect(phone().safeParse("5876543210").success).toBe(false);
  });

  it("stores only the last four characters of an ID document", () => {
    const base = { propertyId: "p", fullName: "A B", phone: "9876543210" };
    expect(residentSchema.parse({ ...base, idType: "Aadhaar", idLast4: "ab12" }).idLast4).toBe("AB12");
    expect(residentSchema.safeParse({ ...base, idLast4: "123456789012" }).success).toBe(false);
  });

  it("requires a reference for non-cash payments", () => {
    const base = { residentId: "r", amountPaise: "1000", receivedOn: "2026-12-01", idempotencyKey: "key-12345" };
    expect(paymentSchema.safeParse({ ...base, method: "CASH" }).success).toBe(true);
    const upi = paymentSchema.safeParse({ ...base, method: "UPI" });
    expect(upi.success).toBe(false);
    if (!upi.success) expect(flattenErrors(upi.error).reference).toMatch(/reference/);
  });

  it("rejects zero and malformed amounts", () => {
    const base = { residentId: "r", method: "CASH", receivedOn: "2026-12-01", idempotencyKey: "key-12345" };
    expect(paymentSchema.safeParse({ ...base, amountPaise: "0" }).success).toBe(false);
    expect(paymentSchema.safeParse({ ...base, amountPaise: "12.345" }).success).toBe(false);
    expect(paymentSchema.safeParse({ ...base, receivedOn: "2026-02-31", amountPaise: "10" }).success).toBe(false);
  });

  it("parses settlement deductions from JSON", () => {
    const parsed = settlementSchema.parse({
      stayId: "s",
      items: JSON.stringify([{ description: "Key not returned", amountPaise: 50000 }]),
      applyDepositToDues: "on",
    });
    expect(parsed.items).toHaveLength(1);
    expect(parsed.applyDepositToDues).toBe(true);
    expect(settlementSchema.safeParse({ stayId: "s", items: "{not json" }).success).toBe(false);
  });

  it("collects array fields from forms", () => {
    const form = new FormData();
    form.append("name", "x");
    form.append("propertyIds[]", "a");
    form.append("propertyIds[]", "b");
    expect(formToObject(form)).toEqual({ name: "x", propertyIds: ["a", "b"] });
  });
});

describe("CSV", () => {
  it("parses quotes, commas and newlines inside fields", () => {
    const { header, rows } = parseCsv('Full Name,Phone\r\n"Rao, Kiran",9876543210\n"Multi\nLine ""Quoted""",9123456789\n\n');
    expect(header).toEqual(["full_name", "phone"]);
    expect(rows).toEqual([
      ["Rao, Kiran", "9876543210"],
      ['Multi\nLine "Quoted"', "9123456789"],
    ]);
  });

  it("neutralises spreadsheet formulas on export", () => {
    expect(toCsv([["=HYPERLINK(1)", "-500", "a,b"]])).toBe(`'=HYPERLINK(1),-500,"a,b"`);
  });
});

describe("ticket workflow (FR-12)", () => {
  it("allows reopening resolved tickets but nothing after closing", () => {
    expect(canTransition("RESOLVED", "OPEN")).toBe(true);
    expect(canTransition("CLOSED", "OPEN")).toBe(false);
    expect(canTransition("OPEN", "IN_PROGRESS")).toBe(true);
  });
});
