import { envFlag } from '@/lib/env/string'
import { safeNextPath } from '@/lib/auth/safe-next'

// The pure half of the staff two-step rule (SEC-046): no Next, no Supabase, so proxy.ts can read it
// without pulling a server client into the edge bundle. The enforcing half is lib/auth/mfa.ts.

/** BREAK GLASS. Off unless an owner sets `ADMIN_MFA_BYPASS` in Vercel (docs/RUNBOOKS.md, "Two-step
 *  codes for staff"): for the one case where every admin has lost their authenticator. */
export function adminMfaBypassed(): boolean {
  return envFlag('ADMIN_MFA_BYPASS')
}

/** Where a staff session without aal2 is sent: the code step when a verified factor exists, else setup. */
export function stepUpPath(hasVerifiedFactor: boolean, next: string): string {
  const step = hasVerifiedFactor ? 'mfa' : 'mfa-setup'
  const safe = safeNextPath(next) || '/admin'
  return `/sign-in?step=${step}&next=${encodeURIComponent(safe)}`
}

/** proxy.ts: a server-action POST under /admin from a session that has not passed a two-step code is
 *  refused before it runs. It covers the admin actions gated by a bespoke check rather than one of the
 *  staff guards. A legitimate staff session reached the page through the guarded layout, so it is
 *  already aal2 and never meets this. */
export function refuseAdminActionWithoutAal2(input: {
  method: string
  pathname: string
  isServerAction: boolean
  aal: unknown
}): boolean {
  if (adminMfaBypassed()) return false
  if (input.method !== 'POST' || !input.isServerAction) return false
  if (input.pathname !== '/admin' && !input.pathname.startsWith('/admin/')) return false
  return input.aal !== 'aal2'
}

/** A name nobody else's setup can share. Supabase refuses a second factor with the same friendly name
 *  (`mfa_factor_name_conflict`), and the old name was the time to the second, so two setups started in
 *  the same second (a prefetch and the visit, two tabs) collided and the loser was sent to /feed. */
export function mfaFriendlyName(): string {
  return `Frequency ${crypto.randomUUID().slice(0, 8)}`
}

/** SEC-077: Next dispatches a server action by its id, not by the page it was posted from, so a staff
 *  action posted from /feed never meets the /admin rule above. When this is true, proxy.ts looks the
 *  caller up and refuses the action if the account is staff (isStaffAuthUser). Members are never asked:
 *  a member's account is not staff, so their actions pass. */
export function actionNeedsStaffAal2Check(input: { method: string; isServerAction: boolean; aal: unknown }): boolean {
  if (adminMfaBypassed()) return false
  if (input.method !== 'POST' || !input.isServerAction) return false
  return input.aal !== 'aal2'
}
