import { db } from "@/lib/db";
import type { Role } from "@/generated/prisma/enums";
import { conflict, DomainError, invalid } from "@/server/errors";
import { createToken, hashPassword, hashToken, verifyPassword } from "@/server/auth/password";
import { isUniqueViolation } from "@/server/errors";
import { audit } from "./shared";

const INVITE_TTL_DAYS = 7;

/** Creates an organization and its owner account (PRD journey: organization setup). */
export async function registerOrganization(input: {
  organizationName: string;
  name: string;
  email: string;
  password: string;
}) {
  const passwordHash = await hashPassword(input.password);
  try {
    return await db.$transaction(async (tx) => {
      const organization = await tx.organization.create({ data: { name: input.organizationName } });
      const user = await tx.user.create({
        data: {
          organizationId: organization.id,
          name: input.name,
          email: input.email,
          passwordHash,
          role: "OWNER",
        },
      });
      await audit(tx, { organizationId: organization.id, userId: user.id, name: user.name }, {
        action: "organization.created",
        entityType: "Organization",
        entityId: organization.id,
        summary: `Created organization ${organization.name}`,
      });
      return user;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict("An account with this email already exists. Sign in instead.");
    throw error;
  }
}

export async function authenticate(email: string, password: string) {
  const user = await db.user.findUnique({ where: { email } });
  const valid = await verifyPassword(password, user?.passwordHash ?? null);
  if (!user || !valid) throw new DomainError("UNAUTHENTICATED", "Incorrect email or password.");
  if (!user.isActive) throw new DomainError("FORBIDDEN", "This account has been deactivated. Contact your administrator.");
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  return user;
}

/** Issues a fresh one-time invitation link, replacing any unused earlier link. */
export async function issueInvite(userId: string): Promise<string> {
  const { token, tokenHash } = createToken();
  await db.$transaction([
    db.invite.deleteMany({ where: { userId, usedAt: null } }),
    db.invite.create({
      data: { userId, tokenHash, expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * 86_400_000) },
    }),
  ]);
  return `/invite/${token}`;
}

export async function findInvite(token: string) {
  const invite = await db.invite.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { include: { organization: true } } },
  });
  if (!invite || invite.usedAt || invite.expiresAt < new Date() || !invite.user.isActive) return null;
  return invite;
}

/** Sets the password for an invited user. Each link works once. */
export async function acceptInvite(token: string, password: string) {
  const passwordHash = await hashPassword(password);
  return db.$transaction(async (tx) => {
    const invite = await tx.invite.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
    if (!invite || invite.expiresAt < new Date() || !invite.user.isActive) {
      throw invalid("This invitation link is invalid or has expired. Ask for a new one.");
    }
    // Conditional update makes a double submission harmless: only one can claim the invite.
    const claimed = await tx.invite.updateMany({ where: { id: invite.id, usedAt: null }, data: { usedAt: new Date() } });
    if (claimed.count === 0) throw invalid("This invitation link has already been used. Sign in instead.");
    const user = await tx.user.update({
      where: { id: invite.userId },
      data: { passwordHash, sessionVersion: { increment: 1 } },
    });
    await audit(tx, { organizationId: user.organizationId, userId: user.id, name: user.name }, {
      action: "user.activated",
      entityType: "User",
      entityId: user.id,
      summary: `${user.name} accepted their invitation`,
    });
    return user;
  });
}

export function roleNeedsProperties(role: Role) {
  return role !== "OWNER";
}
