export type DomainErrorCode = "NOT_FOUND" | "FORBIDDEN" | "CONFLICT" | "VALIDATION" | "UNAUTHENTICATED";

/**
 * An expected business failure whose message is safe to show to the user.
 * Anything else that is thrown is treated as an unexpected error and logged.
 */
export class DomainError extends Error {
  constructor(
    public readonly code: DomainErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export const notFound = (what: string) => new DomainError("NOT_FOUND", `${what} not found.`);
export const forbidden = (message = "You do not have permission to do that.") =>
  new DomainError("FORBIDDEN", message);
export const conflict = (message: string) => new DomainError("CONFLICT", message);
export const invalid = (message: string) => new DomainError("VALIDATION", message);

/** Prisma unique-constraint violation (also raised by our partial unique indexes). */
export function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const code = (error as { code?: unknown }).code;
  if (code === "P2002" || code === "23505") return true;
  const message = String((error as { message?: unknown }).message ?? "");
  return message.includes("Unique constraint") || message.includes("duplicate key value");
}
