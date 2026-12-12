import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";

const COST = 10;
// Compared against when a user has no password, so response timing does not reveal it.
const DUMMY_HASH = bcrypt.hashSync("dummy-password-for-timing", COST);

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, COST);
}

export function verifyPassword(password: string, hash: string | null): Promise<boolean> {
  return bcrypt.compare(password, hash ?? DUMMY_HASH);
}

/** Random URL-safe token for invitations; only its SHA-256 hash is stored. */
export function createToken(): { token: string; tokenHash: string } {
  const token = randomBytes(24).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
