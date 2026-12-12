"use client";

import { useFormStatus } from "react-dom";
import { ChevronRightIcon, Loader2Icon } from "lucide-react";
import { demoLoginAction } from "@/app/actions/auth";
import { DEMO_ACCOUNTS } from "@/server/demo";

function RoleButton({ label, blurb, role }: { label: string; blurb: string; role: string }) {
  const { pending, data } = useFormStatus();
  const mine = pending && data?.get("role") === role;
  return (
    <button
      type="submit"
      name="role"
      value={role}
      disabled={pending}
      className="flex w-full items-center justify-between gap-3 rounded-lg border bg-background px-3 py-2.5 text-left transition-colors hover:border-primary/40 hover:bg-accent disabled:opacity-60"
    >
      <span>
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{blurb}</span>
      </span>
      {mine ? <Loader2Icon className="size-4 animate-spin" /> : <ChevronRightIcon className="size-4 text-muted-foreground" />}
    </button>
  );
}

export function DemoLogin() {
  return (
    <form action={demoLoginAction} className="grid gap-2">
      {DEMO_ACCOUNTS.map((account) => (
        <RoleButton key={account.role} role={account.role} label={account.label} blurb={account.blurb} />
      ))}
    </form>
  );
}
