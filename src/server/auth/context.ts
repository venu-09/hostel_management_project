import type { Role } from "@/generated/prisma/enums";
import { forbidden } from "@/server/errors";
import { can, type Permission } from "./permissions";

/**
 * Everything a service needs to know about the caller. Built only from a
 * verified session — never from request input.
 */
export interface Ctx {
  userId: string;
  organizationId: string;
  organizationName: string;
  name: string;
  email: string;
  role: Role;
  residentId: string | null;
  /** "ALL" for owners; otherwise the properties this staff member is assigned to. */
  propertyIds: string[] | "ALL";
}

export function assertCan(ctx: Ctx, permission: Permission): void {
  if (!can(ctx.role, permission)) throw forbidden();
}

export function hasPropertyAccess(ctx: Ctx, propertyId: string): boolean {
  return ctx.propertyIds === "ALL" || ctx.propertyIds.includes(propertyId);
}

export function assertPropertyAccess(ctx: Ctx, propertyId: string): void {
  if (!hasPropertyAccess(ctx, propertyId)) throw forbidden("You do not have access to this property.");
}

/** Prisma `where` fragment restricting rows to the caller's organization and properties. */
export function scope(ctx: Ctx): { organizationId: string; propertyId?: { in: string[] } } {
  return ctx.propertyIds === "ALL"
    ? { organizationId: ctx.organizationId }
    : { organizationId: ctx.organizationId, propertyId: { in: ctx.propertyIds } };
}

/**
 * Like `scope`, optionally narrowed to one property. Never widens access: a
 * property the caller cannot see is rejected instead of overriding the scope.
 */
export function scopeTo(ctx: Ctx, propertyId?: string): { organizationId: string; propertyId?: string | { in: string[] } } {
  if (!propertyId) return scope(ctx);
  assertPropertyAccess(ctx, propertyId);
  return { organizationId: ctx.organizationId, propertyId };
}
