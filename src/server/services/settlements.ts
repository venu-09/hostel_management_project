import { db } from "@/lib/db";
import { assertCan, scope, type Ctx } from "@/server/auth/context";
import { formatDate } from "@/server/domain/dates";
import { formatINR } from "@/server/domain/money";
import { computeSettlement, SettlementRuleError } from "@/server/domain/settlement";
import { conflict, forbidden, invalid, notFound } from "@/server/errors";
import { applyCredit, balanceFor } from "./ledger";
import { audit, lockResident, nextNumber, TX_OPTIONS } from "./shared";

async function stayInScope(ctx: Ctx, stayId: string) {
  const stay = await db.stay.findFirst({
    where: { id: stayId, ...scope(ctx) },
    include: {
      resident: true,
      bed: { include: { room: true } },
      property: true,
      settlement: { include: { items: true } },
    },
  });
  if (!stay) throw notFound("Stay");
  return stay;
}

export async function getCheckout(ctx: Ctx, stayId: string) {
  assertCan(ctx, "settlement.prepare");
  const stay = await stayInScope(ctx, stayId);
  const balance = await balanceFor(stay.residentId);
  return { stay, balance };
}

/**
 * Drafts (or re-drafts) the deposit settlement. Re-drafting an approved
 * settlement sends it back for approval, so nothing is finalised silently.
 */
export async function prepareSettlement(
  ctx: Ctx,
  input: { stayId: string; items: { description: string; amountPaise: number }[]; applyDepositToDues: boolean },
) {
  assertCan(ctx, "settlement.prepare");
  const stay = await stayInScope(ctx, input.stayId);
  if (stay.status !== "ACTIVE") throw conflict("Only an active stay can be settled.");
  if (!stay.noticeGivenAt) throw conflict("Record the resident's notice before preparing the settlement.");
  if (stay.settlement?.status === "COMPLETED") throw conflict("This checkout is already completed.");

  return db.$transaction(async (tx) => {
    await lockResident(tx, stay.residentId);
    const balance = await balanceFor(stay.residentId, tx);
    let result;
    try {
      result = computeSettlement({
        depositHeldPaise: balance.depositHeldPaise,
        deductions: input.items,
        outstandingDuesPaise: balance.netBalancePaise,
        applyDepositToDues: input.applyDepositToDues,
      });
    } catch (error) {
      if (error instanceof SettlementRuleError) throw invalid(error.message);
      throw error;
    }
    const data = {
      status: "DRAFT" as const,
      depositHeldPaise: balance.depositHeldPaise,
      deductionsPaise: result.deductionsPaise,
      appliedToDuesPaise: result.appliedToDuesPaise,
      refundPaise: result.refundPaise,
      preparedById: ctx.userId,
      approvedById: null,
      approvedAt: null,
    };
    const settlement = await tx.settlement.upsert({
      where: { stayId: stay.id },
      create: { ...data, organizationId: ctx.organizationId, stayId: stay.id },
      update: data,
    });
    await tx.settlementItem.deleteMany({ where: { settlementId: settlement.id } });
    if (input.items.length > 0) {
      await tx.settlementItem.createMany({
        data: input.items.map((item) => ({ ...item, settlementId: settlement.id })),
      });
    }
    await audit(tx, ctx, {
      action: "settlement.prepared",
      entityType: "Settlement",
      entityId: settlement.id,
      summary: `Prepared settlement for ${stay.resident.fullName}: deposit ${formatINR(balance.depositHeldPaise)}, deductions ${formatINR(result.deductionsPaise)}, applied to dues ${formatINR(result.appliedToDuesPaise)}, refund ${formatINR(result.refundPaise)}`,
    });
    return settlement;
  }, TX_OPTIONS);
}

/** Maker-checker: the preparer cannot approve their own settlement unless they are the owner. */
export async function approveSettlement(ctx: Ctx, settlementId: string) {
  assertCan(ctx, "settlement.approve");
  const settlement = await db.settlement.findFirst({
    where: { id: settlementId, organizationId: ctx.organizationId },
    include: { stay: { include: { resident: true } } },
  });
  if (!settlement) throw notFound("Settlement");
  await stayInScope(ctx, settlement.stayId);
  if (settlement.preparedById === ctx.userId && ctx.role !== "OWNER") {
    throw forbidden("A different person must approve a settlement you prepared.");
  }
  await db.$transaction(async (tx) => {
    const updated = await tx.settlement.updateMany({
      where: { id: settlement.id, status: "DRAFT" },
      data: { status: "APPROVED", approvedById: ctx.userId, approvedAt: new Date() },
    });
    if (updated.count === 0) throw conflict("Only a draft settlement can be approved.");
    await audit(tx, ctx, {
      action: "settlement.approved",
      entityType: "Settlement",
      entityId: settlement.id,
      summary: `Approved settlement for ${settlement.stay.resident.fullName}: refund ${formatINR(settlement.refundPaise)}`,
    });
  });
}

