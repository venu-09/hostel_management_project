import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { periodOf } from "@/server/domain/dates";
import { acceptInvite, authenticate, registerOrganization } from "@/server/services/accounts";
import { generateCycle, getInvoice, listInvoices } from "@/server/services/billing";
import { importResidents } from "@/server/services/imports";
import { listProperties, getPropertyBoard } from "@/server/services/properties";
import { getResidentProfile, inviteResidentToPortal, listResidents } from "@/server/services/residents";
import { inviteStaff, setStaffActive } from "@/server/services/staff";
import { allocateBed } from "@/server/services/stays";
import { createTicket, listTickets, updateTicket } from "@/server/services/tickets";
import { ctxOf, createOrganization, createPropertyWithBeds, createResidentIn, createStaff, daysAgo, resetDatabase, today } from "../support/factories";

beforeEach(resetDatabase);
afterAll(() => db.$disconnect());

describe("tenant isolation", () => {
  it("never shows one organization's data to another", async () => {
    const a = await createOrganization("Alpha");
    const b = await createOrganization("Beta");
    const { property } = await createPropertyWithBeds(a.owner);
    const resident = await createResidentIn(a.owner, property.id);

    expect(await listProperties(b.owner)).toHaveLength(0);
    expect(await listResidents(b.owner)).toHaveLength(0);
    await expect(getResidentProfile(b.owner, resident.id)).rejects.toThrow(/not found/);
    await expect(getPropertyBoard(b.owner, property.id)).rejects.toThrow(/not found/);
  });

  it("limits staff to their assigned properties", async () => {
    const { owner } = await createOrganization();
    const north = await createPropertyWithBeds(owner, { name: "North" });
    const south = await createPropertyWithBeds(owner, { name: "South" });
    await createResidentIn(owner, south.property.id);
    const manager = await createStaff(owner, "MANAGER", [north.property.id]);

    expect((await listProperties(manager)).map((p) => p.name)).toEqual(["North"]);
    expect(await listResidents(manager)).toHaveLength(0);
    await expect(getPropertyBoard(manager, south.property.id)).rejects.toThrow(/access/);
    await expect(createResidentIn(manager, south.property.id)).rejects.toThrow(/access/);
    // A property filter must narrow access, never widen it.
    await expect(listResidents(manager, { propertyId: south.property.id })).rejects.toThrow(/access/);
    await expect(listInvoices(manager, { propertyId: south.property.id })).rejects.toThrow(/access/);
  });

  it("keeps maintenance staff out of finance and shows only assigned tickets", async () => {
    const { owner } = await createOrganization();
    const { property } = await createPropertyWithBeds(owner);
    const tech = await createStaff(owner, "MAINTENANCE", [property.id]);
    await expect(listInvoices(tech)).rejects.toThrow(/permission/);
    await expect(listResidents(tech)).rejects.toThrow(/permission/);

    const mine = await createTicket(owner, { propertyId: property.id, category: "Plumbing", priority: "HIGH", title: "Leak", description: "Tap leaking" });
    await createTicket(owner, { propertyId: property.id, category: "Electrical", priority: "LOW", title: "Bulb", description: "Fused" });
    await updateTicket(owner, { ticketId: mine.id, assigneeId: tech.userId });

    const visible = await listTickets(tech);
    expect(visible.map((t) => t.id)).toEqual([mine.id]);
    await updateTicket(tech, { ticketId: mine.id, status: "IN_PROGRESS", note: "On it" });
    await updateTicket(tech, { ticketId: mine.id, status: "RESOLVED", note: "Washer replaced" });
    await expect(updateTicket(tech, { ticketId: mine.id, status: "CLOSED" })).rejects.toThrow();
    const events = await db.ticketEvent.count({ where: { ticketId: mine.id } });
    expect(events).toBe(4); // created, assigned, in progress, resolved
  });
});

