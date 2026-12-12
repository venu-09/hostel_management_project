import { db } from "@/lib/db";
import { assertCan, assertPropertyAccess, scope, type Ctx } from "@/server/auth/context";
import { transferRentDifference } from "@/server/domain/billing";
import { addDays, diffDays, formatDate, formatPeriod, periodOf, todayDateOnly } from "@/server/domain/dates";
import { formatINR } from "@/server/domain/money";
import { computeExitDate } from "@/server/domain/settlement";
import { conflict, forbidden, invalid, isUniqueViolation, notFound } from "@/server/errors";
import { applyCredit } from "./ledger";
import { audit, lockResident, nextNumber, TX_OPTIONS } from "./shared";

/** How far back a check-in may be recorded (for registers migrated late). */
const MAX_BACKDATE_DAYS = 60;

async function explainLiveStayConflict(residentId: string, bedId: string): Promise<string> {
  const [residentStay, bedStay] = await Promise.all([
    db.stay.findFirst({ where: { residentId, status: { in: ["RESERVED", "ACTIVE"] } } }),
    db.stay.findFirst({ where: { bedId, status: { in: ["RESERVED", "ACTIVE"] } }, include: { resident: true } }),
  ]);
  if (bedStay && bedStay.residentId !== residentId) {
    return `This bed was just ${bedStay.status === "ACTIVE" ? "allocated" : "reserved"} for ${bedStay.resident.fullName}. Choose another bed.`;
  }
  if (residentStay) return "This resident already has a reserved or active bed. Transfer them instead.";
  return "The bed or resident changed while you were working. Refresh and try again.";
}

/**
 * Reserves a bed or checks a resident straight in (FR-03, FR-06). The partial
 * unique indexes on Stay make this safe under concurrency: of two simultaneous
 * requests for one bed, exactly one succeeds.
 */
