/**
 * The tablet's note that a SmartPass scanned at the entry was not approved
 * yet: the guard went to the motorcycle's check, and after "Approve" the same
 * QR checks the motorcycle in. Kept in `sessionStorage` (this tab only) — the
 * QR is the member's credential and is never sent anywhere else.
 */
export const ENTER_AFTER_APPROVE = "chlat.enterAfterApprove";
