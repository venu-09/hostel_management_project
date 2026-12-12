import type { Metadata } from "next";
import Link from "next/link";
import { DescriptionList, PageHeader, Section } from "@/components/display";
import { StatusBadge } from "@/components/status";
import { TicketTimeline } from "@/components/ticket-timeline";
import { can } from "@/server/auth/permissions";
import { requirePage } from "@/server/auth/session";
import { formatDateTime } from "@/server/domain/dates";
import { nextStatuses } from "@/server/domain/tickets";
import { loadOr404 } from "@/server/page-helpers";
import { assignableStaff, getTicket } from "@/server/services/tickets";
import { TicketUpdateForm } from "./ticket-update-form";

export const metadata: Metadata = { title: "Ticket" };

export default async function TicketPage({ params }: PageProps<"/tickets/[id]">) {
  const ctx = await requirePage("ticket.view");
  const { id } = await params;
  const ticket = await loadOr404(getTicket(ctx, id));
  const isManager = can(ctx.role, "ticket.manage");
  const staff = isManager ? await assignableStaff(ctx, ticket.property.id) : null;
  const statuses = nextStatuses(ticket.status).filter((s) => isManager || s !== "CLOSED");

  return (
    <>
      <PageHeader
        back={{ href: "/tickets", label: "Maintenance" }}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {ticket.title} <StatusBadge kind="ticket" value={ticket.status} /> <StatusBadge kind="priority" value={ticket.priority} />
          </span>
        }
        description={`${ticket.number} · opened ${formatDateTime(ticket.createdAt)}`}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Section title="Details">
            <p className="whitespace-pre-wrap text-sm">{ticket.description}</p>
          </Section>
          <Section title="History">
            <TicketTimeline events={ticket.events} />
          </Section>
        </div>
        <div className="min-w-0 space-y-6">
          <Section title="Summary">
            <DescriptionList
              className="sm:grid-cols-1"
              items={[
                { label: "Property", value: ticket.property.name },
                { label: "Location", value: ticket.room ? `Room ${ticket.room.number}` : "Common area" },
                { label: "Category", value: ticket.category },
                { label: "Assigned to", value: ticket.assignee?.name ?? "Unassigned" },
                {
                  label: "Raised by",
                  value: ticket.resident ? (
                    isManager || ctx.role === "OWNER" ? (
                      <Link href={`/residents/${ticket.resident.id}`} className="hover:text-primary">
                        {ticket.resident.fullName}
                      </Link>
                    ) : (
                      ticket.resident.fullName
                    )
                  ) : (
                    "Staff"
                  ),
                },
                ...(ticket.resolvedAt ? [{ label: "Resolved", value: formatDateTime(ticket.resolvedAt) }] : []),
              ]}
            />
          </Section>
          {ticket.status !== "CLOSED" ? (
            <Section title="Update">
              <TicketUpdateForm
                ticketId={ticket.id}
                currentStatus={ticket.status}
                statuses={statuses}
                staff={staff}
                assigneeId={ticket.assignee?.id ?? null}
              />
            </Section>
          ) : null}
        </div>
      </div>
    </>
  );
}
