// WHEN A SIGN-IN IS A NEW ACCOUNT'S FIRST, and whether the /join induction will set it up itself
// (SCAN-1361). Pure, so the sign-in seams and their tests share one rule; the work itself lives in
// lib/auth/first-account.ts.

/** How long after the account was made a sign-in still counts as its first. The magic link lives an
 *  hour; a day covers a link opened the next morning without touching a returning member's record. */
export const NEW_ACCOUNT_WINDOW_MS = 24 * 60 * 60 * 1000

/** True when `createdAt` (auth.users.created_at) is within the new-account window of `now`. */
export function isNewAccount(createdAt: string | null | undefined, now = Date.now()): boolean {
  if (!createdAt) return false
  const t = Date.parse(createdAt)
  return Number.isFinite(t) && now - t >= 0 && now - t < NEW_ACCOUNT_WINDOW_MS
}

/** True when the destination is the /join induction, which runs this work itself. */
export function headedIntoInduction(destination: string): boolean {
  return destination === '/join' || destination.startsWith('/join/') || destination.startsWith('/join?')
}
