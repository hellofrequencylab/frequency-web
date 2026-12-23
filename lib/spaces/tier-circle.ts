// TIER → CIRCLE MEMBERSHIP ACCESS (ADR-859). A Space links a membership tier to ONE of its
// circles (space_membership_tiers.circle_id); the membership lifecycle grants and revokes the
// member's circle membership. Durable rows, not a live gate: the circle IS the hub — its roster,
// circles.member_count, the comms audience, and the get_my_circle_ids() RLS helper all read
// `memberships` rows directly, so a tier member must exist there as a real row (see the ADR-859
// migration header for the contrast with ADR-823's live-gated event tickets).
//
// PROVENANCE RULE: every row this engine creates is stamped memberships.granted_by_tier_id.
// Revoke deletes ONLY rows carrying the revoking tier's id — a row the member self-joined
// (granted_by_tier_id IS NULL) is NEVER touched, and a self-joined row that already exists at
// grant time WINS (left untagged), so a later billing event can never evict a membership the
// member chose on their own.
//
// CREW ENTITLEMENT (LIVE-223): this same engine is where a paid membership grants the member the
// Crew TIER, because syncTierCircleAccess is the ONE seam every membership lifecycle site already
// calls — created, renewed, cancelled, expired, refunded. (The sixth site, TIER DELETED, is wired
// in the schema: entitlement_grants.granted_by_tier_id is ON DELETE CASCADE.) The grant itself,
// its paid-only and no-self-grant guards, and its provenance row live in lib/billing/crew-grants.ts;
// it runs FIRST here and outside the circle early-returns, since the circle link is optional and
// most tiers have none.
//
// FAIL-SOFT POSTURE: syncTierCircleAccess never throws. A paid membership must never fail (nor a
// webhook enter a retry loop) because the circle write hiccuped or the circle is full — the miss
// is visible in the returned reason + the log. A failed READ or WRITE also queues a durable
// MEMBERSHIP_ACCESS_KIND job, because a cancelled membership has no next lifecycle event to heal it:
// without the job a member whose revoke failed kept the circle and Crew for good. setTierCircle is the operator action core and DOES report
// failures as ActionResult, since the operator can act on them.

import { createAdminClient } from '@/lib/supabase/admin'
import { syncCrewEntitlement, type CrewGrantReason } from '@/lib/billing/crew-grants'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { enqueue } from '@/lib/queue/outbox'
import { MEMBERSHIP_ACCESS_KIND } from '@/lib/spaces/membership-access-retry'

// ── Untyped admin-client seam (granted_by_tier_id / circle_id not in generated types yet,
//    ADR-246; one loose thenable chain covers every query this module makes) ────────────────────

type DbError = { code?: string; message?: string } | null

type Chain = {
  select: (cols: string) => Chain
  insert: (rows: Record<string, unknown>[]) => Chain
  update: (patch: Record<string, unknown>) => Chain
  delete: () => Chain
  eq: (col: string, val: string) => Chain
  limit: (n: number) => Chain
  maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: DbError }>
  then: <T>(
    resolve: (r: { data: Record<string, unknown>[] | null; error: DbError }) => T,
  ) => Promise<T>
}

/**
 * Put a member a full Circle turned away in line (wait_for_circle_place, migration 20270404030200). When a
 * place opens the database queues the same access job for whoever has waited longest. False when the wait
 * could not be saved, so the caller retries instead of losing them.
 */
async function waitForPlace(circleId: string, profileId: string, tierId: string): Promise<boolean> {
  try {
    const { error } = await createAdminClient().rpc('wait_for_circle_place', { _circle: circleId, _profile: profileId, _tier: tierId })
    if (error) console.error('[tier-circle] could not save the wait for a place', error.message)
    return !error
  } catch (err) {
    console.error('[tier-circle] could not save the wait for a place', err)
    return false
  }
}

/** Is this member still in line? They are not once they became a member by any route. */
export async function placeWaitStands(waitId: string): Promise<boolean> {
  const { data, error } = await table('circle_place_waits').select('id').eq('id', waitId).maybeSingle()
  if (error) throw new Error('Could not read the wait for a place')
  return !!data
}

/** Take a member out of line when the Circle will never add them, so the next one gets the place. */
export async function endPlaceWait(waitId: string): Promise<void> {
  const { error } = await createAdminClient().rpc('leave_circle_place_line', { _wait: waitId })
  if (error) throw new Error('Could not end the wait for a place')
}

