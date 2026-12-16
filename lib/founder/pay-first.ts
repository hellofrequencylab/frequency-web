// THE PAY-FIRST FOUNDER PATH, pure half (LIVE-4210). The marker a placeholder Space carries until its owner has named
// it after paying, and the words and handle that placeholder starts with. PURE and client-safe: no IO, no money.

/** The `spaces.preferences` key a pay-first placeholder carries: `{ plan, period, setupDone, guest }`. */
export const FOUNDER_PAY_FIRST_KEY = 'founderPayFirst'

export interface FounderPayFirst {
  plan: 'business' | 'collective'
  period: 'year' | 'month'
  setupDone: boolean
  /** Opened by a visitor who gave only an email (owner card 2026-12-16 "Move the code after payment"): the paid
   *  checkout signs them in once, then this goes false so the session id can never sign anyone in again. */
  guest: boolean
}

/** Read the marker off a Space's preferences, or null when it is not a pay-first Space. */
export function readFounderPayFirst(preferences: unknown): FounderPayFirst | null {
  if (!preferences || typeof preferences !== 'object') return null
  const raw = (preferences as Record<string, unknown>)[FOUNDER_PAY_FIRST_KEY]
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const plan = r.plan === 'collective' ? 'collective' : r.plan === 'business' ? 'business' : null
  if (!plan) return null
  return { plan, period: r.period === 'month' ? 'month' : 'year', setupDone: r.setupDone === true, guest: r.guest === true }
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

/** The look a pay-first Space starts in (it is born in it) and the first tile on the welcome step. */
export const FOUNDER_DEFAULT_THEME = 'new-world' as const

// THREE SUGGESTIONS FOR THEIR KIND OF WORK (owner 2026-12-16, buy path audit: "New World as the default plus 3
// suggestions"). Read from the one line they wrote about what they offer, so nobody faces the full gallery after
// paying. Every id here is a public Mega Theme the pickers offer; the welcome step drops any that is not.
const SUGGESTION_RULES: readonly { words: RegExp; themes: readonly string[] }[] = [
  { words: /\b(hair|salon|barber|nail|lash|brow|massage|spa|facial|esthetic|tattoo|groom)/i, themes: ['services', 'designer', 'bold'] },
  { words: /\b(coach|healing|healer|therap|wellness|breath|somatic|reiki|sound|meditat|yoga|retreat)/i, themes: ['wildheart', 'free-human', 'services'] },
  { words: /\b(temple|ritual|ceremon|tarot|astrolog|witch|moon|spirit|mystic)/i, themes: ['temple-kit', 'cyberwitch', 'wildheart'] },
  { words: /\b(music|dj|party|parties|concert|art|artist|gallery|club|nightlife|festival)/i, themes: ['bold', 'mindless', 'midnight'] },
  { words: /\b(network|community|chapter|nonprofit|non-profit|collective|members|circle)/i, themes: ['network-kit', 'designer', 'wildheart'] },
]
const DEFAULT_SUGGESTIONS: readonly string[] = ['services', 'wildheart', 'bold']

/** Three theme ids to suggest beside the default, from what they offer. Never the default itself. PURE. */
export function founderThemeSuggestions(offer: string | null | undefined): string[] {
  const text = (offer ?? '').trim()
  const rule = text ? SUGGESTION_RULES.find((r) => r.words.test(text)) : undefined
  return (rule?.themes ?? DEFAULT_SUGGESTIONS).filter((id) => id !== FOUNDER_DEFAULT_THEME).slice(0, 3)
}

/** How long after a pay-first checkout opened its paid session may still sign the buyer in (the session itself lives 35 minutes). */
export const FOUNDER_GUEST_SIGN_IN_WINDOW_SECONDS = 3 * 60 * 60

/** A plain email shape check, before anything is asked of Supabase. PURE. */
export function looksLikeEmail(value: string): boolean {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

/** May this paid checkout sign its buyer in? Only a guest placeholder not yet used, its session complete and recent,
 *  and the address Stripe took equal to the account the placeholder belongs to. PURE. */
export function guestSignInAllowed(input: {
  marker: FounderPayFirst | null
  sessionStatus: string | null | undefined
  sessionCreatedUnix: number | null | undefined
  nowUnix: number
  paidEmail: string | null | undefined
  ownerEmail: string | null | undefined
}): boolean {
  if (!input.marker?.guest) return false
  if (input.sessionStatus !== 'complete') return false
  if (typeof input.sessionCreatedUnix !== 'number' || input.nowUnix - input.sessionCreatedUnix > FOUNDER_GUEST_SIGN_IN_WINDOW_SECONDS) return false
  const paid = (input.paidEmail ?? '').trim().toLowerCase()
  const owner = (input.ownerEmail ?? '').trim().toLowerCase()
  return Boolean(paid) && paid === owner
}
