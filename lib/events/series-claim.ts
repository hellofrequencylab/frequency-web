// Which other dates a claim on one posted event carries with it (LIVE-2634). PURE, no I/O.

import { eventInstant } from '@/lib/time/zone';

/** The fields that tie one posted date to the rest of its series. */
export interface SeriesKey {
  id: string;
  parentEventId: string | null;
  title: string | null;
  postedBy: string | null;
  spaceId: string | null;
  organizerName: string | null;
}

/**
 * True when `candidate` is another date of the same series as the claimed event, so the claim carries it.
 * PURE. Two shapes count:
 *   - the same recurring series (one anchor and its occurrences), and
 *   - repeats a poster listed one by one: same poster, same title, same Space, same organizer text, and still
 *     ahead of `now`. A found event is often a weekly meetup posted as separate dates.
 * Never matches the claimed row itself, and never matches a row with no poster on the loose (title) arm,
 * so a member's own events can never be swept up by a stranger's title.
 */
export function isSameSeries(
  claimed: SeriesKey,
  candidate: SeriesKey & { startsAt: string | null; timeZone?: string | null },
  now: Date,
): boolean {
  if (candidate.id === claimed.id) return false;
  const anchor = claimed.parentEventId ?? claimed.id;
  if (candidate.id === anchor || candidate.parentEventId === anchor)
    return true;
  if (!claimed.postedBy || candidate.postedBy !== claimed.postedBy)
    return false;
  if (!claimed.title || candidate.title !== claimed.title) return false;
  if ((candidate.spaceId ?? null) !== (claimed.spaceId ?? null)) return false;
  if ((candidate.organizerName ?? null) !== (claimed.organizerName ?? null))
    return false;
  // starts_at keeps the event's wall clock as UTC parts, so "still ahead" reads it in the event's own zone
  // (SCAN-1472); comparing the raw parts with the real now was off by the zone's offset (8 hours in winter).
  const startsAt = eventInstant(candidate.startsAt, candidate.timeZone);
  return !!startsAt && startsAt.getTime() >= now.getTime();
}
