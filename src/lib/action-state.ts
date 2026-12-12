/** Result every form-backed server action returns (shared by client and server). */
export interface ActionState<TData = unknown> {
  status: "idle" | "success" | "error";
  message?: string;
  fieldErrors?: Record<string, string>;
  data?: TData;
  /** Changes on every submission so clients can react to repeated results. */
  submittedAt?: number;
}

export const idleState: ActionState = { status: "idle" };
