"use client";

import { ActionForm, SelectField, SubmitButton, TextAreaField } from "@/components/forms";
import { updateTicketAction } from "@/app/actions/operations";

const LABELS: Record<string, string> = { OPEN: "Open (reopen)", IN_PROGRESS: "In progress", RESOLVED: "Resolved", CLOSED: "Closed" };

export function TicketUpdateForm({
  ticketId,
  currentStatus,
  statuses,
  staff,
  assigneeId,
}: {
  ticketId: string;
  currentStatus: string;
  statuses: string[];
  staff: { id: string; name: string; role: string }[] | null;
  assigneeId: string | null;
}) {
  return (
    <ActionForm action={updateTicketAction} resetOnSuccess>
      <input type="hidden" name="ticketId" value={ticketId} />
      {statuses.length > 0 ? (
        <SelectField
          label="Status"
          name="status"
          defaultValue={currentStatus}
          options={[{ value: currentStatus, label: "No change" }, ...statuses.map((s) => ({ value: s, label: LABELS[s] }))]}
        />
      ) : null}
      {staff ? (
        <SelectField
          label="Assigned to"
          name="assigneeId"
          defaultValue={assigneeId ?? ""}
          placeholder="Unassigned"
          options={staff.map((s) => ({ value: s.id, label: `${s.name} (${s.role.toLowerCase()})` }))}
        />
      ) : null}
      <TextAreaField label="Note" name="note" rows={3} placeholder="What was done, or what is needed next" hint="Visible to the resident who raised it." />
      <SubmitButton pendingText="Saving…">Update ticket</SubmitButton>
    </ActionForm>
  );
}
