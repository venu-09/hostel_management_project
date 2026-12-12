import { db } from "@/lib/db";
import { assertCan, type Ctx } from "@/server/auth/context";
import { notFound } from "@/server/errors";
import { balanceFor, statementFor } from "./ledger";

/** Everything a resident sees on their portal — their own records only (FR-15). */
export async function portalOverview(ctx: Ctx) {
  assertCan(ctx, "portal.use");
  const resident = await db.resident.findFirst({
    where: { id: ctx.residentId ?? "-", organizationId: ctx.organizationId },
    include: {
      property: true,
      stays: {
        orderBy: { startDate: "desc" },
        include: { bed: { include: { room: true } }, settlement: true },
      },
    },
  });
  if (!resident) throw notFound("Resident profile");
  const [balance, statement, invoices, payments, tickets] = await Promise.all([
    balanceFor(resident.id),
    statementFor(resident.id),
    db.invoice.findMany({ where: { residentId: resident.id, status: { not: "VOID" } }, orderBy: { issueDate: "desc" } }),
    db.payment.findMany({ where: { residentId: resident.id }, orderBy: { receivedOn: "desc" } }),
    db.ticket.findMany({
      where: { residentId: resident.id },
      orderBy: { createdAt: "desc" },
      include: { assignee: { select: { name: true } } },
    }),
  ]);
  const currentStay =
    resident.stays.find((stay) => stay.status === "ACTIVE" || stay.status === "RESERVED") ?? null;
  return { resident, currentStay, balance, statement, invoices, payments, tickets };
}
