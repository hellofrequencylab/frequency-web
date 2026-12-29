// ONE EMAIL'S RESULTS, PURE HALF (EMAIL-197, canvas D8 "Results of one email" / P8). Folds the two delivery ledgers
// one email can be on (the Space's own sends + events, and the platform's email_events for the house Space) into
// the numbers the screen shows: who it reached, who clicked what, who bounced. Opens are never shown (Apple Mail
// opens every email). No I/O, so the rules are tested on their own.

export interface OneEmailSend {
  email: string
  status: string
}

export interface OneEmailEvent {
  email: string
  /** click · open · delivered · bounced · complained · sent · failed (platform names are folded to these). */
  kind: string
  url: string | null
}

export interface OneEmailPerson {
  email: string
  /** The first link they clicked, in words, when they clicked. */
  link: string | null
}

export interface OneEmailFold {
  reached: number
  delivered: number | null
  bounced: number
  clicked: number
  links: { label: string; count: number }[]
  clickers: OneEmailPerson[]
  quiet: OneEmailPerson[]
  bouncers: OneEmailPerson[]
  /** EMAIL-221: every link each clicker clicked, in words, so the list can show one link's people (D8c). */
  clickedLinks: Map<string, string[]>
}

const PLATFORM_KIND: Record<string, string> = { clicked: 'click', opened: 'open', delivery_delayed: 'delayed' }
const low = (s: string) => s.trim().toLowerCase()
/** People shown in each list. The counts above them are whole. */
export const PEOPLE_SHOWN = 50

/** A link in words: no scheme, no www, no tracking tags, no trailing slash. Pure. */
export function linkLabel(url: string): string {
  try {
    const u = new URL(url)
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fq_|ref$|mc_)/i.test(k)) u.searchParams.delete(k)
    const q = u.searchParams.toString()
    const path = u.pathname.replace(/\/+$/, '')
    return `${u.hostname.replace(/^www\./, '')}${path}${q ? `?${q}` : ''}`
  } catch {
    return url.trim()
  }
}

