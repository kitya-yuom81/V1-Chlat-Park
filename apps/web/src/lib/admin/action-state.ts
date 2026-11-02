import type { AdminFailure } from "./errors";

/**
 * The state a server action returns to its form.
 *
 * It is a separate module because a `"use server"` file may only export async
 * functions. The type and the initial value live here so both the action and
 * the client form can import them.
 */
export type ActionState =
  | { status: "idle" }
  | {
      status: "success";
      /** A catalogue key under `admin.actions`. */
      code: string;
      /** Placeholder values for the message. */
      params?: Record<string, string | number>;
    }
  | { status: "error"; failure: AdminFailure };

/** The state a form starts in. */
export const INITIAL_ACTION_STATE: ActionState = { status: "idle" };
