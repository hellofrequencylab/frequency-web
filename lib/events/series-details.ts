// WHAT TRAVELS IN `events.details` FROM ONE DATE OF A SERIES TO ANOTHER (LIVE-4642).
//
// `details` is copied whole onto every date a series makes, and two things in it belong to one date.
// The booking window is a pair of fixed moments: copied as they stand, RSVPs close on every later date
// the day they closed on the first. The replay link is that date's recording: copied, the follow-up
// email sends last week's recording to this week's guests.
//
// PURE. The window keeps its distance from the start. A replay link never travels, and a date that has
// one of its own keeps it.

import type { Json } from '@/lib/database.types'

type Bag = Record<string, unknown>
const bag = (v: unknown): Bag | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Bag) : null)

function shifted(value: unknown, byMs: number): unknown {
  if (typeof value !== 'string' || !value) return value
  const at = Date.parse(value)
  return Number.isNaN(at) ? value : new Date(at + byMs).toISOString()
}

/** `from.details` as it should read on a date starting `startsAt`, keeping that date's `own` replay link. */
export function detailsForDate(from: { details?: unknown; starts_at: string }, startsAt: string, own?: unknown): Json | undefined {
  const source = bag(from.details)
  if (!source) return from.details as Json | undefined
  const { replayUrl: theirs, rsvpWindow, ...rest } = source
  // The same link as the source is an old copy, not a recording of this date.
  const replayUrl = bag(own)?.replayUrl === theirs ? undefined : bag(own)?.replayUrl
  const window = bag(rsvpWindow)
  const by = Date.parse(startsAt) - Date.parse(from.starts_at)
  return {
    ...rest,
    ...(window
      ? { rsvpWindow: Number.isNaN(by) ? window : { ...window, opensAt: shifted(window.opensAt, by), closesAt: shifted(window.closesAt, by) } }
      : {}),
    ...(replayUrl ? { replayUrl } : {}),
  } as Json
}