/** Fold one email's ledgers. Each person counts once per number. Pure. */
export function foldOneEmail(sends: readonly OneEmailSend[], events: readonly OneEmailEvent[], shown: number = PEOPLE_SHOWN): OneEmailFold {
  const reached = new Set<string>()
  const bounced = new Set<string>()
  const delivered = new Set<string>()
  let deliveryReports = false
  for (const s of sends) {
    const e = low(s.email)
    if (!e || s.status === 'suppressed' || s.status === 'failed') continue
    reached.add(e)
    if (s.status === 'delivered') { delivered.add(e); deliveryReports = true }
    if (s.status === 'bounced' || s.status === 'complained') bounced.add(e)
  }
  const firstLink = new Map<string, string | null>()
  const linkPeople = new Map<string, Set<string>>()
  for (const ev of events) {
    const e = low(ev.email)
    if (!e) continue
    const kind = PLATFORM_KIND[ev.kind] ?? ev.kind
    if (kind === 'sent' || kind === 'delivered' || kind === 'click' || kind === 'open') reached.add(e)
    if (kind === 'delivered') { delivered.add(e); deliveryReports = true }
    if (kind === 'bounced') { bounced.add(e); reached.add(e) }
    if (kind === 'click') {
      const label = ev.url ? linkLabel(ev.url) : null
      if (!firstLink.has(e) || (firstLink.get(e) === null && label)) firstLink.set(e, label)
      if (label) {
        const set = linkPeople.get(label) ?? new Set<string>()
        set.add(e)
        linkPeople.set(label, set)
      }
    }
  }
  const links = [...linkPeople.entries()].map(([label, set]) => ({ label, count: set.size })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
  const clickedBy = new Map<string, string[]>()
  for (const [label, set] of linkPeople) for (const e of set) clickedBy.set(e, [...(clickedBy.get(e) ?? []), label])
  const clickers = [...firstLink.entries()].map(([email, link]) => ({ email, link }))
  const quiet = [...reached].filter((e) => !firstLink.has(e) && !bounced.has(e)).map((email) => ({ email, link: null }))
  const bouncers = [...bounced].map((email) => ({ email, link: null }))
  return {
    reached: reached.size,
    delivered: deliveryReports ? delivered.size : null,
    bounced: bounced.size,
    clicked: firstLink.size,
    links,
    clickers: clickers.slice(0, shown),
    quiet: quiet.slice(0, shown),
    bouncers: bouncers.slice(0, shown),
    clickedLinks: clickedBy,
  }
}

/** EMAIL-221 (D8c / D8d): everyone a follow-up reaches, whole (not the 50 a list shows). `quiet` = reached, did not
 *  click, did not bounce; `clicked` = clicked, or clicked `link` when it is named. Lowercased. Pure. */
export function followUpEmails(sends: readonly OneEmailSend[], events: readonly OneEmailEvent[], who: 'quiet' | 'clicked', link: string | null): Set<string> {
  const fold = foldOneEmail(sends, events, Infinity)
  if (who === 'quiet') return new Set(fold.quiet.map((p) => p.email))
  return new Set(fold.clickers.filter((p) => !link || (fold.clickedLinks.get(p.email) ?? []).includes(link)).map((p) => p.email))
}

/** EMAIL-235 (canvas S6 / S6b): the people who "almost booked": they clicked, and are not credited with a yes, a
 *  booking, a join or a purchase from it. Lowercased. Pure. */
export function almostEmails(clicked: ReadonlySet<string>, acted: ReadonlySet<string>): Set<string> {
  const out = new Set<string>()
  for (const e of clicked) if (!acted.has(e.trim().toLowerCase())) out.add(e.trim().toLowerCase())
  return out
}

/** EMAIL-235 (canvas S6a): an email under a day old is "too early to say". Pure. */
export const TOO_EARLY_MS = 24 * 3_600_000
export function tooEarly(sentAt: string | null, sending: boolean, now: number): boolean {
  if (sending) return true
  const at = sentAt ? Date.parse(sentAt) : NaN
  return Number.isFinite(at) && now - at < TOO_EARLY_MS
}

/** EMAIL-235 (S6a): "It went out 20 minutes ago." Pure. */
export function wentOutLine(sentAt: string | null, sending: boolean, now: number): string {
  if (sending) return 'It is going out now.'
  const at = sentAt ? Date.parse(sentAt) : NaN
  if (!Number.isFinite(at)) return 'It went out today.'
  const mins = Math.max(1, Math.round((now - at) / 60_000))
  if (mins < 60) return `It went out ${mins} ${mins === 1 ? 'minute' : 'minutes'} ago.`
  const hours = Math.round(mins / 60)
  return `It went out ${hours} ${hours === 1 ? 'hour' : 'hours'} ago.`
}

/** EMAIL-235 (canvas S6b "The nudge, already written"): the short notes the nudge sheet offers, written from the
 *  email's subject. The first is the note; Shorter and Warmer swap it; Try again moves to the next one. The first
 *  name is the merge tag every send fills in (the fallback reads "there"). Pure. */
export const NUDGE_FIRST_NAME = '{{contact.first_name}}'
export function nudgeNotes(subject: string): { note: string[]; shorter: string; warmer: string } {
  const about = subject.trim().replace(/[.!?]+$/, '') || 'my last email'
  const hi = `Hi ${NUDGE_FIRST_NAME},`
  return {
    note: [
      `${hi} you had a look at "${about}". There is still room, and you are welcome to come as you are. Want a spot?`,
      `${hi} I saw you opened the link in "${about}". If anything is in the way, just reply and I will help.`,
      `${hi} a quick nudge on "${about}". It would be good to see you. Shall I save you a place?`,
    ],
    shorter: `${hi} still thinking about "${about}"? There is room for you.`,
    warmer: `${hi} I noticed you had a look at "${about}", and I would love to see you there. No pressure at all, just reply if a spot would help.`,
  }
}

/** EMAIL-222 (D8 / P8c "Where people clicked"): the email as it went out, with a count beside each link people
 *  clicked (the same words linkLabel gives the list). Scripts and event handlers are dropped, links go nowhere (the
 *  map is a picture), and a link nobody clicked gets no badge. The colors are written in the email's own inline style,
 *  like every email the shell compiles. Pure. */
export function markClicks(html: string, counts: ReadonlyMap<string, number>): string {
  // Repeat until nothing changes, so a removal cannot stitch a new <script or on= together. The map also renders in
  // an iframe with an empty sandbox, so nothing in it can run either way.
  let safe = html
  for (let prev = ''; prev !== safe; ) {
    prev = safe
    safe = safe
      .replace(/<script\b[\s\S]*?<\/script\b[^>]*>/gi, '')
      .replace(/<\/?script\b[^>]*>?/gi, '')
      .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  }
  return safe.replace(/<a\b([^>]*?)\bhref\s*=\s*("([^"]*)"|'([^']*)')([^>]*)>([\s\S]*?)<\/a>/gi, (_m, pre: string, _q: string, dq: string | undefined, sq: string | undefined, post: string, inner: string) => {
    const url = (dq ?? sq ?? '').replace(/&amp;/g, '&')
    const n = /^https?:/i.test(url) ? counts.get(linkLabel(url)) ?? 0 : 0
    const link = `<a${pre}${post} aria-disabled="true" tabindex="-1">${inner}</a>`
    if (!n) return link
    // token-ok: email HTML carries its own inline colors (no stylesheet reaches a sandboxed email), like the shell's
    const badge = `<span style="display:inline-block;vertical-align:middle;margin-left:8px;min-width:30px;height:28px;padding:0 11px;border-radius:999px;background:rgb(30,27,24);color:rgb(255,255,255);font:600 14px/28px Arial,sans-serif;text-align:center;box-shadow:0 0 0 3px rgb(255,255,255)" aria-label="${n} ${n === 1 ? 'person' : 'people'} clicked">${n}</span>`
    return `${link}${badge}`
  })
}

/** "Sent Dec 18 to 248 people". Pure. */
export function sentLine(sentAt: string | null, recipients: number, timeZone: string): string {
  const who = `${recipients.toLocaleString('en-US')} ${recipients === 1 ? 'person' : 'people'}`
  if (!sentAt || Number.isNaN(Date.parse(sentAt))) return `Sent to ${who}`
  const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone }).format(new Date(sentAt))
  return `Sent ${day} to ${who}`
}
