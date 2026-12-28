// THE EMAIL APP, PURE HALF (EMAIL-190). The app's places, their addresses and the Home count, with no I/O, so
// the frame (server) and the phone tabs (client) agree on one list and the rules are tested on their own.

export type EmailAppTab = 'home' | 'emails' | 'sequences' | 'audiences' | 'results' | 'settings'

/** The Email nav in the design's order. `phone` marks the five bottom tabs; Settings sits behind the gear. */
export const EMAIL_APP_TABS: readonly { key: EmailAppTab; label: string; phone: boolean }[] = [
  { key: 'home', label: 'Home', phone: true },
  { key: 'emails', label: 'Emails', phone: true },
  { key: 'sequences', label: 'Sequences', phone: true },
  { key: 'audiences', label: 'Audiences', phone: true },
  { key: 'results', label: 'Results', phone: true },
  { key: 'settings', label: 'Settings', phone: false },
]

/** The address of one place in the app. Home is the app's root. */
export function emailAppHref(slug: string, tab: EmailAppTab = 'home'): string {
  const base = `/spaces/${slug}/email`
  return tab === 'home' ? base : `${base}/${tab}`
}

/** Which place a path is in (the nav lights it). Anything unknown under the app reads as Home. */
export function emailAppTabOf(pathname: string | null | undefined): EmailAppTab {
  const m = /^\/spaces\/[^/]+\/email\/([a-z]+)/.exec(pathname ?? '')
  const hit = EMAIL_APP_TABS.find((t) => t.key === m?.[1])
  return hit ? hit.key : 'home'
}

/** How many things on Home need the owner: Autopilot emails waiting for an OK, and a send that failed. */
export function emailNeedsCount(home: { waiting: number; failed: unknown }): number {
  return (home.waiting > 0 ? 1 : 0) + (home.failed ? 1 : 0)
}

/** "1 needs you", "3 need you", "Nothing needs you" (the switcher and the badge's label). */
export function needsLine(n: number): string {
  if (n <= 0) return 'Nothing needs you'
  return `${n} ${n === 1 ? 'needs' : 'need'} you`
}

/** The face letter for a Space with no logo. */
export function spaceInitial(name: string): string {
  return name.trim().charAt(0).toUpperCase() || 'S'
}

/** The places this app already draws. A place not built yet opens its old page, so the nav never dead-ends
 *  while the rest of the screens land one PR at a time (each PR adds its key here). */
export const EMAIL_APP_BUILT: ReadonlySet<EmailAppTab> = new Set<EmailAppTab>(['home'])

const OLD: Record<EmailAppTab, (slug: string) => string> = {
  home: (s) => `/spaces/${s}/settings/email`,
  emails: (s) => `/spaces/${s}/settings/email?view=emails`,
  sequences: (s) => `/spaces/${s}/settings/automation`,
  audiences: (s) => `/spaces/${s}/settings/email?view=audiences`,
  results: (s) => `/spaces/${s}/settings/email?view=results`,
  settings: (s) => `/spaces/${s}/settings/email?view=settings`,
}

/** Where a nav row goes today: the app's own page once built, else the old page. */
export function emailTabHref(slug: string, tab: EmailAppTab): string {
  return EMAIL_APP_BUILT.has(tab) ? emailAppHref(slug, tab) : OLD[tab](slug)
}

/** The writer for one email, a start, or a blank email. One place, so the editor PR repoints every door here. */
export function emailWriteHref(slug: string, open: { edit?: string; start?: string } = {}): string {
  const base = `/spaces/${slug}/settings/email`
  if (open.edit) return `${base}?edit=${encodeURIComponent(open.edit)}`
  if (open.start) return `${base}?start=${encodeURIComponent(open.start)}`
  return `${base}?new=1`
}

/** One sequence (its builder), until the Sequences screens land in the app. */
export function emailSequenceHref(slug: string, id: string): string {
  return `/spaces/${slug}/settings/automation?sequence=${encodeURIComponent(id)}`
}

/** "Mon 8:00 AM" this week, "Jan 10, 8:00 AM" further out; `short` drops the minutes on the hour (phone). */
export function comingUpWhen(iso: string, timeZone: string | null, nowMs: number, short = false): string {
  const at = Date.parse(iso)
  if (!Number.isFinite(at)) return ''
  const tz = timeZone ? { timeZone } : {}
  try {
    const d = new Date(at)
    const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', ...tz })
    const t = short ? time.replace(':00', '') : time
    const day = at - nowMs < 6 * 86_400_000
      ? d.toLocaleDateString('en-US', { weekday: 'short', ...tz })
      : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...tz })
    return `${day} ${t}`
  } catch {
    return ''
  }
}

export const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`