function table(name: string): Chain {
  const db = createAdminClient() as unknown as { from: (t: string) => Chain }
  return db.from(name)
}

// ── The canonical active-membership reader ──────────────────────────────────────────────────────

// 2026-09-05 (scan2 L9-13): hasActiveSpaceMembership, documented above as the canonical reader, had no
// caller: every consumer (lib/billing/tickets.ts, the events page) still runs its own query. It was
// removed rather than left as an unused promise; the next reader that needs the shape writes it where
// it is called.

// ── The tenancy invariant: a linked tier and the circle it feeds live in the SAME Space ─────────

/**
 * The membership tiers currently pointed at this circle (space_membership_tiers.circle_id), newest
 * read first. THE reader behind the transfer guard (ADR-859 amendment): a circle a Space is minting
 * paid-member rows into may not leave that Space while the link stands, because
 * syncTierCircleAccess would keep granting into a circle the Space no longer owns.
 *
 * It reports EVERY link, not just the priced or still-`is_active` ones, on purpose. The grant path
 * reads `circle_id` and nothing else: it never consults price_cents and never consults is_active. A
 * guard that filtered on either would be a SECOND rule that has to stay in step with the grant path
 * by hand, which is the exact drift that opened this hole. One fact, read the same way on both
 * sides. FAIL-SAFE is NOT an option here: a read miss returns the honest error the caller turns into
 * a refusal, because "we could not tell" must never read as "no links".
 */
export async function tierLinksForCircle(
  circleId: string,
): Promise<{ ok: boolean; tiers: { id: string; name: string; spaceId: string }[] }> {
  if (!circleId) return { ok: true, tiers: [] }
  try {
    const { data, error } = await table('space_membership_tiers')
      .select('id, name, space_id')
      .eq('circle_id', circleId)
    if (error) {
      console.error('[tier-circle] tierLinksForCircle read failed', error.message)
      return { ok: false, tiers: [] }
    }
    return {
      ok: true,
      tiers: (data ?? []).map((r) => ({
        id: String(r.id),
        name: String(r.name ?? 'a membership tier'),
        spaceId: String(r.space_id),
      })),
    }
  } catch (err) {
    console.error('[tier-circle] tierLinksForCircle failed', err)
    return { ok: false, tiers: [] }
  }
}

// ── Internal grant / revoke primitives (both non-throwing) ──────────────────────────────────────

/** The cap trigger (enforce_circle_member_cap) raises 'circle_full' with errcode P0001. */
function isCircleFull(error: NonNullable<DbError>): boolean {
  return error.code === 'P0001' && (error.message ?? '').includes('circle_full')
}

type GrantOutcome = {
  granted: boolean
  reason?: 'already_member' | 'circle_full' | 'removed' | 'error'
}

/**
 * Materialize ONE circle membership for a tier grant. Idempotent:
 *   - an existing ACTIVE row wins untouched (a self-joined row stays untagged, so revoke can
 *     never claim it; a row an earlier grant tagged is already correct);
 *   - a dormant row (status pending/inactive) blocks a fresh INSERT via the UNIQUE
 *     (profile_id, circle_id) constraint, so it is reactivated in place and takes provenance —
 *     the tier is what made it live again, so revoke may undo it. (This UPDATE path bypasses the
 *     BEFORE INSERT cap trigger; accepted — the row already held a seat in member_count.)
 *   - otherwise INSERT with granted_by_tier_id. 'circle_full' from the cap trigger and the
 *     unique-race 23505 are translated to reasons, never thrown.
 */
