import { db } from "@/lib/db";
import type { Prisma, ResidentStatus } from "@/generated/prisma/client";
import { assertCan, assertPropertyAccess, scope, type Ctx, scopeTo } from "@/server/auth/context";
import { conflict, isUniqueViolation, notFound } from "@/server/errors";
import { issueInvite } from "./accounts";
import { balanceFor, statementFor } from "./ledger";
import { audit } from "./shared";

export interface ResidentInput {
  propertyId: string;
  fullName: string;
  phone: string;
  email?: string;
  idType?: string;
  idLast4?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  occupation?: string;
  notes?: string;
}

export async function listResidents(
  ctx: Ctx,
  filters: { q?: string; status?: ResidentStatus; propertyId?: string } = {},
) {
  assertCan(ctx, "resident.view");
  const where: Prisma.ResidentWhereInput = {
    ...scopeTo(ctx, filters.propertyId),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.q
      ? {
          OR: [
            { fullName: { contains: filters.q, mode: "insensitive" } },
            { phone: { contains: filters.q.replace(/\D/g, "") || filters.q } },
            { email: { contains: filters.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const residents = await db.resident.findMany({
    where,
    orderBy: [{ status: "asc" }, { fullName: "asc" }],
    take: 300,
    include: {
      property: { select: { name: true } },
      stays: {
        where: { status: { in: ["RESERVED", "ACTIVE"] } },
        include: { bed: { include: { room: true } } },
      },
    },
  });
  const dues = await db.invoice.groupBy({
    by: ["residentId"],
    where: { residentId: { in: residents.map((r) => r.id) }, status: { in: ["ISSUED", "PARTIAL"] } },
    _sum: { totalPaise: true, paidPaise: true },
  });
  const dueByResident = new Map(dues.map((d) => [d.residentId, (d._sum.totalPaise ?? 0) - (d._sum.paidPaise ?? 0)]));
  return residents.map(({ stays, ...resident }) => ({
    ...resident,
    stay: stays[0] ?? null,
    outstandingPaise: dueByResident.get(resident.id) ?? 0,
  }));
}

export async function getResidentProfile(ctx: Ctx, residentId: string) {
  assertCan(ctx, "resident.view");
  const resident = await db.resident.findFirst({
    where: { id: residentId, ...scope(ctx) },
    include: {
      property: true,
      user: { select: { id: true, email: true, isActive: true, passwordHash: true, lastLoginAt: true } },
      stays: {
        orderBy: { startDate: "desc" },
        include: {
          bed: { include: { room: true } },
          property: { select: { id: true, name: true, noticePeriodDays: true } },
          settlement: { include: { items: true } },
        },
      },
      deposits: { orderBy: { createdAt: "asc" } },
      tickets: { orderBy: { createdAt: "desc" }, take: 10 },
    },
  });
  if (!resident) throw notFound("Resident");
  const [balance, statement, invoices] = await Promise.all([
    balanceFor(resident.id),
    statementFor(resident.id),
    db.invoice.findMany({ where: { residentId: resident.id }, orderBy: { issueDate: "desc" }, take: 50 }),
  ]);
  const { user, ...rest } = resident;
  return {
    ...rest,
    portal: user
      ? { email: user.email, active: user.isActive, activated: Boolean(user.passwordHash), lastLoginAt: user.lastLoginAt }
      : null,
    liveStay: resident.stays.find((stay) => stay.status === "RESERVED" || stay.status === "ACTIVE") ?? null,
    balance,
    statement,
    invoices,
  };
}

async function duplicateMessage(organizationId: string, phone: string) {
  const existing = await db.resident.findFirst({ where: { organizationId, phone }, select: { fullName: true } });
  return existing
    ? `${existing.fullName} is already registered with this phone number.`
    : "A resident with this phone number already exists.";
}

export async function createResident(ctx: Ctx, input: ResidentInput) {
  assertCan(ctx, "resident.manage");
  assertPropertyAccess(ctx, input.propertyId);
  const property = await db.property.findFirst({
    where: { id: input.propertyId, organizationId: ctx.organizationId, archivedAt: null },
  });
  if (!property) throw notFound("Property");
  try {
    return await db.$transaction(async (tx) => {
      const resident = await tx.resident.create({ data: { ...input, organizationId: ctx.organizationId } });
      await audit(tx, ctx, {
        action: "resident.created",
        entityType: "Resident",
        entityId: resident.id,
        summary: `Registered ${resident.fullName} at ${property.name}`,
      });
      return resident;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict(await duplicateMessage(ctx.organizationId, input.phone));
    throw error;
  }
}

export async function updateResident(ctx: Ctx, residentId: string, input: Omit<ResidentInput, "propertyId">) {
  assertCan(ctx, "resident.manage");
  const resident = await db.resident.findFirst({ where: { id: residentId, ...scope(ctx) } });
  if (!resident) throw notFound("Resident");
  try {
    await db.$transaction(async (tx) => {
      await tx.resident.update({ where: { id: resident.id }, data: input });
      await audit(tx, ctx, {
        action: "resident.updated",
        entityType: "Resident",
        entityId: resident.id,
        summary: `Updated profile of ${input.fullName}`,
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict(await duplicateMessage(ctx.organizationId, input.phone));
    throw error;
  }
}

/**
 * Creates (or refreshes) the resident's portal login and returns a one-time
 * invitation link the manager can share over WhatsApp/SMS.
 */
export async function inviteResidentToPortal(ctx: Ctx, residentId: string): Promise<string> {
  assertCan(ctx, "resident.manage");
  const resident = await db.resident.findFirst({ where: { id: residentId, ...scope(ctx) }, include: { user: true } });
  if (!resident) throw notFound("Resident");
  if (!resident.email) throw conflict("Add an email address to the resident's profile first — it is their login.");
  let userId = resident.user?.id;
  if (!userId) {
    try {
      const user = await db.user.create({
        data: {
          organizationId: ctx.organizationId,
          name: resident.fullName,
          email: resident.email,
          role: "RESIDENT",
          residentId: resident.id,
        },
      });
      userId = user.id;
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict("This email address is already used by another account.");
      throw error;
    }
  }
  const link = await issueInvite(userId);
  await db.$transaction((tx) =>
    audit(tx, ctx, {
      action: "resident.invited",
      entityType: "Resident",
      entityId: resident.id,
      summary: `Issued portal invitation to ${resident.fullName}`,
    }),
  );
  return link;
}
