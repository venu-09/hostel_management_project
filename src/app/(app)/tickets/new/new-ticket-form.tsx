"use client";

import { ActionForm, SubmitButton } from "@/components/forms";
import { createTicketAction } from "@/app/actions/operations";
import { TicketFields } from "../ticket-fields";

export function NewTicketForm(props: {
  properties: { id: string; name: string }[];
  rooms: { id: string; number: string; propertyId: string }[];
}) {
  return (
    <ActionForm action={createTicketAction}>
      <TicketFields {...props} />
      <div className="flex justify-end">
        <SubmitButton pendingText="Creating…">Create ticket</SubmitButton>
      </div>
    </ActionForm>
  );
}
