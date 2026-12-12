import type { Tx } from "@/lib/db";
import type { Ctx } from "@/server/auth/context";

/** Appends an audit entry inside the caller's transaction (PRD §13 Audit). */
export async function audit(
  tx: Tx,
  ctx: Pick<Ctx, "organizationId" | "userId" | "name">,
  entry: { action: string; entityType: string; entityId?: string | null; summary: string },
): Promise<void> {
  await tx.auditLog.create({
    data: {
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      actorName: ctx.name,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      summary: entry.summary,
    },
  });
}

/** Gap-free, per-organization document numbers such as INV-000042. */
export async function nextNumber(tx: Tx, organizationId: string, key: "INV" | "RCP" | "TKT"): Promise<string> {
  const counter = await tx.counter.upsert({
    where: { organizationId_key: { organizationId, key } },
    create: { organizationId, key, value: 1 },
    update: { value: { increment: 1 } },
  });
  return `${key}-${String(counter.value).padStart(6, "0")}`;
}

/**
 * Serialises money movements for one resident: concurrent payments, invoices
 * and settlements for the same resident wait for each other, so allocations
 * can never double-spend the same credit.
 */
export async function lockResident(tx: Tx, residentId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Resident" WHERE id = ${residentId} FOR UPDATE`;
}

/** Postgres-friendly long transaction options for multi-row business operations. */
export const TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 } as const;
