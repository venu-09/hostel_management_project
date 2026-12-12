"use client";

import { ActionForm, SubmitButton } from "@/components/forms";
import { updateResidentAction } from "@/app/actions/residents";
import { ResidentFields, type ResidentDefaults } from "../../resident-fields";

export function EditResidentForm({ residentId, defaults }: { residentId: string; defaults: ResidentDefaults }) {
  return (
    <ActionForm action={updateResidentAction}>
      <input type="hidden" name="residentId" value={residentId} />
      <ResidentFields defaults={defaults} />
      <div className="flex justify-end">
        <SubmitButton pendingText="Saving…">Save changes</SubmitButton>
      </div>
    </ActionForm>
  );
}
