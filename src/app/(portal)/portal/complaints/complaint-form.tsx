"use client";

import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/form-dialog";
import { ActionForm, SubmitButton, TextAreaField } from "@/components/forms";
import { createTicketAction, updateTicketAction } from "@/app/actions/operations";
import { TicketFields } from "@/app/(app)/tickets/ticket-fields";

export function NewComplaintDialog({ disabled }: { disabled: boolean }) {
  return (
    <FormDialog
      trigger={
        <Button disabled={disabled} title={disabled ? "You need an active stay to raise a complaint" : undefined}>
          <PlusIcon /> Raise a complaint
        </Button>
      }
      title="Raise a complaint"
      description="It is logged against your room. You'll see who is handling it and every update."
      action={createTicketAction}
      submitLabel="Submit"
    >
      <TicketFields />
    </FormDialog>
  );
}

/** A resolved ticket can be confirmed (closed) or reopened by the resident. */
export function ConfirmResolution({ ticketId }: { ticketId: string }) {
  return (
    <ActionForm action={updateTicketAction} className="rounded-lg border bg-muted/40 p-3">
      <input type="hidden" name="ticketId" value={ticketId} />
      <p className="text-sm font-medium">Was this fixed?</p>
      <TextAreaField label="Comment" name="note" rows={2} hint="Required if you reopen it." />
      <div className="flex flex-wrap gap-2">
        <SubmitButton name="status" value="CLOSED" size="sm">
          Yes, close it
        </SubmitButton>
        <SubmitButton name="status" value="OPEN" size="sm" variant="outline">
          No, reopen
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