/**
 * Confirms physical exit and records the refund in one step. Exactly-once is
 * guaranteed twice over: the APPROVED→COMPLETED transition is conditional and
 * the refund deposit entry carries a unique key derived from the settlement.
 */
export async function completeCheckout(
  ctx: Ctx,
  input: { settlementId: string; exitDate: Date; refundMethod: "CASH" | "UPI" | "BANK_TRANSFER" | "CARD"; refundReference?: string },
) {
  assertCan(ctx, "settlement.prepare");
  const settlement = await db.settlement.findFirst({
    where: { id: input.settlementId, organizationId: ctx.organizationId },
    include: { items: true },
  });
  if (!settlement) throw notFound("Settlement");
  const stay = await stayInScope(ctx, settlement.stayId);
  if (settlement.status === "COMPLETED") throw conflict("This checkout is already completed.");
  if (settlement.status !== "APPROVED") throw conflict("The settlement must be approved before checkout.");
  if (input.exitDate < stay.startDate) throw invalid("Exit date cannot be before the stay started.");
  if (settlement.refundPaise > 0 && input.refundMethod !== "CASH" && !input.refundReference) {
    throw invalid("Enter the refund transaction reference.");
  }

  await db.$transaction(async (tx) => {
    await lockResident(tx, stay.residentId);
    // Money may have moved since approval; never settle on stale numbers.
    const balance = await balanceFor(stay.residentId, tx);
    const current = computeSettlement({
      depositHeldPaise: balance.depositHeldPaise,
      deductions: settlement.items,
      outstandingDuesPaise: balance.netBalancePaise,
      applyDepositToDues: settlement.appliedToDuesPaise > 0,
    });
    if (
      balance.depositHeldPaise !== settlement.depositHeldPaise ||
      current.appliedToDuesPaise !== settlement.appliedToDuesPaise ||
      current.refundPaise !== settlement.refundPaise
    ) {
      throw conflict("Dues or deposit changed after approval. Re-prepare and re-approve the settlement.");
    }

    const claimed = await tx.settlement.updateMany({
      where: { id: settlement.id, status: "APPROVED" },
      data: {
        status: "COMPLETED",
        completedAt: new Date(),
        refundMethod: settlement.refundPaise > 0 ? input.refundMethod : null,
        refundReference: input.refundReference,
      },
    });
    if (claimed.count === 0) throw conflict("This checkout was already completed.");

    const base = { organizationId: ctx.organizationId, residentId: stay.residentId, stayId: stay.id, recordedById: ctx.userId };
    if (settlement.deductionsPaise > 0) {
      await tx.depositEntry.create({
        data: {
          ...base,
          type: "DEDUCTED",
          amountPaise: settlement.deductionsPaise,
          note: settlement.items.map((item) => `${item.description} ${formatINR(item.amountPaise)}`).join("; "),
          idempotencyKey: `settlement:${settlement.id}:deducted`,
        },
      });
    }
    if (settlement.appliedToDuesPaise > 0) {
      await tx.depositEntry.create({
        data: {
          ...base,
          type: "APPLIED_TO_DUES",
          amountPaise: settlement.appliedToDuesPaise,
          idempotencyKey: `settlement:${settlement.id}:applied`,
        },
      });
      const receiptNumber = await nextNumber(tx, ctx.organizationId, "RCP");
      await tx.payment.create({
        data: {
          organizationId: ctx.organizationId,
          propertyId: stay.propertyId,
          residentId: stay.residentId,
          receiptNumber,
          amountPaise: settlement.appliedToDuesPaise,
          method: "DEPOSIT_ADJUSTMENT",
          reference: "Deposit applied at checkout",
          receivedOn: input.exitDate,
          idempotencyKey: `settlement:${settlement.id}:dues`,
          recordedById: ctx.userId,
        },
      });
      await applyCredit(tx, stay.residentId);
    }
    if (settlement.refundPaise > 0) {
      await tx.depositEntry.create({
        data: {
          ...base,
          type: "REFUNDED",
          amountPaise: settlement.refundPaise,
          method: input.refundMethod,
          reference: input.refundReference,
          idempotencyKey: `settlement:${settlement.id}:refund`,
        },
      });
    }
    await tx.stay.update({
      where: { id: stay.id },
      data: { status: "ENDED", endDate: input.exitDate, endReason: "Checked out" },
    });
    await tx.resident.update({ where: { id: stay.residentId }, data: { status: "CHECKED_OUT" } });
    await audit(tx, ctx, {
      action: "stay.checked_out",
      entityType: "Stay",
      entityId: stay.id,
      summary: `Checked out ${stay.resident.fullName} from ${stay.bed.room.number}-${stay.bed.label} on ${formatDate(input.exitDate)}; refund ${formatINR(settlement.refundPaise)}`,
    });
  }, TX_OPTIONS);
}
