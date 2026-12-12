export type TicketStatusValue = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";

export const TICKET_STATUS_LABELS: Record<TicketStatusValue, string> = {
  OPEN: "Open",
  IN_PROGRESS: "In progress",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
};

/** Allowed status moves. Resolved tickets can be reopened; closed is final. */
const TRANSITIONS: Record<TicketStatusValue, TicketStatusValue[]> = {
  OPEN: ["IN_PROGRESS", "RESOLVED", "CLOSED"],
  IN_PROGRESS: ["OPEN", "RESOLVED"],
  RESOLVED: ["OPEN", "CLOSED"],
  CLOSED: [],
};

export function canTransition(from: TicketStatusValue, to: TicketStatusValue): boolean {
  return TRANSITIONS[from].includes(to);
}

export function nextStatuses(from: TicketStatusValue): TicketStatusValue[] {
  return TRANSITIONS[from];
}
