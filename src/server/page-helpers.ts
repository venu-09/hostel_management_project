import "server-only";
import { notFound } from "next/navigation";
import { DomainError } from "@/server/errors";

/**
 * Loads data for a page. Records that do not exist — or that the caller may
 * not see — render the 404 page, so the response never reveals which IDs exist.
 */
export async function loadOr404<T>(load: Promise<T>): Promise<T> {
  try {
    return await load;
  } catch (error) {
    if (error instanceof DomainError && (error.code === "NOT_FOUND" || error.code === "FORBIDDEN")) notFound();
    throw error;
  }
}

/** Reads a single string search param. */
export function param(value: string | string[] | undefined): string | undefined {
  const single = Array.isArray(value) ? value[0] : value;
  return single?.trim() ? single.trim() : undefined;
}
