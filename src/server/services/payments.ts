import { db } from "@/lib/db";
import type { PaymentMethod, Prisma } from "@/generated/prisma/client";
import { assertCan, scope, type Ctx, scopeTo } from "@/server/auth/context";
import { formatINR } from "@/server/domain/money";
import { conflict, isUniqueViolation, notFound } from "@/server/errors";
import { applyCredit, recomputeInvoice } from "./ledger";
import { audit, lockResident, nextNumber, TX_OPTIONS } from "./shared";

async function residentInScope(ctx: Ctx, residentId: string) {
  const resident = await db.resident.findFirst({ where: { id: residentId, ...scope(ctx) } });
  if (!resident) throw notFound("Resident");
  return resident;
}

interface CreditInput {
  residentId: string;
  amountPaise: number;
  method: PaymentMethod;
  reference?: string;
  note?: string;
  receivedOn: Date;
  idempotencyKey: string;
}

/**
 * Records money received (or a non-cash credit) and applies it FIFO.
 * The idempotency key comes from the form, so a double click, a retried
 * request or a refreshed page yields the original payment — never a second one.
 */
async function recordCredit(ctx: Ctx, input: CreditInput, auditAction: string) {
  const resident = await residentInScope(ctx, input.residentId);
  const existing = await db.payment.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
  if (existing) {
    if (existing.organizationId !== ctx.organizationId) throw conflict("Duplicate submission key.");
    return { payment: existing, duplicate: true };
  }
  try {
    const payment = await db.$transaction(async (tx) => {
      await lockResident(tx, resident.id);
      const receiptNumber = await nextNumber(tx, ctx.organizationId, "RCP");
      const created = await tx.payment.create({
        data: {
          organizationId: ctx.organizationId,
          propertyId: resident.propertyId,
          residentId: resident.id,
          receiptNumber,
          amountPaise: input.amountPaise,
          method: input.method,
          reference: input.reference,
          note: input.note,
          receivedOn: input.receivedOn,
          idempotencyKey: input.idempotencyKey,
          recordedById: ctx.userId,
        },
      });
      await applyCredit(tx, resident.id);
      await audit(tx, ctx, {
        action: auditAction,
        entityType: "Payment",
        entityId: created.id,
        summary: `${receiptNumber}: ${formatINR(input.amountPaise)} ${input.method === "ADJUSTMENT" ? "adjustment credit" : "received"} from ${resident.fullName}`,
      });
      return created;
    }, TX_OPTIONS);
    return { payment, duplicate: false };
  } catch (error) {
    if (isUniqueViolation(error)) {
      const winner = await db.payment.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (winner) return { payment: winner, duplicate: true };
    }
    throw error;
  }
}

export function recordPayment(
  ctx: Ctx,
  input: Omit<CreditInput, "method"> & { method: "CASH" | "UPI" | "BANK_TRANSFER" | "CARD" },
) {
  assertCan(ctx, "payment.record");
  return recordCredit(ctx, input, "payment.recorded");
}

/** A correction credited to the resident (waiver, goodwill, billing error). */
export function recordAdjustment(
  ctx: Ctx,
  input: { residentId: string; amountPaise: number; reason: string; idempotencyKey: string; receivedOn: Date },
) {
  assertCan(ctx, "ledger.adjust");
  return recordCredit(
    ctx,
    { ...input, method: "ADJUSTMENT", reference: input.reason },
    "ledger.adjustment",
  );
}

