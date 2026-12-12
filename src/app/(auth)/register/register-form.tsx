"use client";

import { ActionForm, SubmitButton, TextField } from "@/components/forms";
import { registerAction } from "@/app/actions/auth";

export function RegisterForm() {
  return (
    <ActionForm action={registerAction}>
      <TextField label="Organization name" name="organizationName" placeholder="e.g. Green Leaf Residences" required autoFocus />
      <TextField label="Your name" name="name" autoComplete="name" required />
      <TextField label="Work email" name="email" type="email" autoComplete="email" required />
      <TextField
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        hint="At least 8 characters with letters and numbers."
        required
      />
      <SubmitButton className="w-full" size="lg" pendingText="Creating…">
        Create organization
      </SubmitButton>
    </ActionForm>
  );
}
