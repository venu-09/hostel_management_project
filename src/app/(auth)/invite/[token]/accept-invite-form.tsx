"use client";

import { ActionForm, SubmitButton, TextField } from "@/components/forms";
import { acceptInviteAction } from "@/app/actions/auth";

export function AcceptInviteForm({ token }: { token: string }) {
  return (
    <ActionForm action={acceptInviteAction}>
      <input type="hidden" name="token" value={token} />
      <TextField
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        hint="At least 8 characters with letters and numbers."
        required
        autoFocus
      />
      <TextField label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" required />
      <SubmitButton className="w-full" size="lg" pendingText="Saving…">
        Set password and continue
      </SubmitButton>
    </ActionForm>
  );
}
