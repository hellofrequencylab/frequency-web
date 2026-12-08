// ASK BEFORE LISTING (LIVE-3252, owner 2026-12-08 after an organizer wrote: "This isn't something I
// authorized ... I think a lot about consent"). An event Frequency posts on an organizer's behalf (a seed
// import, a poster scan, a FlowWeb hunt) is a PREVIEW until its organizer says yes: published so its link
// works, but `unlisted`, so it never shows in search, discover, feeds or the map. The organizer sees exactly
// what it would show and answers in one tap from the link we send: "Yes, list it" (it goes public), "Take it
// down" (it is removed), or Claim (it goes public under their account). Nothing we write to them may say we
// already put their event up unless they agreed.
//
// The answer lives on the event's `details.listing` (no schema change):
//   { state: 'pending' | 'consented' | 'declined', at?: ISO, via?: 'link' | 'claim' | 'operator' }
// PURE: no IO, so the page, the actions and the outreach gate share one reading, and it is unit-tested.

export type ListingState = 'pending' | 'consented' | 'declined'

export interface ListingConsent {
  state: ListingState
  at: string | null
  via: string | null
}

/** Event facts the consent reading needs. Every field is optional so any partial select can pass. */
export interface ListingFacts {
  details?: unknown
  visibility?: string | null
  source?: string | null
  host_id?: string | null
  claimed_at?: string | null
  posted_by_profile_id?: string | null
  removed_at?: string | null
}

const STATES: ReadonlySet<string> = new Set(['pending', 'consented', 'declined'])

function obj(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

/** The stored answer, or null when the event never carried one. */
export function readListingConsent(details: unknown): ListingConsent | null {
  const l = obj(obj(details)?.listing)
  if (!l || typeof l.state !== 'string' || !STATES.has(l.state)) return null
  return {
    state: l.state as ListingState,
    at: typeof l.at === 'string' ? l.at : null,
    via: typeof l.via === 'string' ? l.via : null,
  }
}

/** `details` with the listing answer set, every other key kept. */
export function withListingConsent(details: unknown, state: ListingState, at: string, via: string): Record<string, unknown> {
  return { ...(obj(details) ?? {}), listing: { state, at, via } }
}

/**
 * True when Frequency (not the organizer) put this event up: a seed import, a poster scan, a FlowWeb hunt,
 * or any posted event nobody has claimed. A claimed event, or one with a host, is the organizer's own.
 */
export function postedOnBehalf(ev: ListingFacts): boolean {
  if (ev.host_id || ev.claimed_at) return false
  const d = obj(ev.details) ?? {}
  return (
    typeof d.imported === 'string' ||
    !!obj(d.flowweb) ||
    ev.source === 'poster_scan' ||
    !!ev.posted_by_profile_id
  )
}

/** The organizer has said yes to the listing (the link's Yes, a claim, or an operator recording their yes). */
export function organizerAgreed(ev: ListingFacts): boolean {
  if (ev.host_id || ev.claimed_at) return true
  return readListingConsent(ev.details)?.state === 'consented'
}

/** A preview waiting on its organizer: posted on their behalf, not removed, and no yes yet. */
export function awaitingOrganizer(ev: ListingFacts): boolean {
  return !ev.removed_at && postedOnBehalf(ev) && !organizerAgreed(ev)
}

/**
 * The outreach gate: this event is PUBLIC, but its organizer never agreed. A note to them about it would be
 * telling them after the fact, which is the thing we stopped doing. The row is held until the event is
 * hidden (a preview) or the organizer has said yes.
 */
export function publicWithoutConsent(ev: ListingFacts): boolean {
  return awaitingOrganizer(ev) && (ev.visibility ?? 'public') === 'public'
}

/** The update that makes a fresh on-behalf post a preview: unlisted, waiting on its organizer. */
export function previewFields(details: unknown, at: string): { visibility: 'unlisted'; details: Record<string, unknown> } {
  return { visibility: 'unlisted', details: withListingConsent(details, 'pending', at, 'posted') }
}

/** The organizer's own page we found the event on, for the "see the original" link. Null when none is safe. */
export function originalPageUrl(details: unknown): string | null {
  const d = obj(details) ?? {}
  const fw = obj(d.flowweb) ?? {}
  for (const v of [d.source_url, fw.event_url, fw.source_url]) {
    if (typeof v === 'string' && /^https?:\/\/\S+$/i.test(v.trim()) && URL.canParse(v.trim())) return v.trim()
  }
  return null
}

/** The event has passed (or has no date we can read): no first note should mention it. */
export function eventHasPassed(startsAt: string | null | undefined, now = Date.now()): boolean {
  const t = Date.parse(startsAt ?? '')
  return !Number.isFinite(t) || t < now
}
