"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ActionForm, SubmitButton } from "@/components/forms";
import type { ActionState } from "@/lib/action-state";

type Action = (state: ActionState, formData: FormData) => Promise<ActionState>;

/**
 * A button that opens a dialog containing a server-action form. The dialog
 * closes itself on success; on error it stays open with the user's input.
 */
export function FormDialog({
  trigger,
  title,
  description,
  action,
  submitLabel,
  pendingLabel,
  children,
  destructive,
  wide,
  onSuccess,
  closeOnSuccess = true,
}: {
  trigger: ReactNode;
  title: string;
  description?: ReactNode;
  action: Action;
  submitLabel: string;
  pendingLabel?: string;
  children: ReactNode | ((state: ActionState) => ReactNode);
  destructive?: boolean;
  wide?: boolean;
  onSuccess?: (state: ActionState) => void;
  closeOnSuccess?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className={wide ? "sm:max-w-2xl" : "sm:max-w-lg"}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        {/* Remounted each time the dialog opens, giving a fresh form and idempotency key. */}
        {open ? (
          <ActionForm
            action={action}
            onSuccess={(state) => {
              onSuccess?.(state);
              if (closeOnSuccess) setOpen(false);
            }}
          >
            {(state) => (
              <>
                <div className="max-h-[60svh] space-y-4 overflow-y-auto px-0.5 pb-1">
                  {typeof children === "function" ? children(state) : children}
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                    Cancel
                  </Button>
                  <SubmitButton variant={destructive ? "destructive" : "default"} pendingText={pendingLabel}>
                    {submitLabel}
                  </SubmitButton>
                </DialogFooter>
              </>
            )}
          </ActionForm>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** Small inline form for one-click actions (e.g. approve), with a confirmation prompt. */
export function ConfirmAction({
  action,
  fields,
  label,
  title,
  description,
  variant = "default",
  size = "sm",
  confirmLabel,
}: {
  action: Action;
  fields: Record<string, string>;
  label: ReactNode;
  title: string;
  description: ReactNode;
  variant?: "default" | "outline" | "destructive" | "secondary" | "ghost";
  size?: "sm" | "default";
  confirmLabel: string;
}) {
  return (
    <FormDialog
      trigger={
        <Button variant={variant} size={size}>
          {label}
        </Button>
      }
      title={title}
      description={description}
      action={action}
      submitLabel={confirmLabel}
      destructive={variant === "destructive"}
    >
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
    </FormDialog>
  );
}
