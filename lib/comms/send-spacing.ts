// THE CROSS-FLOW SEND SPACING (EMAIL-116), the pure half. Daniel 2026-12-08: "make sure the threads aren't doubling
// up on emails to the same people." Lifecycle emails, nurture and Email Studio campaigns already share one ledger and
// one cap (lib/lifecycle/cap.ts, lifecycle_send_log). Personal outreach (the founder sequences, Gmail or Resend lane)
// did not: it never asked whether the person just got a campaign, a lifecycle note, a nudge from the Deal drawer or
// another sequence's step. This answers that one question for an outreach step: may it go now, or when may it.
//
// The rule: no outreach step lands within SEND_SPACING_HOURS of any other email to the same address, before or after.
// A scheduled campaign that includes the person wins (owner rule: the Dec 11 send wins), so the outreach step waits
// until SEND_SPACING_HOURS after it. PURE: the reads are lib/comms/send-spacing-io.ts.

export const SEND_SPACING_HOURS = 72
const HOUR_MS = 3_600_000

/**
 * When the next outreach step to this person may go, or null for "now". `lastSent` are times anything was sent to
 * them (any flow); `upcoming` are times a scheduled send that includes them goes out. Unreadable times are ignored;
 * a past time in `upcoming` (a campaign that is sending right now) counts as just sent.
 */
export function spacingHoldUntil(
  now: Date,
  lastSent: readonly (string | null | undefined)[],
  upcoming: readonly (string | null | undefined)[] = [],
  gapHours: number = SEND_SPACING_HOURS,
): Date | null {
  const t = now.getTime()
  const gap = gapHours * HOUR_MS
  let until = 0
  for (const s of [...lastSent, ...upcoming]) {
    if (!s) continue
    const at = Date.parse(s)
    if (!Number.isFinite(at)) continue
    // A send less than the gap ago holds until the gap after it. One still to come within the gap holds until the
    // gap after it too: the outreach step would land too close before it, and the scheduled send wins.
    if (Math.abs(at - t) < gap) until = Math.max(until, at + gap)
  }
  return until > t ? new Date(until) : null
}
