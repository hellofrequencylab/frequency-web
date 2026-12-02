import 'server-only'

import { createAdminClient } from '@/lib/supabase/admin'
import { collectiveFoundingOpen, COLLECTIVE_FOUNDING_ENDS_AT } from '@/lib/pricing/beta'
import { mergeProfileMeta } from '@/lib/profiles/meta'
import { offerEndsAtMs, readOperatorOffer, type OperatorOffer } from './operator-offer'

// Server half of the timed Beta offer. See ./operator-offer.ts for the rules.
//
// ONE DEADLINE THROUGH THE FOUNDING CLOSE (owner card 2026-12-01, LIVE-2650): until the Founding offers close
// (COLLECTIVE_FOUNDING_ENDS_AT, the end of January 31 Pacific) the only deadline is the one everyone shares.
// No personal clock starts, a clock that already ran out takes nothing away at checkout, and the strip
// counts down to that shared instant. Personal clocks matter again only after it.

/** The shared Founding close as an instant. */
const FOUNDING_CLOSE_MS = Date.parse(COLLECTIVE_FOUNDING_ENDS_AT)

/** Does this owner still have a Space on the free plan? The shared countdown is for them only: an owner who
 *  already pays (or paid the Founding Year in cash) has nothing left to decide. Fail-quiet to false. */
async function ownsFreeSpace(profileId: string): Promise<boolean> {
  try {
    const { data } = await createAdminClient()
      .from('spaces')
      .select('plan')
      .eq('owner_profile_id', profileId)
      .eq('status', 'active')
    return (data ?? []).some((s) => ((s as { plan?: string | null }).plan ?? 'free') === 'free')
  } catch {
    return false
  }
}

/** When the first full-screen offer is due: the owner has a Space and either added a real thing to it
 *  (an event or a contact) or 24 hours have passed since they created it. Fail-quiet: any read error
 *  means "not yet", never a wrong offer.
 *
 *  WELCOME OFFER ELIGIBILITY (owner cards 2026-12-01): only an owner whose first Space was made at or after
 *  the Founding close. An owner from the beta had the Founding offers as theirs; a second, later discount
 *  for them would make the January 31 deadline untrue.
 *
 *  And only an owner who still has a free Space (LIVE-2671): an owner who subscribed in the first day
 *  has nothing left to decide, and a 10% countdown on what they already bought reads as a mistake. */
async function offerIsDue(profileId: string): Promise<boolean> {
  if (!(await ownsFreeSpace(profileId))) return false
  try {
    const db = createAdminClient()
    const { data: spaces } = await db
      .from('spaces')
      .select('id, created_at')
      .eq('owner_profile_id', profileId)
      .order('created_at', { ascending: true })
      .limit(1)
    const space = spaces?.[0]
    if (!space) return false
    if (Date.parse(space.created_at as string) < FOUNDING_CLOSE_MS) return false
    if (Date.now() - Date.parse(space.created_at as string) >= 24 * 3_600_000) return true
    const [{ count: events }, { count: contacts }] = await Promise.all([
      db.from('events').select('id', { count: 'exact', head: true }).eq('host_space_id', space.id),
      db.from('contacts').select('id', { count: 'exact', head: true }).eq('space_id', space.id),
    ])
    return (events ?? 0) > 0 || (contacts ?? 0) > 0
  } catch {
    return false
  }
}

/** Start this person's clock if it has never been started. Idempotent: an existing record is returned
 *  untouched, so no path can restart or extend it. */
export async function startOperatorOffer(profileId: string): Promise<OperatorOffer> {
  const db = createAdminClient()
  const { data } = await db.from('profiles').select('meta').eq('id', profileId).maybeSingle()
  const meta = (data?.meta ?? {}) as Record<string, unknown>
  const existing = readOperatorOffer(meta, Date.now())
  if (existing.status !== 'none') return existing
  // No personal clock while the shared Founding deadline is the one that counts.
  if (collectiveFoundingOpen()) return existing
  // Only an owner the welcome offer is for (offerIsDue) ever gets a clock, whatever page asked.
  if (!(await offerIsDue(profileId))) return existing
  const startedAtMs = Date.now()
  // Seven days, uncapped: the beta end is behind us by the time a welcome clock can start.
  const endsAtMs = offerEndsAtMs(startedAtMs, null)
  const patch = { operator_offer: { startedAt: new Date(startedAtMs).toISOString(), endsAt: new Date(endsAtMs).toISOString() } }
  const { meta: next, error } = await mergeProfileMeta(db, profileId, patch)
  if (error) return { status: 'none' }
  return readOperatorOffer(next, Date.now())
}

