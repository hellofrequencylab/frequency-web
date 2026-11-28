// THE /join LINK THAT OPENS IN ANOTHER BROWSER (SCAN-1363). PURE, so the send (app/sign-in/actions.ts
// sendSignupLink) and the sign-in seams (app/auth/callback/route.ts, lib/auth/finish-sign-in.ts) share one
// rule. The send stamps `pending_induction: true` on a NEW account's user metadata when the beta entry asks
// for /join/complete; a seam that finds the flag on a new account lands it on /join/complete, whose finisher
// reads the answers back from the lead row when the fq_pending_induction cookie is not in this browser.
//
// `user_metadata` is writable by its own user, so the flag is only ever read as `=== true` and only ever
// turns into the one fixed path below; it can never name a destination. The finisher clears it.

import { isNewAccount } from './new-account'

/** Where a flagged account is sent. Fixed: never built from the metadata. */
export const PENDING_INDUCTION_LANDING = '/join/complete'

/** Is this (already same-origin, validated) `next` the beta entry's hop to /join/complete? */
export function isPendingInductionNext(next: string): boolean {
  return next === PENDING_INDUCTION_LANDING || next.startsWith(`${PENDING_INDUCTION_LANDING}?`)
}

/** The landing for an account the /join entry made and has not finished, or null. Only a new account counts,
 *  so a flag the finisher failed to clear can never send a returning member back through it. */
export function pendingInductionLanding(
  user: { created_at?: string | null; user_metadata?: Record<string, unknown> | null },
  now = Date.now(),
): string | null {
  return user.user_metadata?.pending_induction === true && isNewAccount(user.created_at, now) ? PENDING_INDUCTION_LANDING : null
}