describe("accounts and sessions (FR-14)", () => {
  it("registers an owner, rejects duplicate emails and wrong passwords", async () => {
    await registerOrganization({ organizationName: "Sunrise PG", name: "Sam", email: "sam@sunrise.dev", password: "secret123" });
    await expect(
      registerOrganization({ organizationName: "Other", name: "Sam", email: "sam@sunrise.dev", password: "secret123" }),
    ).rejects.toThrow(/already exists/);
    await expect(authenticate("sam@sunrise.dev", "wrong-pass1")).rejects.toThrow(/Incorrect/);
    await expect(authenticate("nobody@sunrise.dev", "secret123")).rejects.toThrow(/Incorrect/);
    expect((await authenticate("sam@sunrise.dev", "secret123")).role).toBe("OWNER");
  });

  it("invites staff with a single-use link and revokes sessions on deactivation", async () => {
    const { owner } = await createOrganization();
    const { property } = await createPropertyWithBeds(owner);
    const link = await inviteStaff(owner, { name: "Meera", email: "meera@test.dev", role: "ACCOUNTANT", propertyIds: [property.id] });
    const token = link.split("/").pop()!;

    const user = await acceptInvite(token, "ledger123");
    await expect(acceptInvite(token, "another123")).rejects.toThrow(/invalid|already been used/);
    expect((await authenticate("meera@test.dev", "ledger123")).id).toBe(user.id);

    const before = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    await setStaffActive(owner, user.id, false);
    const after = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.isActive).toBe(false);
    expect(after.sessionVersion).toBeGreaterThan(before.sessionVersion); // existing cookies no longer match
    await expect(authenticate("meera@test.dev", "ledger123")).rejects.toThrow(/deactivated/);
  });

  it("lets a resident see only their own invoices", async () => {
    const { owner } = await createOrganization();
    const { property, beds } = await createPropertyWithBeds(owner);
    const mine = await createResidentIn(owner, property.id, { email: "me@test.dev" });
    const other = await createResidentIn(owner, property.id);
    for (const [r, bed] of [[mine, beds[0]], [other, beds[1]]] as const) {
      await allocateBed(owner, { residentId: r.id, bedId: bed.id, startDate: daysAgo(5), monthlyRentPaise: 500_000, depositPaise: 0, mode: "CHECK_IN" });
    }
    await generateCycle(owner, property.id, periodOf(today()));
    const link = await inviteResidentToPortal(owner, mine.id);
    const user = await acceptInvite(link.split("/").pop()!, "portal123");
    const residentCtx = ctxOf(user, []);

    const ownInvoice = await db.invoice.findFirstOrThrow({ where: { residentId: mine.id } });
    const otherInvoice = await db.invoice.findFirstOrThrow({ where: { residentId: other.id } });
    await expect(getInvoice(residentCtx, ownInvoice.id)).resolves.toBeTruthy();
    await expect(getInvoice(residentCtx, otherInvoice.id)).rejects.toThrow(/not found/);
    await expect(listResidents(residentCtx)).rejects.toThrow(/permission/);
  });
});

describe("resident import (FR-05)", () => {
  const csv = [
    "full_name,phone,email,opening_balance",
    "Aarav Sharma,9876543210,aarav@example.com,1500",
    "Bad Phone,12345,,0",
    "Duplicate In File,+91 98765 43210,,0",
    "Diya Patel,9123456780,,",
  ].join("\n");

  it("dry-runs without writing, then imports idempotently", async () => {
    const { owner } = await createOrganization();
    const { property } = await createPropertyWithBeds(owner);

    const dry = await importResidents(owner, { propertyId: property.id, csv, dryRun: true });
    expect(dry).toMatchObject({ valid: 2, errors: 1, duplicates: 1, created: 0 });
    expect(await db.resident.count()).toBe(0);

    const real = await importResidents(owner, { propertyId: property.id, csv, dryRun: false });
    expect(real.created).toBe(2);
    const opening = await db.invoice.findFirstOrThrow({ include: { lines: true } });
    expect(opening.totalPaise).toBe(150_000);
    expect(opening.lines[0].kind).toBe("OPENING_BALANCE");

    const again = await importResidents(owner, { propertyId: property.id, csv, dryRun: false });
    expect(again.created).toBe(0);
    expect(await db.resident.count()).toBe(2);
  });

  it("reports a missing required column", async () => {
    const { owner } = await createOrganization();
    const { property } = await createPropertyWithBeds(owner);
    const report = await importResidents(owner, { propertyId: property.id, csv: "name,mobile\nA,9876543210", dryRun: true });
    expect(report.rows[0]).toMatchObject({ status: "error" });
  });
});
