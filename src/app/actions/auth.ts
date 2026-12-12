"use server";

import { redirect, unstable_rethrow } from "next/navigation";
import type { ActionState } from "@/lib/action-state";
import { acceptInviteSchema, flattenErrors, formToObject, loginSchema, registerSchema } from "@/lib/validation";
import { homePathFor } from "@/server/auth/permissions";
import { endSession, startSession } from "@/server/auth/session";
import { toErrorState } from "@/server/actions";
import { acceptInvite, authenticate, registerOrganization } from "@/server/services/accounts";
import { DEMO_ACCOUNTS, type DemoRole } from "@/server/demo";
import { DEMO_PASSWORD } from "@/server/demo-credentials";

/** Only same-site relative paths are accepted as post-login destinations. */
function safeNext(value: FormDataEntryValue | null): string | null {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : null;
}

export async function loginAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = loginSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { status: "error", fieldErrors: flattenErrors(parsed.error), submittedAt: Date.now() };
  let destination: string;
  try {
    const user = await authenticate(parsed.data.email, parsed.data.password);
    await startSession(user);
    destination = safeNext(formData.get("next")) ?? homePathFor(user.role);
  } catch (error) {
    return toErrorState(error);
  }
  redirect(destination);
}

export async function registerAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = registerSchema.safeParse(formToObject(formData));
  if (!parsed.success) {
    return { status: "error", message: "Please correct the highlighted fields.", fieldErrors: flattenErrors(parsed.error), submittedAt: Date.now() };
  }
  try {
    const user = await registerOrganization(parsed.data);
    await startSession(user);
  } catch (error) {
    return toErrorState(error);
  }
  redirect("/dashboard?welcome=1");
}

export async function acceptInviteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = acceptInviteSchema.safeParse(formToObject(formData));
  if (!parsed.success) {
    return { status: "error", message: "Please correct the highlighted fields.", fieldErrors: flattenErrors(parsed.error), submittedAt: Date.now() };
  }
  let role;
  try {
    const user = await acceptInvite(parsed.data.token, parsed.data.password);
    await startSession(user);
    role = user.role;
  } catch (error) {
    return toErrorState(error);
  }
  redirect(homePathFor(role));
}

export async function demoLoginAction(formData: FormData): Promise<void> {
  const role = formData.get("role") as DemoRole;
  const account = DEMO_ACCOUNTS.find((a) => a.role === role);
  if (!account) redirect("/login");
  try {
    const user = await authenticate(account.email, DEMO_PASSWORD);
    await startSession(user);
    redirect(homePathFor(user.role));
  } catch (error) {
    unstable_rethrow(error);
    redirect("/login?demo=unavailable");
  }
}

export async function logoutAction(): Promise<void> {
  await endSession();
  redirect("/login");
}
