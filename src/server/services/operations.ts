import { db } from "@/lib/db";
import type { Audience } from "@/generated/prisma/client";
import { assertCan, assertPropertyAccess, type Ctx, scopeTo } from "@/server/auth/context";
import { formatINR } from "@/server/domain/money";
import { forbidden, notFound } from "@/server/errors";
import { audit } from "./shared";

/* ---------------- expenses (FR-11) ---------------- */

export async function createExpense(
  ctx: Ctx,
  input: { propertyId: string; category: string; vendor?: string; description?: string; amountPaise: number; spentOn: Date },
) {
  assertCan(ctx, "expense.manage");
  assertPropertyAccess(ctx, input.propertyId);
  const property = await db.property.findFirst({ where: { id: input.propertyId, organizationId: ctx.organizationId } });
  if (!property) throw notFound("Property");
  return db.$transaction(async (tx) => {
    const expense = await tx.expense.create({
      data: { ...input, organizationId: ctx.organizationId, recordedById: ctx.userId },
    });
    await audit(tx, ctx, {
      action: "expense.recorded",
      entityType: "Expense",
      entityId: expense.id,
      summary: `${input.category} expense ${formatINR(input.amountPaise)} at ${property.name}${input.vendor ? ` (${input.vendor})` : ""}`,
    });
    return expense;
  });
}

export async function listExpenses(ctx: Ctx, filters: { propertyId?: string; from?: Date; to?: Date } = {}) {
  assertCan(ctx, "expense.view");
  return db.expense.findMany({
    where: {
      ...scopeTo(ctx, filters.propertyId),
      ...(filters.from || filters.to ? { spentOn: { gte: filters.from, lte: filters.to } } : {}),
    },
    orderBy: [{ spentOn: "desc" }, { createdAt: "desc" }],
    take: 300,
    include: { property: { select: { name: true } } },
  });
}

/* ---------------- announcements (FR-13) ---------------- */

export async function createAnnouncement(
  ctx: Ctx,
  input: { propertyId?: string; title: string; body: string; audience: Audience; pinned: boolean },
) {
  assertCan(ctx, "announcement.manage");
  // Organization-wide notices are reserved for owners; others post to their properties.
  if (!input.propertyId && ctx.propertyIds !== "ALL") throw forbidden("Choose one of your properties.");
  if (input.propertyId) assertPropertyAccess(ctx, input.propertyId);
  return db.$transaction(async (tx) => {
    const announcement = await tx.announcement.create({
      data: { ...input, organizationId: ctx.organizationId, createdById: ctx.userId },
    });
    await audit(tx, ctx, {
      action: "announcement.published",
      entityType: "Announcement",
      entityId: announcement.id,
      summary: `Published "${input.title}"`,
    });
    return announcement;
  });
}

export async function deleteAnnouncement(ctx: Ctx, announcementId: string) {
  assertCan(ctx, "announcement.manage");
  const announcement = await db.announcement.findFirst({
    where: { id: announcementId, organizationId: ctx.organizationId },
  });
  if (!announcement) throw notFound("Announcement");
  if (announcement.propertyId) assertPropertyAccess(ctx, announcement.propertyId);
  else if (ctx.propertyIds !== "ALL") throw forbidden();
  await db.$transaction(async (tx) => {
    await tx.announcement.delete({ where: { id: announcement.id } });
    await audit(tx, ctx, {
      action: "announcement.removed",
      entityType: "Announcement",
      entityId: announcement.id,
      summary: `Removed "${announcement.title}"`,
    });
  });
}

/** Notices visible to the caller, respecting audience and property. */
export async function listAnnouncements(ctx: Ctx, { take = 50 } = {}) {
  let propertyFilter: string[] | "ALL" = ctx.propertyIds;
  let audiences: Audience[] = ["EVERYONE", "STAFF", "RESIDENTS"];
  if (ctx.role === "RESIDENT") {
    const resident = await db.resident.findUnique({ where: { id: ctx.residentId ?? "-" } });
    propertyFilter = resident ? [resident.propertyId] : [];
    audiences = ["EVERYONE", "RESIDENTS"];
  } else {
    assertCan(ctx, "announcement.view");
    if (ctx.role === "MAINTENANCE" || ctx.role === "ACCOUNTANT") audiences = ["EVERYONE", "STAFF"];
  }
  return db.announcement.findMany({
    where: {
      organizationId: ctx.organizationId,
      audience: { in: audiences },
      ...(propertyFilter === "ALL"
        ? {}
        : { OR: [{ propertyId: null }, { propertyId: { in: propertyFilter } }] }),
    },
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
    take,
    include: { property: { select: { name: true } } },
  });
}

/* ---------------- audit (PRD §13) ---------------- */

export async function listAuditLog(ctx: Ctx, { q, take = 200 }: { q?: string; take?: number } = {}) {
  assertCan(ctx, "audit.view");
  return db.auditLog.findMany({
    where: {
      organizationId: ctx.organizationId,
      ...(q
        ? {
            OR: [
              { summary: { contains: q, mode: "insensitive" } },
              { actorName: { contains: q, mode: "insensitive" } },
              { action: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take,
  });
}