async function grantCircleRow(
  circleId: string,
  profileId: string,
  tierId: string,
): Promise<GrantOutcome> {
  try {
    const { data: existing } = await table('memberships')
      .select('id, status')
      .eq('circle_id', circleId)
      .eq('profile_id', profileId)
      .maybeSingle()

    if (existing) {
      if (existing.status === 'active') return { granted: false, reason: 'already_member' }
      // Reactivation is an UPDATE, and the cap guard (enforce_circle_member_cap) is BEFORE
      // INSERT only, counting active rows — so flipping a dormant row to active would slip
      // past it (ADR-863). Re-check the cap here: a dormant row held a slot in member_count,
      // but NOT in the active-member cap, so reactivating a full circle must report full, not
      // silently overfill it. Best-effort read; a miss falls through to the insert-guarded path.
      const { data: circle } = await table('circles')
        .select('member_cap')
        .eq('id', circleId)
        .maybeSingle()
      const cap = (circle as { member_cap: number | null } | null)?.member_cap ?? null
      if (cap != null) {
        // Count active members via an untyped handle (the shared Chain type doesn't model the
        // head/count select option; repo idiom for reaching past the generated types, ADR-246).
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const db = createAdminClient() as unknown as { from: (t: string) => any }
        const { count } = await db
          .from('memberships')
          .select('id', { count: 'exact', head: true })
          .eq('circle_id', circleId)
          .eq('status', 'active')
        if (typeof count === 'number' && count >= cap) {
          return { granted: false, reason: 'circle_full' }
        }
      }
      const { error } = await table('memberships')
        .update({ status: 'active', granted_by_tier_id: tierId })
        .eq('id', String(existing.id))
      if (error) {
        if (error.code === 'P0001' && error.message?.includes('circle_removed')) return { granted: false, reason: 'removed' }
        if (isCircleFull(error)) return { granted: false, reason: 'circle_full' }
        console.error('[tier-circle] reactivate failed', error.message)
        return { granted: false, reason: 'error' }
      }
      return { granted: true }
    }

    const { error } = await table('memberships').insert([
      { circle_id: circleId, profile_id: profileId, status: 'active', granted_by_tier_id: tierId },
    ])
    if (error) {
      if (error.code === 'P0001' && error.message?.includes('circle_removed')) return { granted: false, reason: 'removed' }
      if (isCircleFull(error)) return { granted: false, reason: 'circle_full' }
      // Lost a join race with the member's own join: their row wins, exactly like pre-existing.
      if (error.code === '23505') return { granted: false, reason: 'already_member' }
      console.error('[tier-circle] grant insert failed', error.message)
      return { granted: false, reason: 'error' }
    }
    return { granted: true }
  } catch (err) {
    console.error('[tier-circle] grantCircleRow failed', err)
    return { granted: false, reason: 'error' }
  }
}

/**
 * Delete this member's circle rows granted by THIS tier — provenance is the whole filter
 * (granted_by_tier_id = tierId), so a self-joined row (NULL provenance) or another tier's grant
 * can never match. No circle filter on purpose: it would be redundant when the link is current
 * and would strand a drifted row if the tier was re-linked between grant and revoke.
 */
async function revokeCircleRows(profileId: string, tierId: string): Promise<boolean> {
  const { error } = await table('memberships')
    .delete()
    .eq('profile_id', profileId)
    .eq('granted_by_tier_id', tierId)
  if (error) console.error('[tier-circle] revoke delete failed', error.message)
  return !error
}

// ── The idempotent lifecycle engine ─────────────────────────────────────────────────────────────

interface TierCircleSyncInput {
  spaceId: string
  profileId: string
  /** The tier being granted, or (for a revoke) the tier whose grant is being undone. */
  tierId: string
  /** On a tier SWITCH: the tier the member left — its grant is revoked before the new grant. */
  previousTierId?: string
  action: 'grant' | 'revoke'
}

interface TierCircleSyncResult {
  granted: boolean
  reason?: 'revoked' | 'no_circle' | 'already_member' | 'circle_full' | 'error' | 'circle_moved' | 'not_active' | 'removed'
  /** The Circle was full and the member's place in line could not be saved, so the sync must run again. */
  waitNotSaved?: true
  /** Did this lifecycle event create a Crew grant? (LIVE-223 — additive, never read for pricing.) */
  crewGranted?: boolean
  /** Why the Crew grant did or did not happen. See lib/billing/crew-grants.ts. */
  crewReason?: CrewGrantReason
}

/** Is the membership this grant speaks for still active on this tier, read now? Anything that cannot
 *  be read is 'error', which grants nothing. */
export async function grantStillStands(input: Pick<TierCircleSyncInput, 'spaceId' | 'profileId' | 'tierId'>): Promise<'active' | 'not_active' | 'error'> {
  try {
    const { data, error } = await table('space_memberships')
      .select('id').eq('space_id', input.spaceId).eq('member_profile_id', input.profileId)
      .eq('tier_id', input.tierId).eq('status', 'active').limit(1).maybeSingle()
    if (error) return 'error'
    return data ? 'active' : 'not_active'
  } catch {
    return 'error'
  }
}

