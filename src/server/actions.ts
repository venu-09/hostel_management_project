import "server-only";
import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { ZodError, type ZodType } from "zod";
import type { ActionState } from "@/lib/action-state";
import { flattenErrors, formToObject } from "@/lib/validation";
import type { Ctx } from "@/server/auth/context";
import { getSession } from "@/server/auth/session";
import { DomainError } from "@/server/errors";

export class SessionExpiredError extends DomainError {
  constructor() {
    super("UNAUTHENTICATED", "Your session has ended. Please sign in again.");
  }
}

export async function actionCtx(): Promise<Ctx> {
  const ctx = await getSession();
  if (!ctx) throw new SessionExpiredError();
  return ctx;
}

/**
 * Wraps a server action body: authenticates, validates input with zod,
 * converts expected failures into user-facing messages, and refreshes the
 * current route on success. Unexpected errors are logged, never leaked.
 */
export async function runAction<TSchema extends ZodType, TData = unknown>(
  formData: FormData,
  schema: TSchema,
  handler: (input: TSchema["_output"], ctx: Ctx) => Promise<{ message?: string; data?: TData } | void>,
  { refreshRoute = true } = {},
): Promise<ActionState<TData>> {
  const submittedAt = Date.now();
  try {
    const ctx = await actionCtx();
    const parsed = schema.safeParse(formToObject(formData));
    if (!parsed.success) {
      return {
        status: "error",
        message: "Please correct the highlighted fields.",
        fieldErrors: flattenErrors(parsed.error),
        submittedAt,
      };
    }
    const result = (await handler(parsed.data, ctx)) ?? {};
    if (refreshRoute) refresh();
    return { status: "success", message: result.message, data: result.data, submittedAt };
  } catch (error) {
    unstable_rethrow(error); // let redirect()/notFound() through
    return toErrorState(error, submittedAt);
  }
}

export function toErrorState(error: unknown, submittedAt = Date.now()): ActionState<never> {
  if (error instanceof DomainError) return { status: "error", message: error.message, submittedAt };
  if (error instanceof ZodError) {
    return { status: "error", message: "Please correct the highlighted fields.", fieldErrors: flattenErrors(error), submittedAt };
  }
  console.error("[action] unexpected error", error);
  return { status: "error", message: "Something went wrong on our side. Nothing was saved — please try again.", submittedAt };
}
