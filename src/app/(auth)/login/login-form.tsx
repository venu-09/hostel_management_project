"use client";

import { useSearchParams } from "next/navigation";
import { ActionForm, SubmitButton, TextField } from "@/components/forms";
import { loginAction } from "@/app/actions/auth";

export function LoginForm() {
  const next = useSearchParams().get("next") ?? "";
  return (
    <ActionForm action={loginAction}>
      <input type="hidden" name="next" value={next} />
      <TextField label="Email" name="email" type="email" autoComplete="email" required autoFocus />
      <TextField label="Password" name="password" type="password" autoComplete="current-password" required />
      <SubmitButton className="w-full" size="lg" pendingText="Signing in…">
        Sign in
      </SubmitButton>
    </ActionForm>
  );
}