export async function allocateBed(
  ctx: Ctx,
  input: {
    residentId: string;
    bedId: string;
    startDate: Date;
    monthlyRentPaise: number;
    depositPaise: number;
    mode: "RESERVE" | "CHECK_IN";
  },
) {
  assertCan(ctx, "stay.manage");
  const [resident, bed] = await Promise.all([
    db.resident.findFirst({ where: { id: input.residentId, ...scope(ctx) } }),
    db.bed.findFirst({
      where: { id: input.bedId, organizationId: ctx.organizationId },
      include: { room: true, property: true },
    }),
  ]);
  if (!resident) throw notFound("Resident");
  if (!bed) throw notFound("Bed");
  assertPropertyAccess(ctx, bed.propertyId);
  if (bed.property.archivedAt) throw conflict("This property is archived.");
  if (bed.block === "MAINTENANCE") throw conflict("This bed is under maintenance and cannot be allocated.");

  const today = todayDateOnly();
  if (input.mode === "CHECK_IN") {
    if (input.startDate > today) throw invalid("Check-in date cannot be in the future. Reserve the bed instead.");
    if (diffDays(input.startDate, today) > MAX_BACKDATE_DAYS) {
      throw invalid(`Check-in cannot be backdated more than ${MAX_BACKDATE_DAYS} days.`);
    }
  } else if (input.startDate < today) {
    throw invalid("A reservation must start today or later.");
  }

  try {
    return await db.$transaction(async (tx) => {
      const stay = await tx.stay.create({
        data: {
          organizationId: ctx.organizationId,
          propertyId: bed.propertyId,
          residentId: resident.id,
          bedId: bed.id,
          status: input.mode === "CHECK_IN" ? "ACTIVE" : "RESERVED",
          startDate: input.startDate,
          monthlyRentPaise: input.monthlyRentPaise,
          depositPaise: input.depositPaise,
        },
      });
      await tx.resident.update({
        where: { id: resident.id },
        data: { propertyId: bed.propertyId, status: input.mode === "CHECK_IN" ? "ACTIVE" : "PROSPECT" },
      });
      await audit(tx, ctx, {
        action: input.mode === "CHECK_IN" ? "stay.checked_in" : "stay.reserved",
        entityType: "Stay",
        entityId: stay.id,
        summary: `${input.mode === "CHECK_IN" ? "Checked in" : "Reserved"} ${resident.fullName} to ${bed.property.name} room ${bed.room.number}-${bed.label} from ${formatDate(input.startDate)} at ${formatINR(input.monthlyRentPaise)}/month`,
      });
      return stay;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict(await explainLiveStayConflict(resident.id, bed.id));
    throw error;
  }
}

async function liveStayInScope(ctx: Ctx, stayId: string) {
  const stay = await db.stay.findFirst({
    where: { id: stayId, ...scope(ctx) },
    include: { resident: true, bed: { include: { room: true } }, property: true },
  });
  if (!stay) throw notFound("Stay");
  return stay;
}

export async function checkInReservation(ctx: Ctx, stayId: string, checkInDate: Date) {
  assertCan(ctx, "stay.manage");
  const stay = await liveStayInScope(ctx, stayId);
  if (stay.status !== "RESERVED") throw conflict("Only a reservation can be checked in.");
  if (checkInDate > todayDateOnly()) throw invalid("Check-in date cannot be in the future.");
  await db.$transaction(async (tx) => {
    const updated = await tx.stay.updateMany({
      where: { id: stay.id, status: "RESERVED" },
      data: { status: "ACTIVE", startDate: checkInDate },
    });
    if (updated.count === 0) throw conflict("This reservation was already processed.");
    await tx.resident.update({ where: { id: stay.residentId }, data: { status: "ACTIVE" } });
    await audit(tx, ctx, {
      action: "stay.checked_in",
      entityType: "Stay",
      entityId: stay.id,
      summary: `Checked in ${stay.resident.fullName} to room ${stay.bed.room.number}-${stay.bed.label} on ${formatDate(checkInDate)}`,
    });
  });
}

/** Cancelling a reservation releases the hold but keeps the record for audit. */
export async function cancelReservation(ctx: Ctx, stayId: string, reason: string) {
  assertCan(ctx, "stay.manage");
  const stay = await liveStayInScope(ctx, stayId);
  if (stay.status !== "RESERVED") throw conflict("Only a reservation can be cancelled.");
  await db.$transaction(async (tx) => {
    const updated = await tx.stay.updateMany({
      where: { id: stay.id, status: "RESERVED" },
      data: { status: "CANCELLED", endReason: reason },
    });
    if (updated.count === 0) throw conflict("This reservation was already processed.");
    await audit(tx, ctx, {
      action: "stay.cancelled",
      entityType: "Stay",
      entityId: stay.id,
      summary: `Cancelled reservation of ${stay.resident.fullName} for room ${stay.bed.room.number}-${stay.bed.label}: ${reason}`,
    });
  });
}

/**
 * Moves an active resident to another bed from an effective date (FR-03).
 * The old stay closes only if the new one is created — both happen in one
 * transaction, so a failed transfer leaves the original allocation intact.
 * If the transfer month was already billed on the old bed, only the rent
 * difference for the remaining days is charged or credited.
 */
export async function transferResident(
  ctx: Ctx,
  input: { stayId: string; bedId: string; effectiveDate: Date; monthlyRentPaise: number; reason: string },
) {
  assertCan(ctx, "stay.manage");
  const stay = await liveStayInScope(ctx, input.stayId);
  if (stay.status !== "ACTIVE") throw conflict("Only a checked-in resident can be transferred.");
  if (stay.noticeGivenAt) throw conflict("This resident is serving notice. Withdraw the notice before transferring.");
  if (input.bedId === stay.bedId) throw invalid("Choose a different bed.");
  if (input.effectiveDate <= stay.startDate) throw invalid("The transfer must take effect after the stay started.");
  if (diffDays(todayDateOnly(), input.effectiveDate) > 31) throw invalid("Transfers can be scheduled at most 31 days ahead.");

  const bed = await db.bed.findFirst({
    where: { id: input.bedId, organizationId: ctx.organizationId },
    include: { room: true, property: true },
  });
  if (!bed) throw notFound("Bed");
  assertPropertyAccess(ctx, bed.propertyId);
  if (bed.block === "MAINTENANCE") throw conflict("The target bed is under maintenance.");
  if (bed.property.archivedAt) throw conflict("The target property is archived.");

  const period = periodOf(input.effectiveDate);
  try {
    return await db.$transaction(async (tx) => {
      await lockResident(tx, stay.residentId);
      const closed = await tx.stay.updateMany({
        where: { id: stay.id, status: "ACTIVE" },
        data: {
          status: "ENDED",
          endDate: addDays(input.effectiveDate, -1),
          endReason: `Transferred to ${bed.property.name} ${bed.room.number}-${bed.label}: ${input.reason}`,
        },
      });
      if (closed.count === 0) throw conflict("This stay changed while you were working. Refresh and try again.");

      const next = await tx.stay.create({
        data: {
          organizationId: ctx.organizationId,
          propertyId: bed.propertyId,
          residentId: stay.residentId,
          bedId: bed.id,
          status: "ACTIVE",
          startDate: input.effectiveDate,
          monthlyRentPaise: input.monthlyRentPaise,
          depositPaise: stay.depositPaise,
          previousStayId: stay.id,
        },
      });
      await tx.resident.update({ where: { id: stay.residentId }, data: { propertyId: bed.propertyId } });
      // Deposit stays with the resident; re-point open deposit entries to the new stay.
      await tx.depositEntry.updateMany({ where: { stayId: stay.id }, data: { stayId: next.id } });

      const oldInvoice = await tx.invoice.findUnique({ where: { stayId_period: { stayId: stay.id, period } } });
      if (oldInvoice && oldInvoice.status !== "VOID") {
        const diff = transferRentDifference({
          oldRentPaise: stay.monthlyRentPaise,
          newRentPaise: input.monthlyRentPaise,
          effectiveDate: input.effectiveDate,
          period,
        });
        const charge = Math.max(diff.amountPaise, 0);
        const number = await nextNumber(tx, ctx.organizationId, "INV");
        await tx.invoice.create({
          data: {
            organizationId: ctx.organizationId,
            propertyId: bed.propertyId,
            residentId: stay.residentId,
            stayId: next.id,
            number,
            period,
            issueDate: todayDateOnly(),
            dueDate: oldInvoice.dueDate > input.effectiveDate ? oldInvoice.dueDate : input.effectiveDate,
            totalPaise: charge,
            status: charge === 0 ? "PAID" : "ISSUED",
            createdById: ctx.userId,
            lines: {
              create: [
                {
                  kind: "RENT",
                  description:
                    charge > 0
                      ? `Rent difference after transfer, ${formatPeriod(period)} (${diff.remainingDays} days)`
                      : `${formatPeriod(period)} rent already billed on ${oldInvoice.number}`,
                  amountPaise: charge,
                },
              ],
            },
          },
        });
        if (diff.amountPaise < 0) {
          const receiptNumber = await nextNumber(tx, ctx.organizationId, "RCP");
          await tx.payment.create({
            data: {
              organizationId: ctx.organizationId,
              propertyId: bed.propertyId,
              residentId: stay.residentId,
              receiptNumber,
              amountPaise: -diff.amountPaise,
              method: "ADJUSTMENT",
              reference: `Lower rent after transfer, ${formatPeriod(period)}`,
              receivedOn: input.effectiveDate,
              idempotencyKey: `transfer:${next.id}`,
              recordedById: ctx.userId,
            },
          });
        }
        await applyCredit(tx, stay.residentId);
      }

      await audit(tx, ctx, {
        action: "stay.transferred",
        entityType: "Stay",
        entityId: next.id,
        summary: `Transferred ${stay.resident.fullName} from ${stay.bed.room.number}-${stay.bed.label} to ${bed.property.name} ${bed.room.number}-${bed.label} effective ${formatDate(input.effectiveDate)}: ${input.reason}`,
      });
      return next;
    }, TX_OPTIONS);
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict(await explainLiveStayConflict(stay.residentId, bed.id));
    throw error;
  }
}

/**
 * Records a notice to vacate (FR-10). The original notice timestamp is kept;
 * the exit date respects the property's notice period. Residents can give
 * notice for their own stay only, dated today.
 */
export async function giveNotice(
  ctx: Ctx,
  input: { stayId: string; noticeDate: Date; requestedExitDate?: Date },
) {
  const isResident = ctx.role === "RESIDENT";
  if (!isResident) assertCan(ctx, "stay.manage");
  const stay = await db.stay.findFirst({
    where: {
      id: input.stayId,
      ...(isResident
        ? { organizationId: ctx.organizationId, residentId: ctx.residentId ?? "-" }
        : scope(ctx)),
    },
    include: { property: true, resident: true },
  });
  if (!stay) throw notFound("Stay");
  if (stay.status !== "ACTIVE") throw conflict("Notice can only be given for an active stay.");
  if (stay.noticeGivenAt) throw conflict(`Notice was already given on ${formatDate(stay.noticeGivenAt)}.`);

  const today = todayDateOnly();
  const noticeDate = isResident ? today : input.noticeDate;
  if (noticeDate > today) throw invalid("Notice date cannot be in the future.");
  if (input.requestedExitDate && input.requestedExitDate < noticeDate) {
    throw invalid("Exit date cannot be before the notice date.");
  }
  const exitDate = computeExitDate(noticeDate, stay.property.noticePeriodDays, input.requestedExitDate);
  await db.$transaction(async (tx) => {
    const updated = await tx.stay.updateMany({
      where: { id: stay.id, status: "ACTIVE", noticeGivenAt: null },
      data: { noticeGivenAt: noticeDate, expectedExitDate: exitDate },
    });
    if (updated.count === 0) throw conflict("Notice was already recorded.");
    await tx.resident.update({ where: { id: stay.residentId }, data: { status: "NOTICE" } });
    await audit(tx, ctx, {
      action: "stay.notice",
      entityType: "Stay",
      entityId: stay.id,
      summary: `${isResident ? "Resident gave" : "Recorded"} notice for ${stay.resident.fullName}; earliest exit ${formatDate(exitDate)}`,
    });
  });
  return { exitDate };
}

export async function withdrawNotice(ctx: Ctx, stayId: string) {
  assertCan(ctx, "stay.manage");
  const stay = await liveStayInScope(ctx, stayId);
  if (!stay.noticeGivenAt) throw conflict("No notice has been given for this stay.");
  const settlement = await db.settlement.findUnique({ where: { stayId } });
  if (settlement && settlement.status !== "DRAFT") throw conflict("A settlement is already approved for this stay.");
  await db.$transaction(async (tx) => {
    if (settlement) await tx.settlement.delete({ where: { id: settlement.id } });
    await tx.stay.update({ where: { id: stay.id }, data: { noticeGivenAt: null, expectedExitDate: null } });
    await tx.resident.update({ where: { id: stay.residentId }, data: { status: "ACTIVE" } });
    await audit(tx, ctx, {
      action: "stay.notice_withdrawn",
      entityType: "Stay",
      entityId: stay.id,
      summary: `Withdrew notice of ${stay.resident.fullName} (originally given ${formatDate(stay.noticeGivenAt)})`,
    });
  });
}

export function assertResidentOwnsStay(ctx: Ctx, residentId: string) {
  if (ctx.role === "RESIDENT" && ctx.residentId !== residentId) throw forbidden();
}