/** True while this person's welcome clock is running, after the Founding close. Checkout reads it to apply
 *  the welcome coupon. Fail-quiet to false: unreadable means no discount, never a wrong one. */
export async function operatorOfferLive(profileId: string | null | undefined): Promise<{ endsAtMs: number } | null> {
  if (!profileId || collectiveFoundingOpen()) return null
  try {
    const { data } = await createAdminClient().from('profiles').select('meta').eq('id', profileId).maybeSingle()
    const offer = readOperatorOffer(data?.meta, Date.now())
    return offer.status === 'live' ? { endsAtMs: offer.endsAtMs } : null
  } catch {
    return null
  }
}

/** True when this person's offer has run out. Checkout reads it to stop charging the Beta price. */
export async function operatorOfferClosed(profileId: string | null | undefined): Promise<boolean> {
  if (!profileId) return false
  // Before the Founding close an expired clock takes nothing away: everyone gets the same Founding offers.
  if (collectiveFoundingOpen()) return false
  try {
    const { data } = await createAdminClient().from('profiles').select('meta').eq('id', profileId).maybeSingle()
    return readOperatorOffer(data?.meta, Date.now()).status === 'expired'
  } catch {
    return false
  }
}

/** Start the "is the offer due" read EARLY, beside the member shell's parallel wave (PERF-008). It is
 *  two round trips (the owner's first Space, then its event and contact counts) that used to run in
 *  series AFTER the wave, in front of every first paint for a Space owner with no offer clock yet,
 *  which is exactly the launch audience. Null when the clock already decides the answer (live or
 *  expired), so a member with a running or finished offer costs no query. The caller passes the
 *  promise to `offerBarState`, which awaits it only when the owner gate says the answer matters, so
 *  the result shown is identical; a member who operates nothing pays one cheap indexed read, in
 *  parallel, whose answer is discarded. Fail-quiet like offerIsDue: it never rejects. */
export function prefetchOfferDue(profileId: string, meta: unknown): Promise<boolean> | null {
  // Before the Founding close the question is "does this owner still have a free Space", one indexed read.
  if (collectiveFoundingOpen()) return ownsFreeSpace(profileId)
  const offer = readOperatorOffer(meta, Date.now())
  if (offer.status !== 'none') return null
  return offerIsDue(profileId)
}

/** What the member shell shows for this person: a live countdown, a one-time "open the offer" nudge
 *  when it is due, or nothing. Only Space owners can be due, so everyone else costs no query. */
export async function offerBarState(
  profileId: string,
  meta: unknown,
  operatesSpaces: boolean,
  /** The early read from `prefetchOfferDue`, when the caller started one. */
  dueP?: Promise<boolean> | null,
): Promise<{ endsAtMs: number | null; pending: boolean; shared?: boolean } | null> {
  if (collectiveFoundingOpen()) {
    if (!operatesSpaces) return null
    return (await (dueP ?? ownsFreeSpace(profileId))) ? { endsAtMs: FOUNDING_CLOSE_MS, pending: false, shared: true } : null
  }
  const offer = readOperatorOffer(meta, Date.now())
  // A running clock stops showing once the owner pays (LIVE-2671): the strip is for a decision still open.
  if (offer.status === 'live') return (await ownsFreeSpace(profileId)) ? { endsAtMs: offer.endsAtMs, pending: false } : null
  if (offer.status === 'expired' || !operatesSpaces) return null
  return (await (dueP ?? offerIsDue(profileId))) ? { endsAtMs: null, pending: true } : null
}

// The public seat count the offer page shows beside the plans (LIVE-2542). Re-exported here so the offer
// page reads everything about the offer from its one server module.
export { founderSeatsTaken, founderSeatFor } from '@/lib/billing/founder-seats'
