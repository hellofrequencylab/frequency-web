// THE PAY-FIRST FOUNDER PATH, pure half (LIVE-4210). The marker a placeholder Space carries until its owner has named
// it after paying, and the words and handle that placeholder starts with. PURE and client-safe: no IO, no money.

/** The `spaces.preferences` key a pay-first placeholder carries: `{ plan, period, setupDone }`. */
export const FOUNDER_PAY_FIRST_KEY = 'founderPayFirst'

export interface FounderPayFirst {
  plan: 'business' | 'collective'
  period: 'year' | 'month'
  setupDone: boolean
}

/** Read the marker off a Space's preferences, or null when it is not a pay-first Space. */
export function readFounderPayFirst(preferences: unknown): FounderPayFirst | null {
  if (!preferences || typeof preferences !== 'object') return null
  const raw = (preferences as Record<string, unknown>)[FOUNDER_PAY_FIRST_KEY]
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const plan = r.plan === 'collective' ? 'collective' : r.plan === 'business' ? 'business' : null
  if (!plan) return null
  return { plan, period: r.period === 'month' ? 'month' : 'year', setupDone: r.setupDone === true }
}

/** Does this Space still owe its setup step (paid first, not named yet)? */
export function founderSetupPending(preferences: unknown): boolean {
  const m = readFounderPayFirst(preferences)
  return Boolean(m && !m.setupDone)
}

/** The placeholder's name: "<First name>'s Space", or "My Space" with no name to go on. Renamed on the welcome step. */
export function placeholderSpaceName(displayName: string | null): string {
  const first = (displayName ?? '').trim().split(/\s+/)[0] ?? ''
  return first ? `${first.slice(0, 60)}’s Space` : 'My Space'
}

/** The placeholder's handle: the name's slug plus a short random tail, kept inside the handle rules (2 to 40
 *  lowercase letters, numbers and inner hyphens). */
export function placeholderHandle(nameSlug: string, tail: string): string {
  const base = (nameSlug || 'my-space').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '') || 'space'
  const clean = tail.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || '0'
  return `${base}-${clean}`
}
