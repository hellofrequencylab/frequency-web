// STAFF CARD OVERRIDE (STAFF-CARD-OVERRIDE). The CyberUnicorn console refuses a member card for someone
// not on Crew and a Space card for someone not on that Space's team. Platform staff may write it anyway:
// startConsoleCard (./actions.ts) marks those two refusals with this prefix, the console strips it and
// offers "Write it anyway", and issueCardFromConsole (./store.ts) logs every override to admin_audit_log.

/** The marker on a refusal staff may override. Shared by the server action and the console. */
export const CARD_OVERRIDE_PREFIX = '[override] '
