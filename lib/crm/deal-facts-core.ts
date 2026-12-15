// THE DEALS LIST'S FACTS (LIVE-3195, owner 2026-12-08: "Sort these deals... they need to have the info
// about where they came from, emails, what they are doing... and relevant dates"). The pure half: what one
// Deal row says (source, email, what they do, stage, added, last emailed, next date) and the order the
// rows sort in. No React, no Supabase; the reads live in lib/crm/pipeline.ts (loadDealFacts).

/** One Deal row's facts, plain data safe to hand to a client. Dates are ISO strings. */
export type DealFacts = {
  dealId: string
  /** Where the Deal came from, in words ("FlowWeb: Coaches and guides who host", "Found event"). */
  source: string
  email: string | null
  /** One short line on what they do, from the Deal's notes. */
  about: string | null
  stage: string
  /** Sort rank of the stage: lower sorts first. */
  stageRank: number
  /** A priority Deal (owner 2026-12-08): they replied, someone added them by hand, or a call is booked. */
  priority: boolean
  replied: boolean
  lastReplyAt: string | null
  /** Sort group: 0 priority, 1 scraped with no reply, 2 On hold. */
  tier: number
  addedAt: string
  /** The last email that actually went out (email_events, or a logged email on the deal). */
  lastEmailedAt: string | null
  /** The next scheduled outreach send (an active drip enrollment). */
  nextSendAt: string | null
  /** The next booking or event with them. */
  nextMeetingAt: string | null
  /** The soonest of the next send, the next meeting and the project's own due day. */
  nextAt: string | null
  /** What the next date is ("Next email", "Booking", "Due"). */
  nextLabel: string | null
}

const SOURCE_LABEL: Record<string, string> = {
  flowweb: 'FlowWeb',
  found_event: 'Found event',
  business_card: 'Business card',
  owner_added: 'Added by you',
  creator_call: 'Creator call',
  referral: 'Referral',
  manual: 'Added by hand',
}

/** The Deal's source in words. A FlowWeb find names the hunt that found it. */
export function dealSourceLabel(source: string | null, hunt?: string | null): string {
  const base = source ? (SOURCE_LABEL[source] ?? source.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())) : 'Unknown'
  return source === 'flowweb' && hunt ? `${base}: ${hunt}` : base
}

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/

/** Sources a person put in by hand (a card, a name, a booking). Scraped sources are flowweb and found_event. */
const MANUAL_SOURCES = new Set(['owner_added', 'business_card', 'creator_call', 'referral', 'manual', 'grant', 'sponsorship'])

/** True for a Deal someone added by hand rather than a scrape. */
function isManualSource(source: string | null): boolean {
  return source === null || MANUAL_SOURCES.has(source)
}

/**
 * The sort group (owner 2026-12-08: "priority deals at the top. These are people who have responded and
 * manual entries. Scraped deals with no responses are down at the bottom"): 0 for a reply, a hand-added
 * Deal or one past Contacted (a call booked or held, won); 1 for a scrape with no reply; 2 for On hold.
 */
export function dealTier(input: { stage: string; source: string | null; replied: boolean; pastContacted: boolean }): number {
  if (/hold/i.test(input.stage)) return 2
  return input.replied || isManualSource(input.source) || input.pastContacted ? 0 : 1
}

/** The first email address written in the notes, for Deals filed before they had a contact. */
export function firstEmailIn(notes: string | null | undefined): string | null {
  const m = notes ? EMAIL_RE.exec(notes) : null
  return m ? m[0].toLowerCase() : null
}

// Lines that are bookkeeping, not a description of the person.
// What each FlowWeb hunt finds, in words, for a Deal whose notes say nothing more.
const HUNT_ABOUT: Record<string, string> = {
  'Coaches and guides who host': 'Coach or guide who hosts sessions, classes or groups.',
  'Businesses that host the community': 'Local business that hosts community events.',
  'Venues and series hosts': 'Venue or series host.',
  'Frequency event creators': 'Event creator.',
}

const NOT_ABOUT = /^(found by flowweb|organization:|found at:|email:|phone|web:|goal:|opening line:|added by|needs from|socials?:|===|-|note:|owner:|public )/i

/** One short line on what they do: the notes' first descriptive line, or the FlowWeb hunt. */
export function dealAboutLine(notes: string | null | undefined, hunt?: string | null, max = 110): string | null {
  for (const raw of (notes ?? '').split('\n')) {
    const line = raw.trim()
    if (!line || NOT_ABOUT.test(line)) continue
    const sentence = line.split(/(?<=\.)\s/)[0] ?? line
    return sentence.length > max ? `${sentence.slice(0, max - 1).trimEnd()}…` : sentence
  }
  return hunt ? (HUNT_ABOUT[hunt] ?? `Found by the "${hunt}" hunt`) : null
}

type Stage = { id: string; name: string; sort_order: number; kind: string }

/**
 * The stage rank the list sorts by: the furthest-along open stages first (Call held, Call booked,
 * Contacted, Lead), then Won, then Lost, and On hold last of all.
 */
export function stageRanks(stages: readonly Stage[]): Map<string, number> {
  const hold = (s: Stage) => /hold/i.test(s.name)
  const group = (s: Stage) => (hold(s) ? 3 : s.kind === 'won' ? 1 : s.kind === 'lost' ? 2 : 0)
  const ordered = [...stages].sort((a, b) => group(a) - group(b) || (group(a) === 0 ? b.sort_order - a.sort_order : a.sort_order - b.sort_order))
  return new Map(ordered.map((s, i) => [s.id, i] as const))
}

/** The soonest dated thing ahead, with its label. Past dates never count as "next". */
export function pickNext(
  options: readonly { at: string | null; label: string }[],
  now: Date,
): { at: string | null; label: string | null } {
  let best: { at: string; label: string } | null = null
  for (const o of options) {
    if (!o.at) continue
    const t = new Date(o.at.length === 10 ? `${o.at}T23:59:59Z` : o.at).getTime()
    if (Number.isNaN(t) || t < now.getTime()) continue
    if (!best || t < new Date(best.at.length === 10 ? `${best.at}T23:59:59Z` : best.at).getTime()) best = { at: o.at, label: o.label }
  }
  return best ?? { at: null, label: null }
}

/** The list's order: priority group, then stage, then the next date (soonest first, none last), then newest added. */
export function compareDealFacts(a: DealFacts, b: DealFacts): number {
  if (a.tier !== b.tier) return a.tier - b.tier
  if (a.stageRank !== b.stageRank) return a.stageRank - b.stageRank
  if (a.nextAt && b.nextAt && a.nextAt !== b.nextAt) return a.nextAt < b.nextAt ? -1 : 1
  if (a.nextAt && !b.nextAt) return -1
  if (!a.nextAt && b.nextAt) return 1
  return b.addedAt.localeCompare(a.addedAt)
}
