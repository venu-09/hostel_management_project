"use client";

import { createContext, startTransition, use, useActionState, useEffect, useId, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import { AlertCircleIcon, Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { idleState, type ActionState } from "@/lib/action-state";

type Action = (state: ActionState, formData: FormData) => Promise<ActionState>;

/**
 * Form bound to a server action. Shows field errors inline, a form-level
 * error banner and toasts on success. React 19 resets a form after every
 * `action` submission, which would wipe the user's input on a validation
 * error, so submissions are dispatched manually and the form is only reset
 * on success when asked to. Before hydration the plain `action` still works.
 */
export function ActionForm({
  action,
  children,
  className,
  onSuccess,
  successToast = true,
  resetOnSuccess = false,
}: {
  action: Action;
  children: ReactNode | ((state: ActionState) => ReactNode);
  className?: string;
  onSuccess?: (state: ActionState) => void;
  successToast?: boolean;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, isPending] = useActionState(action, idleState);
  const formRef = useRef<HTMLFormElement>(null);
  const handled = useRef<number | undefined>(undefined);
  // One idempotency key per submission attempt; reused on retry, renewed after success.
  const idempotencyKey = useRef<string | null>(null);

  useEffect(() => {
    if (!state.submittedAt || handled.current === state.submittedAt) return;
    handled.current = state.submittedAt;
    if (state.status === "success") {
      idempotencyKey.current = null;
      if (successToast && state.message) toast.success(state.message);
      if (resetOnSuccess) formRef.current?.reset();
      onSuccess?.(state);
    }
  }, [state, onSuccess, successToast, resetOnSuccess]);

  return (
    <form
      ref={formRef}
      action={formAction}
      className={cn("space-y-4", className)}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (isPending) return; // no double submissions
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        const formData = new FormData(event.currentTarget, submitter);
        if (formData.has("idempotencyKey")) {
          idempotencyKey.current ??= crypto.randomUUID();
          formData.set("idempotencyKey", idempotencyKey.current);
        }
        startTransition(() => formAction(formData));
      }}
    >
      <PendingContext value={isPending}>
        <FieldErrorsContext value={state.fieldErrors ?? {}}>
          {state.status === "error" && state.message ? <FormError message={state.message} /> : null}
          {typeof children === "function" ? children(state) : children}
        </FieldErrorsContext>
      </PendingContext>
    </form>
  );
}

const FieldErrorsContext = createContext<Record<string, string>>({});
const PendingContext = createContext(false);

export function useFieldError(name: string): string | undefined {
  return use(FieldErrorsContext)[name];
}

export function FormError({ message }: { message: string }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
      <AlertCircleIcon className="mt-0.5 size-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

export function Field({
  label,
  name,
  hint,
  children,
  className,
  required,
}: {
  label: string;
  name: string;
  hint?: ReactNode;
  children: (props: { id: string; name: string; "aria-invalid"?: boolean; "aria-describedby"?: string }) => ReactNode;
  className?: string;
  required?: boolean;
}) {
  const id = useId();
  const error = useFieldError(name);
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={id}>
        {label}
        {required ? <span className="text-destructive" aria-hidden> *</span> : null}
      </Label>
      {children({ id, name, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy })}
      {error ? (
        <p id={`${id}-error`} className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function TextField({
  label,
  name,
  hint,
  required,
  className,
  ...props
}: { label: string; name: string; hint?: ReactNode; className?: string } & Omit<React.ComponentProps<typeof Input>, "name">) {
  return (
    <Field label={label} name={name} hint={hint} required={required} className={className}>
      {(field) => <Input {...field} required={required} {...props} />}
    </Field>
  );
}

export function MoneyField({ label, name, hint, required, ...props }: { label: string; name: string; hint?: ReactNode } & Omit<React.ComponentProps<typeof Input>, "name">) {
  return (
    <Field label={label} name={name} hint={hint} required={required}>
      {(field) => (
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-sm text-muted-foreground">₹</span>
          <Input {...field} inputMode="decimal" autoComplete="off" className="pl-6 tabular-nums" required={required} {...props} />
        </div>
      )}
    </Field>
  );
}

export function TextAreaField({ label, name, hint, required, ...props }: { label: string; name: string; hint?: ReactNode } & Omit<React.ComponentProps<typeof Textarea>, "name">) {
  return (
    <Field label={label} name={name} hint={hint} required={required}>
      {(field) => <Textarea {...field} required={required} {...props} />}
    </Field>
  );
}

/** Native select: accessible, works without JavaScript and posts with the form. */
export function SelectField({
  label,
  name,
  hint,
  required,
  options,
  placeholder,
  ...props
}: {
  label: string;
  name: string;
  hint?: ReactNode;
  options: readonly { value: string; label: string }[];
  placeholder?: string;
} & Omit<React.ComponentProps<"select">, "name">) {
  return (
    <Field label={label} name={name} hint={hint} required={required}>
      {(field) => (
        <NativeSelect {...field} required={required} {...props}>
          {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </NativeSelect>
      )}
    </Field>
  );
}

export function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30 [&>option]:bg-popover",
        className,
      )}
      {...props}
    />
  );
}

/** Submit button that disables itself while pending — prevents duplicate submissions. */
export function SubmitButton({ children, pendingText, ...props }: React.ComponentProps<typeof Button> & { pendingText?: string }) {
  const status = useFormStatus();
  const pending = use(PendingContext) || status.pending;
  return (
    <Button type="submit" {...props} disabled={pending || props.disabled} aria-busy={pending}>
      {pending ? <Loader2Icon className="animate-spin" /> : null}
      {pending ? (pendingText ?? children) : children}
    </Button>
  );
}

/**
 * Marks a form whose submissions must be idempotent (payments, deposits,
 * credits). ActionForm fills in a random key per submission attempt: a retry
 * after an error or a double click reuses it, so the server records the money
 * only once; after a success the next submission gets a new key.
 */
export function IdempotencyKey() {
  return <input type="hidden" name="idempotencyKey" defaultValue="" />;
}
