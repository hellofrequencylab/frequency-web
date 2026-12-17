// THE EVENT RE-CHECK (EMAIL-126, owner 2026-12-17: "Validate every path and strategy. Make sure this system is
// dialed in."). A founder note about someone's event is checked against that event again right before it sends,
// not only when the person was enrolled. Three days can pass between the first note and the nudge, and in that
// time the organizer may have taken the draft down (their no), published it (their yes, so the nudge is noise),
// or the date may have gone by (owner rule: only upcoming events). A removed, deleted or claimed event STOPS the
// note; a passed one HOLDS it so the draft can be moved to their next date. PURE.

import { eventInstant } from '@/lib/time/zone'

/** The claim token in a {{claim_link}} that opens a claim page (/events/claim/<token>), or null for any other link. */
export function claimTokenFromLink(link: unknown): string | null {
  if (typeof link !== 'string') return null
  const m = /\/events\/claim\/([A-Za-z0-9_-]{8,})(?:[/?#]|$)/.exec(link.trim())
  return m ? m[1] : null
}

/** What the runner reads about the event behind a claim link (null when no row has that token any more). */
export interface ClaimEventFacts {
  startsAt: string | null
  timeZone: string | null
  removedAt: string | null
  claimedAt: string | null
  hostId: string | null
}

export type ClaimEventVerdict = 'ok' | 'removed' | 'claimed' | 'passed'

/** Whether a note about this event may still go. A row that is gone (the 30-day delete) counts as removed. */
export function claimEventVerdict(ev: ClaimEventFacts | null, now: Date = new Date()): ClaimEventVerdict {
  if (!ev || ev.removedAt) return 'removed'
  if (ev.claimedAt || ev.hostId) return 'claimed'
  const at = eventInstant(ev.startsAt, ev.timeZone)
  if (!at || at.getTime() < now.getTime()) return 'passed'
  return 'ok'
}
