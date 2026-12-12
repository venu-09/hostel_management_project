import { db } from "@/lib/db";
import type { InvoiceStatus, InvoiceLineKind, Prisma } from "@/generated/prisma/client";
import { assertCan, assertPropertyAccess, scope, type Ctx, scopeTo } from "@/server/auth/context";
import { cycleInvoiceDates, prorateRent } from "@/server/domain/billing";
import { formatDate, formatPeriod, periodBounds, todayDateOnly } from "@/server/domain/dates";
import { conflict, isUniqueViolation, notFound } from "@/server/errors";
import { applyCredit } from "./ledger";
import { audit, lockResident, nextNumber, TX_OPTIONS } from "./shared";

export interface CycleResult {
  period: string;
  created: number;
  skipped: number;
  totalPaise: number;
}

/**
 * Generates rent invoices for every stay that overlaps the period (FR-07).
 * Partial months are prorated. The unique (stay, period) constraint makes the
 * operation idempotent: re-running it — even concurrently — creates nothing new.
 */
export async function generateCycle(ctx: Ctx, propertyId: string, period: string): Promise<CycleResult> {
  assertCan(ctx, "billing.manage");
  assertPropertyAccess(ctx, propertyId);
  const property = await db.property.findFirst({ where: { id: propertyId, organizationId: ctx.organizationId } });
  if (!property) throw notFound("Property");

  const bounds = periodBounds(period);
  const stays = await db.stay.findMany({
    where: {
      propertyId,
      organizationId: ctx.organizationId,
      status: { in: ["ACTIVE", "ENDED"] },
      startDate: { lte: bounds.end },
      OR: [{ endDate: null }, { endDate: { gte: bounds.start } }],
      invoices: { none: { period } },
    },
    include: { bed: { include: { room: true } } },
  });

  const result: CycleResult = { period, created: 0, skipped: 0, totalPaise: 0 };
  const today = todayDateOnly();

  for (const stay of stays) {
    const rent = prorateRent({
      monthlyRentPaise: stay.monthlyRentPaise,
      stayStart: stay.startDate,
      stayEnd: stay.endDate,
      period,
    });
    const { issueDate, dueDate } = cycleInvoiceDates({ period, dueDay: property.dueDay, stayStart: stay.startDate, today });
    if (rent.amountPaise <= 0) {
      result.skipped++;
      continue;
    }
    const description = rent.isFullPeriod
      ? `Rent ${formatPeriod(period)} · Room ${stay.bed.room.number}-${stay.bed.label}`
      : `Rent ${formatPeriod(period)} · Room ${stay.bed.room.number}-${stay.bed.label} (${rent.billableDays}/${rent.daysInPeriod} days)`;
    try {
      await db.$transaction(async (tx) => {
        await lockResident(tx, stay.residentId);
        const number = await nextNumber(tx, ctx.organizationId, "INV");
        await tx.invoice.create({
          data: {
            organizationId: ctx.organizationId,
            propertyId,
            residentId: stay.residentId,
            stayId: stay.id,
            number,
            period,
            issueDate,
            dueDate,
            totalPaise: rent.amountPaise,
            createdById: ctx.userId,
            lines: { create: [{ kind: "RENT", description, amountPaise: rent.amountPaise }] },
          },
        });
        await applyCredit(tx, stay.residentId);
      }, TX_OPTIONS);
      result.created++;
      result.totalPaise += rent.amountPaise;
    } catch (error) {
      // Another run invoiced this stay first — that is the idempotent outcome.
      if (isUniqueViolation(error)) result.skipped++;
      else throw error;
    }
  }

  await db.$transaction((tx) =>
    audit(tx, ctx, {
      action: "billing.cycle",
      entityType: "Property",
      entityId: propertyId,
      summary: `Billing ${formatPeriod(period)} for ${property.name}: ${result.created} invoice(s) created, ${result.skipped} skipped`,
    }),
  );
  return result;
}