/** Queue the convergent retry for every tier this sync touched. Never throws (the sync's contract). */
async function settle(input: TierCircleSyncInput, result: TierCircleSyncResult, queueRetry: boolean): Promise<TierCircleSyncResult> {
  if (!queueRetry || (result.reason !== 'error' && result.crewReason !== 'error' && !result.waitNotSaved)) return result
  const tiers = new Set([input.tierId, ...(input.previousTierId ? [input.previousTierId] : [])])
  for (const tierId of tiers) {
    try {
      await enqueue(MEMBERSHIP_ACCESS_KIND, { spaceId: input.spaceId, profileId: input.profileId, tierId }, { maxAttempts: 8 })
    } catch (err) {
      console.error('[tier-circle] could not queue the access retry', { ...input, tierId, err })
    }
  }
  return result
}

/**
 * Sync ONE member's circle access to their membership lifecycle. Called (fire-and-forget) at
 * every lifecycle site: joinTier's active branch, promoteMembership, cancelMembership, and both
 * branches of the Stripe webhook reconcile. Idempotent + NEVER THROWS (fail-soft, console.error):
 *   grant  → look up the tier's circle; no link = no-op. Insert the provenance-stamped row unless
 *            an active row already exists (self-join wins). A full circle returns
 *            { granted: false, reason: 'circle_full' } — a paid membership must never fail on it;
 *            the operator sees the miss in the action result / log, and the member waits in line
 *            (circle_place_waits) and is added when a place opens.
 *   revoke → delete ONLY the rows this tier granted (provenance rule).
 *   switch → pass action 'grant' with previousTierId: the old tier's grant is revoked first.
 */
export async function syncTierCircleAccess(
  input: TierCircleSyncInput,
  { queueRetry = true }: { queueRetry?: boolean } = {},
): Promise<TierCircleSyncResult> {
  // A delayed webhook can refer to a cancelled or superseded tier. Check
  // before granting Crew or removing the replacement tier's Circle membership.
  // A revocation still has to work after the membership has been deleted.
  if (input.action === 'grant') {
    const standing = await grantStillStands(input)
    if (standing !== 'active') return settle(input, { granted: false, reason: standing }, queueRetry)
  }
  // Crew applies independently of the optional Circle link.
  const crew = await syncCrewEntitlement(input)

  try {
    if (input.action === 'revoke') {
      const revoked = await revokeCircleRows(input.profileId, input.tierId)
      return settle(input, { granted: false, reason: revoked ? 'revoked' : 'error', crewGranted: false, crewReason: crew.reason }, queueRetry)
    }

    // Tier switch: undo the previous tier's grant before granting the new tier's circle.
    if (input.previousTierId && input.previousTierId !== input.tierId) {
      if (!(await revokeCircleRows(input.profileId, input.previousTierId))) throw new Error('previous tier revoke failed')
    }

    const { data: tier, error: tierError } = await table('space_membership_tiers')
      .select('space_id, circle_id')
      .eq('id', input.tierId)
      .maybeSingle()
    if (tierError) throw new Error('tier read failed')
    // Cross-space sanity: the tier must be THIS Space's tier (a mismatched call grants nothing),
    // and an unlinked tier is the normal no-op.
    const circleId = (tier?.circle_id as string | null) ?? null
    if (!tier || tier.space_id !== input.spaceId || !circleId) {
      return settle(input, {
        granted: false,
        reason: 'no_circle',
        crewGranted: crew.granted,
        crewReason: crew.reason,
      }, queueRetry)
    }

    // TENANCY RE-CHECK, the second half of the cross-tenant guard. The check above proves the TIER
    // is this Space's; it says nothing about the CIRCLE, and the circle can move (lib/circles/
    // transfer.ts, lib/circles/handoff.ts). setTierCircle validated same-Space at LINK time, but
    // that fact is only true as of then. Without this line a Space that transferred a linked circle
    // away keeps minting paid-member rows into another tenant's circle at every renewal, every
    // upgrade, and every webhook reconcile — durable rows, on someone else's roster, feeding
    // get_my_circle_ids() and the comms audience.
    //
    // The transfer gate refuses to move a linked circle at all, so in a healthy tree this never
    // fires. It is the belt to that gate's braces: an unlink that half-applied, a direct SQL move,
    // or a future ownership path that forgets the rule lands HERE instead of in another tenant's
    // roster. Fail-CLOSED (grant nothing) — the opposite of this module's usual fail-soft, because
    // the failure being avoided is a leak, not a miss, and a miss self-heals on the next lifecycle
    // event once the operator re-links.
    const { data: circle, error: circleError } = await table('circles')
      .select('id, space_id')
      .eq('id', circleId)
      .maybeSingle()
    if (circleError) throw new Error('circle read failed')
    if (!circle || circle.space_id !== input.spaceId) {
      console.error('[tier-circle] refused a grant into a circle this space no longer owns', {
        spaceId: input.spaceId,
        tierId: input.tierId,
        circleId,
      })
      return settle(input, {
        granted: false,
        reason: 'circle_moved',
        crewGranted: crew.granted,
        crewReason: crew.reason,
      }, queueRetry)
    }
    const circleOutcome = await grantCircleRow(circleId, input.profileId, input.tierId)
    const waitNotSaved = circleOutcome.reason === 'circle_full' && !(await waitForPlace(circleId, input.profileId, input.tierId))
    return settle(input, { ...circleOutcome, ...(waitNotSaved ? { waitNotSaved } : {}), crewGranted: crew.granted, crewReason: crew.reason }, queueRetry)
  } catch (err) {
    console.error('[tier-circle] syncTierCircleAccess failed', input.action, err)
    return settle(input, { granted: false, reason: 'error', crewGranted: crew.granted, crewReason: crew.reason }, queueRetry)
  }
}

