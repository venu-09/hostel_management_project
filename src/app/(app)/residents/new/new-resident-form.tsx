"use client";

import { ActionForm, SubmitButton } from "@/components/forms";
import { createResidentAction } from "@/app/actions/residents";
import { ResidentFields } from "../resident-fields";

export function NewResidentForm({ properties }: { properties: { id: string; name: string }[] }) {
  return (
    <ActionForm action={createResidentAction}>
      <ResidentFields properties={properties} />
      <div className="flex justify-end">
        <SubmitButton pendingText="Saving…">Register resident</SubmitButton>
      </div>
    </ActionForm>
  );
}
