import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { jwtVerify, SignJWT } from "jose";
import { db } from "@/lib/db";
import type { Ctx } from "./context";
import { can, homePathFor, type Permission } from "./permissions";

export const SESSION_COOKIE = "hh_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

function secretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("AUTH_SECRET must be set to a random string of at least 32 characters");
  }
  return new TextEncoder().encode(secret);
}

interface SessionClaims {
  sub: string;
  ver: number;
}

export async function startSession(user: { id: string; sessionVersion: number }): Promise<void> {
  const token = await new SignJWT({ ver: user.sessionVersion })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(secretKey());
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

async function readClaims(): Promise<SessionClaims | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    if (typeof payload.sub !== "string" || typeof payload.ver !== "number") return null;
    return { sub: payload.sub, ver: payload.ver };
  } catch {
    return null;
  }
}

/**
 * Resolves the current caller. The signed cookie only identifies the user;
 * the database decides whether the session is still valid, so deactivating a
 * user or bumping their session version revokes access on the next request.
 * Memoised per request.
 */
export const getSession = cache(async (): Promise<Ctx | null> => {
  const claims = await readClaims();
  if (!claims) return null;
  const user = await db.user.findUnique({
    where: { id: claims.sub },
    include: { organization: true, propertyAccess: { select: { propertyId: true } } },
  });
  if (!user || !user.isActive || user.sessionVersion !== claims.ver) return null;
  return {
    userId: user.id,
    organizationId: user.organizationId,
    organizationName: user.organization.name,
    name: user.name,
    email: user.email,
    role: user.role,
    residentId: user.residentId,
    propertyIds: user.role === "OWNER" ? "ALL" : user.propertyAccess.map((access) => access.propertyId),
  };
});

/** For pages: redirects to login when signed out and home when not permitted. */
export async function requirePage(permission?: Permission): Promise<Ctx> {
  const ctx = await getSession();
  if (!ctx) redirect("/login");
  if (permission && !can(ctx.role, permission)) redirect(homePathFor(ctx.role));
  return ctx;
}