// ── The operator action core ────────────────────────────────────────────────────────────────────

/**
 * Link a tier to one of the Space's circles (or null to unlink). The action core behind the
 * membership settings surface, shaped like setSpaceEventAccess: gated on canEditProfile (the
 * caller passes the resolved actor; the gate is re-checked here as defense in depth), and BOTH
 * sides are validated to belong to this Space — a tier or circle from another Space fails.
 *
 *   LINK    → initial sweep: grant every CURRENT active member of the tier (this replaces any
 *             backfill migration; a new link self-heals). Returns how many were granted and how
 *             many missed on a full circle so the surface can tell the operator.
 *   UNLINK  → revoke every row this tier granted (provenance rule; self-joins survive).
 *   RE-LINK → revoke from the OLD circle first, then sweep the new one.
 */
export async function setTierCircle(
  spaceId: string,
  tierId: string,
  circleId: string | null,
  actorProfileId: string,
): Promise<ActionResult<{ granted: number; full: number }>> {
  if (!actorProfileId) return fail('Sign in.')
  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')
  const caps = await getSpaceCapabilities(space, actorProfileId)
  if (!caps.canEditProfile) {
    return fail('You do not have permission to manage memberships for this space.')
  }

  try {
    // The tier must be THIS Space's tier (same-space validation, the ADR-824 precedent).
    const { data: tier } = await table('space_membership_tiers')
      .select('id, circle_id')
      .eq('id', tierId)
      .eq('space_id', spaceId)
      .maybeSingle()
    if (!tier) return fail('That membership tier does not belong to this space.')

    // ...and so must the circle (no cross-space grants, ever).
    if (circleId) {
      const { data: circle } = await table('circles')
        .select('id, space_id')
        .eq('id', circleId)
        .maybeSingle()
      if (!circle || circle.space_id !== spaceId) {
        return fail('That circle does not belong to this space.')
      }
    }

    const previousCircleId = (tier.circle_id as string | null) ?? null
    if (previousCircleId === circleId) return ok({ granted: 0, full: 0 }) // no change

    // UNLINK / RE-LINK: rows granted by this tier leave the old circle FIRST, so a re-link can
    // never leave a member holding both circles from one tier.
    if (previousCircleId) {
      const { error } = await table('memberships').delete().eq('granted_by_tier_id', tierId)
      if (error) return fail('Could not update the circle link. Try again.')
    }

    const { error: linkErr } = await table('space_membership_tiers')
      .update({ circle_id: circleId })
      .eq('id', tierId)
      .eq('space_id', spaceId)
    if (linkErr) return fail('Could not update the circle link. Try again.')
    if (!circleId) return ok({ granted: 0, full: 0 })

    // INITIAL SWEEP: every current ACTIVE member of the tier gets the circle now. Row by row so
    // one full-circle miss (or one bad row) never blocks the rest; misses are counted for the
    // operator, not thrown.
    const { data: members } = await table('space_memberships')
      .select('member_profile_id')
      .eq('space_id', spaceId)
      .eq('tier_id', tierId)
      .eq('status', 'active')
    let granted = 0
    let full = 0
    for (const m of members ?? []) {
      const res = await grantCircleRow(circleId, String(m.member_profile_id), tierId)
      if (res.granted) granted += 1
      else if (res.reason === 'circle_full') {
        full += 1
        await waitForPlace(circleId, String(m.member_profile_id), tierId)
      }
    }
    return ok({ granted, full })
  } catch (err) {
    console.error('[tier-circle] setTierCircle failed', err)
    return fail('Could not update the circle link. Try again.')
  }
}
