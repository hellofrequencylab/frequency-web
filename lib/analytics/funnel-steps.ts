// THE ACQUISITION FUNNEL, MEASURED WITH OUR OWN EVENTS (EMAIL-089, contact audit 2026-11-19 finding 7).
// Five steps with fixed names: landing, cookie choice, sign-up, first useful action, return. UTM breakdowns in
// Vercel need a paid plan, so the count lives in our own engagement ledger instead, and it never leaves it: the
// four funnel.* names sit in FIRST_PARTY_ONLY_EVENTS (./sanitize.ts), so no pixel ever gets one.
//
// NO PERSONAL DATA. The two anonymous steps carry a per-page-load key the browser mints in memory (never a cookie,
// never storage) and one closed prop at most. The three member steps carry the member as the ledger's actor and the
// name of an event, nothing about what the Circle, event or practice is.
//
// PURE and client-safe: the browser builds a payload with it and the sink checks the same payload.

export const FUNNEL_STEPS = [
  { key: 'landing', event: 'funnel.landing', label: 'Arrived from outside', count: 'events' },
  { key: 'cookie_choice', event: 'funnel.cookie_choice', label: 'Answered the cookie question', count: 'events' },
  { key: 'signup', event: 'account.created', label: 'Created an account', count: 'actors' },
  { key: 'first_action', event: 'funnel.first_action', label: 'Did a first useful thing', count: 'actors' },
  { key: 'return', event: 'funnel.return', label: 'Came back on a later day', count: 'actors' },
] as const

/** The steps a browser reports. Everything else is recorded on the server, with an actor. */
type AnonFunnelSignal = 'funnel.landing' | 'funnel.cookie_choice' | 'funnel.outreach_step'

/** Where the browser sends an anonymous step. The quick builders' sink, so the deploy gains no function. */
export const FUNNEL_SIGNAL_URL = '/api/feature-builder/signal'

/** The events that count as a first useful action. The first one a member reaches is the step. */
export const FIRST_ACTION_EVENTS: readonly string[] = ['circle.joined', 'event.rsvp', 'practice.adopted', 'featurebuilder.finished']

/** A return counts inside this many days of sign-up, and not on the day of sign-up itself. */
const RETURN_WINDOW_DAYS = 30
const DAY_MS = 86_400_000

const KEY_RE = /^[A-Za-z0-9_-]{16,32}$/

interface FunnelSignalBody {
  v: string
  event: AnonFunnelSignal
  props: { choice?: 'granted' | 'denied' } | OutreachStepProps
}

// THE COLD OUTREACH PAGES (EMAIL-127). Where a person goes after clicking a cold email: the niche door, the
// walkthrough booking page, the event claim banner. One count per page load and step, the same cookie-free way as
// funnel.landing, so it needs no consent. Closed props only: which page, view or click, and the outreach link's own
// sequence and step tags when the visit came from one (utm_source=outreach). Never a path, an address or a person.
export const OUTREACH_PAGES = ['niche', 'walkthrough', 'claim'] as const
export type OutreachPage = (typeof OUTREACH_PAGES)[number]
type OutreachStepProps = {
  page: OutreachPage
  step: 'view' | 'click'
  campaign?: string
  content?: string
}
const OUTREACH_CAMPAIGN_RE = /^outreach-[a-z0-9]{1,8}$/
const OUTREACH_CONTENT_RE = /^step\d{1,3}-(claim|call)$/

/** The closed props for one outreach page step, from the page's own query string. Pure. */
export function outreachStepProps(page: OutreachPage, step: 'view' | 'click', search: string): OutreachStepProps {
  const q = new URLSearchParams(search)
  const out: OutreachStepProps = { page, step }
  if (q.get('utm_source') !== 'outreach') return out
  const campaign = q.get('utm_campaign') ?? ''
  const content = q.get('utm_content') ?? ''
  if (OUTREACH_CAMPAIGN_RE.test(campaign)) out.campaign = campaign
  if (OUTREACH_CONTENT_RE.test(content)) out.content = content
  return out
}

function parseOutreachStep(raw: unknown): OutreachStepProps | null {
  const p = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null
  if (!p || !(OUTREACH_PAGES as readonly unknown[]).includes(p.page)) return null
  if (p.step !== 'view' && p.step !== 'click') return null
  const out: OutreachStepProps = { page: p.page as OutreachPage, step: p.step }
  if (typeof p.campaign === 'string' && OUTREACH_CAMPAIGN_RE.test(p.campaign)) out.campaign = p.campaign
  if (typeof p.content === 'string' && OUTREACH_CONTENT_RE.test(p.content)) out.content = p.content
  return out
}

/** Read a posted body. Null when any part is not what it must be, so nothing typed can be stored. Total. */
export function parseFunnelSignalBody(raw: unknown): FunnelSignalBody | null {
  if (!raw || typeof raw !== 'object') return null
  const b = raw as Record<string, unknown>
  if (typeof b.v !== 'string' || !KEY_RE.test(b.v)) return null
  if (b.event === 'funnel.landing') return { v: b.v, event: b.event, props: {} }
  if (b.event === 'funnel.cookie_choice') {
    const choice = (b.props as Record<string, unknown> | null | undefined)?.choice
    if (choice !== 'granted' && choice !== 'denied') return null
    return { v: b.v, event: b.event, props: { choice } }
  }
  if (b.event === 'funnel.outreach_step') {
    const props = parseOutreachStep(b.props)
    return props ? { v: b.v, event: b.event, props } : null
  }
  return null
}

/** The exactly-once key: one per page load and step. */
export function funnelSignalKey(body: FunnelSignalBody): string {
  if ('page' in body.props) return `funnel:${body.v}:${body.event}:${body.props.page}:${body.props.step}`
  return `funnel:${body.v}:${body.event}`
}

/** Is this a first useful action, for a member? */
export function isFirstActionEvent(event: string, actorProfileId: string | null): actorProfileId is string {
  return actorProfileId !== null && FIRST_ACTION_EVENTS.includes(event)
}

/** The member steps' keys: stable per person, so the ledger keeps the first and drops every repeat. */
export const firstActionKey = (profileId: string): string => `funnel.first_action:${profileId}`
export const returnKey = (profileId: string): string => `funnel.return:${profileId}`

/** Did this member come back? True from the day after sign-up to the end of the window. Total. */
export function isReturnVisit(createdAt: string | null | undefined, now: number = Date.now()): boolean {
  if (!createdAt) return false
  const age = now - Date.parse(createdAt)
  return Number.isFinite(age) && age >= DAY_MS && age <= RETURN_WINDOW_DAYS * DAY_MS
}

/**
 * Was this page load an arrival from outside? True for a direct visit or another site's link, false for a reload,
 * a back or forward step, or a hard navigation inside the site. Reads nothing from the device. Total.
 */
export function isOutsideArrival(input: { referrer: string; host: string; navigationType: string | null }): boolean {
  if (input.navigationType === 'reload' || input.navigationType === 'back_forward') return false
  if (!input.referrer) return true
  try {
    return new URL(input.referrer).host !== input.host
  } catch {
    return true
  }
}

interface Count {
  eventType: string
  events: number
  actors: number
}

/** The read-model the admin Insights page shows: one total per step, without an inferred conversion rate. */
export function acquisitionFunnel(byType: readonly Count[]): Array<{ step: string; eventType: string; actors: number; dropPct: null }> {
  return FUNNEL_STEPS.map((s) => ({
    step: s.label,
    eventType: s.event,
    actors: byType.find((c) => c.eventType === s.event)?.[s.count] ?? 0,
    dropPct: null,
  }))
}
