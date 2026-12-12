"use client";

import { ActionForm, SubmitButton } from "@/components/forms";
import { createPropertyAction } from "@/app/actions/properties";
import { PropertyFields } from "../property-form";

export function NewPropertyForm() {
  return (
    <ActionForm action={createPropertyAction}>
      <PropertyFields />
      <div className="flex justify-end">
        <SubmitButton pendingText="Saving…">Save property</SubmitButton>
      </div>
    </ActionForm>
  );
}