/** Reverses a payment (e.g. bounced transfer). Allocations are released and credit re-applied. */
export async function reversePayment(ctx: Ctx, input: { paymentId: string; reason: string }) {
  assertCan(ctx, "payment.reverse");
  return db.$transaction(async (tx) => {
    const payment = await tx.payment.findFirst({
      where: { id: input.paymentId, ...scope(ctx) },
      include: { allocations: true, resident: true },
    });
    if (!payment) throw notFound("Payment");
    if (payment.method === "DEPOSIT_ADJUSTMENT") {
      throw conflict("Deposit applications are part of a completed checkout and cannot be reversed here.");
    }
    await lockResident(tx, payment.residentId);
    const claimed = await tx.payment.updateMany({
      where: { id: payment.id, status: "CONFIRMED" },
      data: { status: "REVERSED", reversedReason: input.reason },
    });
    if (claimed.count === 0) throw conflict("This payment has already been reversed.");
    await tx.paymentAllocation.deleteMany({ where: { paymentId: payment.id } });
    for (const allocation of payment.allocations) await recomputeInvoice(tx, allocation.invoiceId);
    await applyCredit(tx, payment.residentId);
    await audit(tx, ctx, {
      action: "payment.reversed",
      entityType: "Payment",
      entityId: payment.id,
      summary: `Reversed ${payment.receiptNumber} (${formatINR(payment.amountPaise)}) for ${payment.resident.fullName}: ${input.reason}`,
    });
  }, TX_OPTIONS);
}

/** Security deposit received. Held as a liability, never counted as revenue. */
export async function recordDeposit(
  ctx: Ctx,
  input: { residentId: string; amountPaise: number; method: PaymentMethod; reference?: string; idempotencyKey: string },
) {
  assertCan(ctx, "payment.record");
  const resident = await residentInScope(ctx, input.residentId);
  const stay = await db.stay.findFirst({
    where: { residentId: resident.id, status: { in: ["RESERVED", "ACTIVE"] } },
  });
  if (!stay) throw conflict("Deposits can only be collected for a resident with a reserved or active bed.");
  try {
    return await db.$transaction(async (tx) => {
      const entry = await tx.depositEntry.create({
        data: {
          organizationId: ctx.organizationId,
          residentId: resident.id,
          stayId: stay.id,
          type: "COLLECTED",
          amountPaise: input.amountPaise,
          method: input.method,
          reference: input.reference,
          idempotencyKey: input.idempotencyKey,
          recordedById: ctx.userId,
        },
      });
      await audit(tx, ctx, {
        action: "deposit.collected",
        entityType: "Resident",
        entityId: resident.id,
        summary: `Deposit ${formatINR(input.amountPaise)} collected from ${resident.fullName}`,
      });
      return entry;
    });
  } catch (error) {
    if (isUniqueViolation(error)) return null; // duplicate submission
    throw error;
  }
}

export async function listPayments(
  ctx: Ctx,
  filters: { propertyId?: string; method?: PaymentMethod; q?: string } = {},
) {
  assertCan(ctx, "billing.view");
  const where: Prisma.PaymentWhereInput = {
    ...scopeTo(ctx, filters.propertyId),
    ...(filters.method ? { method: filters.method } : {}),
    ...(filters.q
      ? {
          OR: [
            { receiptNumber: { contains: filters.q, mode: "insensitive" } },
            { reference: { contains: filters.q, mode: "insensitive" } },
            { resident: { fullName: { contains: filters.q, mode: "insensitive" } } },
          ],
        }
      : {}),
  };
  return db.payment.findMany({
    where,
    orderBy: [{ receivedOn: "desc" }, { createdAt: "desc" }],
    take: 200,
    include: { resident: { select: { id: true, fullName: true } }, property: { select: { name: true } } },
  });
}

export async function getPayment(ctx: Ctx, paymentId: string) {
  const payment = await db.payment.findFirst({
    where: {
      id: paymentId,
      ...(ctx.role === "RESIDENT"
        ? { organizationId: ctx.organizationId, residentId: ctx.residentId ?? "-" }
        : scope(ctx)),
    },
    include: {
      resident: true,
      property: true,
      organization: { select: { name: true } },
      allocations: { include: { invoice: { select: { id: true, number: true, period: true, totalPaise: true } } } },
    },
  });
  if (!payment) throw notFound("Receipt");
  if (ctx.role !== "RESIDENT") assertCan(ctx, "billing.view");
  return payment;
}
