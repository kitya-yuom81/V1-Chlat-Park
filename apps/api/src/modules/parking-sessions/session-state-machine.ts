import type { SessionStatus } from "@chlat/contracts";

import { ApiException } from "../../common/errors/api-exception.js";

/**
 * The parking-session state machine (SESSION-008,
 * `specs/features/parking-session/design.md` §3).
 *
 * ```
 * PENDING_CLAIM → ACTIVE | CANCELLED | MANUAL_REVIEW
 * ACTIVE        → EXIT_PENDING | MANUAL_REVIEW
 * EXIT_PENDING  → COMPLETED | ACTIVE | MANUAL_REVIEW
 * MANUAL_REVIEW → ACTIVE | EXIT_PENDING | COMPLETED
 * COMPLETED     → (terminal)
 * CANCELLED     → (terminal)
 * ```
 *
 * This table is the **only** place the rules live. Every service that changes
 * a session's status asks `assertTransition` first, so a new endpoint cannot
 * invent a shortcut (for example reopening a `COMPLETED` session, SESSION-012).
 */
export const SESSION_TRANSITIONS: Readonly<Record<SessionStatus, readonly SessionStatus[]>> = {
  PENDING_CLAIM: ["ACTIVE", "CANCELLED", "MANUAL_REVIEW"],
  ACTIVE: ["EXIT_PENDING", "MANUAL_REVIEW"],
  EXIT_PENDING: ["COMPLETED", "ACTIVE", "MANUAL_REVIEW"],
  MANUAL_REVIEW: ["ACTIVE", "EXIT_PENDING", "COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
};

/**
 * The statuses in which a session still occupies its plate at its site.
 *
 * While a session is in one of these, the same plate cannot open a second
 * session at the same site (PARK-008, `parking-sites/design.md` §4.1).
 */
export const OPEN_SESSION_STATUSES: readonly SessionStatus[] = [
  "PENDING_CLAIM",
  "ACTIVE",
  "EXIT_PENDING",
];

/** May a session move from `from` to `to`? */
export function canTransition(from: SessionStatus, to: SessionStatus): boolean {
  return SESSION_TRANSITIONS[from].includes(to);
}

/**
 * Refuse a transition the state machine does not allow.
 *
 * @throws {ApiException} 409 `PARK_INVALID_TRANSITION`, naming both states.
 */
export function assertTransition(from: SessionStatus, to: SessionStatus): void {
  if (!canTransition(from, to)) {
    throw new ApiException("PARK_INVALID_TRANSITION", `A ${from} session cannot become ${to}.`, {
      from,
      to,
    });
  }
}
