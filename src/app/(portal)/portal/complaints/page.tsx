import type { Metadata } from "next";
import { ClipboardListIcon } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/display";
import { StatusBadge } from "@/components/status";
import { TicketTimeline } from "@/components/ticket-timeline";
import { db } from "@/lib/db";
import { requirePage } from "@/server/auth/session";
import { formatDate } from "@/server/domain/dates";
import { listTickets } from "@/server/services/tickets";
import { ConfirmResolution, NewComplaintDialog } from "./complaint-form";

export const metadata: Metadata = { title: "Complaints" };

export default async function ComplaintsPage() {
  const ctx = await requirePage("portal.use");
  const [tickets, activeStay] = await Promise.all([
    listTickets(ctx),
    db.stay.findFirst({ where: { residentId: ctx.residentId ?? "-", status: "ACTIVE" }, select: { id: true } }),
  ]);
  const events = await db.ticketEvent.findMany({
    where: { ticketId: { in: tickets.map((t) => t.id) } },
    orderBy: { createdAt: "asc" },
  });

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Complaints & repairs" description="Track every request from submission to resolution." actions={<NewComplaintDialog disabled={!activeStay} />} />
      {tickets.length === 0 ? (
        <EmptyState icon={ClipboardListIcon} title="No complaints yet" description="Something broken or not working? Raise it here and follow its progress." />
      ) : (
        <ul className="space-y-4">
          {tickets.map((ticket) => (
            <li key={ticket.id} className="rounded-xl border bg-card p-4">
              <details>
                <summary className="flex cursor-pointer list-none flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">{ticket.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {ticket.number} · {ticket.category} · {formatDate(ticket.createdAt)} · {ticket.assignee ? `handled by ${ticket.assignee.name}` : "awaiting assignment"}
                    </p>
                  </div>
                  <StatusBadge kind="ticket" value={ticket.status} />
                </summary>
                <div className="mt-4 space-y-4">
                  <p className="whitespace-pre-wrap text-sm">{ticket.description}</p>
                  <TicketTimeline events={events.filter((e) => e.ticketId === ticket.id)} />
                  {ticket.status === "RESOLVED" ? <ConfirmResolution ticketId={ticket.id} /> : null}
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