export async function createAdhocInvoice(
  ctx: Ctx,
  input: { residentId: string; kind: Extract<InvoiceLineKind, "EXTRA" | "LATE_FEE">; description: string; amountPaise: number; dueDate: Date },
) {
  assertCan(ctx, "billing.manage");
  const resident = await db.resident.findFirst({ where: { id: input.residentId, ...scope(ctx) } });
  if (!resident) throw notFound("Resident");
  return db.$transaction(async (tx) => {
    await lockResident(tx, resident.id);
    const number = await nextNumber(tx, ctx.organizationId, "INV");
    const invoice = await tx.invoice.create({
      data: {
        organizationId: ctx.organizationId,
        propertyId: resident.propertyId,
        residentId: resident.id,
        number,
        issueDate: todayDateOnly(),
        dueDate: input.dueDate,
        totalPaise: input.amountPaise,
        createdById: ctx.userId,
        lines: { create: [{ kind: input.kind, description: input.description, amountPaise: input.amountPaise }] },
      },
    });
    await applyCredit(tx, resident.id);
    await audit(tx, ctx, {
      action: "invoice.created",
      entityType: "Invoice",
      entityId: invoice.id,
      summary: `Invoice ${number} for ${resident.fullName}: ${input.description}`,
    });
    return invoice;
  }, TX_OPTIONS);
}

/**
 * Issued invoices are never edited. An unpaid invoice can be voided with a
 * reason; a (partly) paid one must be corrected with an adjustment credit.
 */
export async function voidInvoice(ctx: Ctx, input: { invoiceId: string; reason: string }) {
  assertCan(ctx, "billing.manage");
  return db.$transaction(async (tx) => {
    const invoice = await tx.invoice.findFirst({ where: { id: input.invoiceId, ...scope(ctx) } });
    if (!invoice) throw notFound("Invoice");
    await lockResident(tx, invoice.residentId);
    const fresh = await tx.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    if (fresh.status === "VOID") throw conflict("This invoice is already void.");
    if (fresh.paidPaise > 0) {
      throw conflict("Payments are applied to this invoice. Reverse them or issue an adjustment credit instead.");
    }
    await tx.invoice.update({ where: { id: invoice.id }, data: { status: "VOID", voidReason: input.reason } });
    await audit(tx, ctx, {
      action: "invoice.voided",
      entityType: "Invoice",
      entityId: invoice.id,
      summary: `Voided ${invoice.number}: ${input.reason}`,
    });
  });
}

export async function listInvoices(
  ctx: Ctx,
  filters: { status?: InvoiceStatus | "OVERDUE"; propertyId?: string; period?: string; q?: string } = {},
) {
  assertCan(ctx, "billing.view");
  const today = todayDateOnly();
  const where: Prisma.InvoiceWhereInput = {
    ...scopeTo(ctx, filters.propertyId),
    ...(filters.period ? { period: filters.period } : {}),
    ...(filters.status === "OVERDUE"
      ? { status: { in: ["ISSUED", "PARTIAL"] }, dueDate: { lt: today } }
      : filters.status
        ? { status: filters.status }
        : {}),
    ...(filters.q
      ? {
          OR: [
            { number: { contains: filters.q, mode: "insensitive" } },
            { resident: { fullName: { contains: filters.q, mode: "insensitive" } } },
          ],
        }
      : {}),
  };
  return db.invoice.findMany({
    where,
    orderBy: [{ issueDate: "desc" }, { number: "desc" }],
    take: 200,
    include: { resident: { select: { id: true, fullName: true } }, property: { select: { name: true } } },
  });
}

export async function getInvoice(ctx: Ctx, invoiceId: string) {
  const invoice = await db.invoice.findFirst({
    where: {
      id: invoiceId,
      // Residents may only open their own invoices.
      ...(ctx.role === "RESIDENT"
        ? { organizationId: ctx.organizationId, residentId: ctx.residentId ?? "-" }
        : scope(ctx)),
    },
    include: {
      lines: true,
      resident: true,
      property: true,
      organization: { select: { name: true } },
      allocations: { include: { payment: true } },
    },
  });
  if (!invoice) throw notFound("Invoice");
  if (ctx.role !== "RESIDENT") assertCan(ctx, "billing.view");
  return invoice;
}

export function describeDue(dueDate: Date, status: InvoiceStatus): string {
  if (status === "PAID" || status === "VOID") return formatDate(dueDate);
  const today = todayDateOnly();
  const days = Math.round((dueDate.getTime() - today.getTime()) / 86_400_000);
  if (days < 0) return `${formatDate(dueDate)} · ${-days} day${days === -1 ? "" : "s"} overdue`;
  if (days === 0) return `${formatDate(dueDate)} · due today`;
  return formatDate(dueDate);
}
