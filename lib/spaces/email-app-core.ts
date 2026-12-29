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
export function emailAppTabOf(pathname: string | null | undefined): EmailAppTab | null {
  const m = /^\/spaces\/[^/]+\/email\/([a-z]+)/.exec(pathname ?? '')
  // EMAIL-234: Messages (canvas S5) is its own place with a back bar, not one of the tabs, so nothing is lit.
  if (m?.[1] === 'messages') return null
  // Writing an email lives under Emails (the canvas lights Emails over D3).
  if (m?.[1] === 'write') return 'emails'
  const hit = EMAIL_APP_TABS.find((t) => t.key === m?.[1])
  return hit ? hit.key : 'home'
}

/** How many things on Home need the owner: Autopilot emails waiting for an OK, emails the check held, and a send
 *  that failed. */
export function emailNeedsCount(home: { waiting: number; failed: unknown; approvals?: readonly unknown[]; held?: number }): number {
  return (home.waiting > 0 ? 1 : 0) + ((home.held ?? 0) > 0 ? 1 : 0) + (home.failed ? 1 : 0) + (home.approvals?.length ?? 0)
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
export const EMAIL_APP_BUILT: ReadonlySet<EmailAppTab> = new Set<EmailAppTab>(['home', 'emails', 'sequences', 'audiences', 'results', 'settings'])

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

/** One sent email's results (EMAIL-197, D8 / P8). */
export function emailResultHref(slug: string, id: string): string {
  return `/spaces/${slug}/email/results/${encodeURIComponent(id)}`
}

/** The writer for one email, a start, or a blank email. One place, so the editor PR repoints every door here. */
export function emailWriteHref(slug: string, open: { edit?: string; start?: string; to?: string } = {}): string {
  // EMAIL-192: the one editor. A draft opens by id; a new email (blank or from a start) is made by the browser.
  const base = `/spaces/${slug}/email/write`
  if (open.edit) return `${base}/${encodeURIComponent(open.edit)}`
  if (open.start) return `${base}?start=${encodeURIComponent(open.start)}`
  // EMAIL-195: "Email these people" opens a new email with that list already picked (checked on the server).
  if (open.to) return `${base}?to=${encodeURIComponent(open.to)}`
  return base
}

/** One sequence in the app (EMAIL-194 drew it; EMAIL-199 points every link here). */
export function emailSequenceHref(slug: string, id: string): string {
  return `/spaces/${slug}/email/sequences/${encodeURIComponent(id)}`
}

/** EMAIL-202: the writer open on one sequence step ("Open in the editor" on a step, canvas D6). */
export function emailStepWriteHref(slug: string, sequenceId: string, stepId: string): string {
  return `${emailSequenceHref(slug, sequenceId)}/step/${encodeURIComponent(stepId)}`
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

/** The status pill on an Emails row (canvas `st` classes) and its words. */
export function rowStatusPill(status: 'draft' | 'failed' | 'scheduled' | 'sending' | 'sent' | 'on' | 'off'): { cls: string; label: string } {
  switch (status) {
    case 'failed': return { cls: 'st bad', label: 'Did not send' }
    case 'scheduled': return { cls: 'st plan', label: 'Scheduled' }
    case 'sending': return { cls: 'st plan', label: 'Sending' }
    case 'sent': return { cls: 'st sent', label: 'Sent' }
    case 'on': return { cls: 'st on', label: 'On' }
    case 'off': return { cls: 'st', label: 'Off' }
    default: return { cls: 'st', label: 'Draft' }
  }
}

/** The When column: "Edited yesterday" for a draft, the send time, the sent day, "Ongoing" in a sequence. */
export function rowWhen(status: string, at: string | null, timeZone: string | null, nowMs: number): string {
  if (status === 'on' || status === 'off') return 'Ongoing'
  if (!at) return ''
  const t = Date.parse(at)
  if (!Number.isFinite(t)) return ''
  const tz = timeZone ? { timeZone } : {}
  const day = (ms: number) => new Date(ms).toLocaleDateString('en-CA', tz)
  if (status === 'scheduled' || status === 'sending') return comingUpWhen(at, timeZone, nowMs)
  const dated = new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...tz })
  if (status === 'draft' || status === 'failed') {
    if (day(t) === day(nowMs)) return 'Edited today'
    if (day(t) === day(nowMs - 86_400_000)) return 'Edited yesterday'
    return `Edited ${dated}`
  }
  return dated
}

/** The phone row's second line for a sent email: "61 clicked, 14 replied". */
export function rowNumbers(clicked: number | null, replied: number | null): string {
  return [clicked !== null ? `${clicked.toLocaleString('en-US')} clicked` : '', replied ? `${replied.toLocaleString('en-US')} replied` : ''].filter(Boolean).join(', ')
}

type Q = Record<string, string | string[] | undefined>
const one = (v: string | string[] | undefined) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
const UUID = /^[0-9a-f-]{36}$/i

/** EMAIL-199: where an old Space email address lands in the Email app. Every old view has a new home, so no old
 *  screen is reachable once the app is on. Pure. */
export function appAddressForOldEmail(slug: string, page: 'email' | 'marketing' | 'email-style', q: Q = {}): string {
  const base = `/spaces/${slug}/email`
  if (page === 'email-style') return `${base}/settings`
  const open = one(q.edit) ?? one(q.open)
  if (open && UUID.test(open)) return emailWriteHref(slug, { edit: open })
  if (page === 'marketing') return `${base}/emails`
  const to = one(q.to)
  if (to) return emailWriteHref(slug, { to })
  const start = one(q.start)
  if (start) return emailWriteHref(slug, { start })
  if (one(q.new) === '1') return emailWriteHref(slug)
  const view = one(q.view)
  if (view === 'emails' || view === 'all') return `${base}/emails`
  if (view === 'audiences') {
    const aud = one(q.aud)
    return aud ? `${base}/audiences?aud=${encodeURIComponent(aud)}` : `${base}/audiences`
  }
  if (view === 'results') return `${base}/results`
  if (view === 'settings') return `${base}/settings`
  return base
}
