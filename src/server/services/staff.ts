import { db } from "@/lib/db";
import { assertCan, type Ctx } from "@/server/auth/context";
import { ROLE_LABELS } from "@/server/auth/permissions";
import { conflict, invalid, isUniqueViolation, notFound } from "@/server/errors";
import { issueInvite } from "./accounts";
import { audit } from "./shared";

type StaffRole = "MANAGER" | "ACCOUNTANT" | "MAINTENANCE";

async function assertOwnProperties(ctx: Ctx, propertyIds: string[]) {
  const count = await db.property.count({ where: { id: { in: propertyIds }, organizationId: ctx.organizationId } });
  if (count !== new Set(propertyIds).size) throw invalid("One of the selected properties does not exist.");
}

export async function listStaff(ctx: Ctx) {
  assertCan(ctx, "staff.manage");
  return db.user.findMany({
    where: { organizationId: ctx.organizationId, role: { not: "RESIDENT" } },
    orderBy: [{ isActive: "desc" }, { role: "asc" }, { name: "asc" }],
    include: {
      propertyAccess: { include: { property: { select: { id: true, name: true } } } },
      invites: { where: { usedAt: null }, select: { expiresAt: true } },
    },
  });
}

/** Individual accounts only — no shared logins (FR-14). Returns a one-time invitation link. */
export async function inviteStaff(
  ctx: Ctx,
  input: { name: string; email: string; role: StaffRole; propertyIds: string[] },
): Promise<string> {
  assertCan(ctx, "staff.manage");
  await assertOwnProperties(ctx, input.propertyIds);
  let userId: string;
  try {
    userId = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          organizationId: ctx.organizationId,
          name: input.name,
          email: input.email,
          role: input.role,
          propertyAccess: { create: input.propertyIds.map((propertyId) => ({ propertyId })) },
        },
      });
      await audit(tx, ctx, {
        action: "staff.invited",
        entityType: "User",
        entityId: user.id,
        summary: `Invited ${input.name} as ${ROLE_LABELS[input.role]}`,
      });
      return user.id;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict("An account with this email already exists.");
    throw error;
  }
  return issueInvite(userId);
}

async function staffMember(ctx: Ctx, userId: string) {
  const user = await db.user.findFirst({
    where: { id: userId, organizationId: ctx.organizationId, role: { notIn: ["RESIDENT", "OWNER"] } },
  });
  if (!user) throw notFound("Staff member");
  return user;
}

/** Changing role or scope revokes existing sessions so new limits apply immediately. */
export async function updateStaff(ctx: Ctx, input: { userId: string; role: StaffRole; propertyIds: string[] }) {
  assertCan(ctx, "staff.manage");
  const user = await staffMember(ctx, input.userId);
  await assertOwnProperties(ctx, input.propertyIds);
  await db.$transaction(async (tx) => {
    await tx.propertyAccess.deleteMany({ where: { userId: user.id } });
    await tx.propertyAccess.createMany({
      data: input.propertyIds.map((propertyId) => ({ userId: user.id, propertyId })),
    });
    await tx.user.update({
      where: { id: user.id },
      data: { role: input.role, sessionVersion: { increment: 1 } },
    });
    await audit(tx, ctx, {
      action: "staff.updated",
      entityType: "User",
      entityId: user.id,
      summary: `Changed ${user.name} to ${ROLE_LABELS[input.role]} with access to ${input.propertyIds.length} propert${input.propertyIds.length === 1 ? "y" : "ies"}`,
    });
  });
}

export async function setStaffActive(ctx: Ctx, userId: string, active: boolean) {
  assertCan(ctx, "staff.manage");
  const user = await staffMember(ctx, userId);
  if (user.id === ctx.userId) throw conflict("You cannot deactivate yourself.");
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      // Bumping the session version signs the user out everywhere.
      data: { isActive: active, sessionVersion: { increment: 1 } },
    });
    await audit(tx, ctx, {
      action: active ? "staff.reactivated" : "staff.deactivated",
      entityType: "User",
      entityId: user.id,
      summary: `${active ? "Reactivated" : "Deactivated"} ${user.name}`,
    });
  });
}

export async function reissueStaffInvite(ctx: Ctx, userId: string): Promise<string> {
  assertCan(ctx, "staff.manage");
  const user = await staffMember(ctx, userId);
  if (!user.isActive) throw conflict("Reactivate this account first.");
  if (user.passwordHash) throw conflict(`${user.name} has already set a password.`);
  return issueInvite(user.id);
}
