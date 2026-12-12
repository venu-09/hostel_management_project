import type { Metadata } from "next";
import Link from "next/link";
import { PlusIcon, WrenchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/display";
import { StatusBadge } from "@/components/status";
import type { TicketStatus } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";
import { can } from "@/server/auth/permissions";
import { requirePage } from "@/server/auth/session";
import { formatDate } from "@/server/domain/dates";
import { param } from "@/server/page-helpers";
import { listTickets } from "@/server/services/tickets";

export const metadata: Metadata = { title: "Maintenance" };

const FILTERS: { value: TicketStatus | "ACTIVE" | "ALL"; label: string }[] = [
  { value: "ACTIVE", label: "Active" },
  { value: "OPEN", label: "Open" },
  { value: "IN_PROGRESS", label: "In progress" },
  { value: "RESOLVED", label: "Resolved" },
  { value: "CLOSED", label: "Closed" },
  { value: "ALL", label: "All" },
];

export default async function TicketsPage({ searchParams }: PageProps<"/tickets">) {
  const ctx = await requirePage("ticket.view");
  const params = await searchParams;
  const filter = FILTERS.find((f) => f.value === param(params.status))?.value ?? "ACTIVE";
  const tickets = await listTickets(ctx, { status: filter === "ALL" ? undefined : filter });
  const isMaintenance = ctx.role === "MAINTENANCE";

  return (
    <>
      <PageHeader
        title={isMaintenance ? "My assigned work" : "Maintenance & complaints"}
        description={isMaintenance ? "Tickets assigned to you. Update the status as you work so residents can see progress." : "Every repair request with its owner, priority and full history."}
        actions={
          can(ctx.role, "ticket.manage") ? (
            <Button asChild>
              <Link href="/tickets/new">
                <PlusIcon /> New ticket
              </Link>
            </Button>
          ) : null
        }
      />
      <nav aria-label="Ticket status" className="mb-4 flex flex-wrap gap-1">
        {FILTERS.map((f) => (
          <Link
            key={f.value}
            href={f.value === "ACTIVE" ? "/tickets" : `/tickets?status=${f.value}`}
            aria-current={filter === f.value ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1 text-sm transition-colors",
              filter === f.value ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
            )}
          >
            {f.label}
          </Link>
        ))}
      </nav>
      {tickets.length === 0 ? (
        <EmptyState icon={WrenchIcon} title="No tickets here" description={filter === "ACTIVE" ? "Nothing is waiting. Nice." : "Try another filter."} />
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {tickets.map((ticket) => (
            <li key={ticket.id}>
              <Link href={`/tickets/${ticket.id}`} className="flex flex-col gap-2 p-4 hover:bg-muted/50 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate font-medium">{ticket.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {ticket.number} · {ticket.category} · {ticket.property.name}
                    {ticket.room ? ` · Room ${ticket.room.number}` : ""}
                    {ticket.resident ? ` · by ${ticket.resident.fullName}` : ""} · {formatDate(ticket.createdAt)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">{ticket.assignee ? ticket.assignee.name : "Unassigned"}</span>
                  <StatusBadge kind="priority" value={ticket.priority} />
                  <StatusBadge kind="ticket" value={ticket.status} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
