// SEEDED SPACE CLAIM spine. SERVER-ONLY.
//
// A seeded (demo) Space is materialized owned by the operator who seeded it (the business seeder's
// applyIntake sets owner_profile_id to the operator). This mints a one-time claim token so the operator
// can hand the Space to its real owner with a link: the claimer opens /spaces/claim/<token>, signs in,
// and ownership transfers to them (owner column flips, they are seated as an 'admin' member, the token
// is consumed). Mirrors the Classifieds/Housing listing claim spine (lib/listing-seeder/claim.ts):
//   • token = randomBytes(24).base64url,
//   • the transfer is a COMPARE-AND-SET filtered on the live token + unclaimed, so a race lets exactly
//     one claimer win and a used/guessed token reveals nothing.
//
// The claim_token / claimed_by / claimed_at columns are not in database.types yet, so this reaches them
// through a narrow untyped handle (repo convention, ADR-246), exactly like lib/listing-seeder/claim.ts.

import { cache } from 'react'
import { randomBytes } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { addSpaceMember, removeSpaceMember } from '@/lib/spaces/membership'
import { syncCrewSpaceEntitlements } from '@/lib/pricing/crew-space-sync'

/** SEC-082: the preferences key a re-seed holds while it writes (lib/spaces/seed-lease.ts). A claim
 *  waits for it: claimSpace's compare-and-set only matches when it is absent or past. */
export const SEED_LEASE_KEY = 'seedLeaseUntil'

/** PostgREST filter: no live seed lease on the row at `nowIso`. */
export function noLiveSeedLease(nowIso: string): string {
  return `preferences->>${SEED_LEASE_KEY}.is.null,preferences->>${SEED_LEASE_KEY}.lt."${nowIso}"`
}

/** A url-safe, hard-to-guess one-time claim secret. PURE. */
export function mintClaimToken(): string {
  return randomBytes(24).toString('base64url')
}

// ── Untyped handle (the claim_* columns are not in database.types yet) ──────────
interface ClaimQuery {
  select: (cols: string) => ClaimQuery
  update: (patch: Record<string, unknown>) => ClaimQuery
  eq: (col: string, val: unknown) => ClaimQuery
  is: (col: string, val: null) => ClaimQuery
  or: (filters: string) => ClaimQuery
  maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: unknown }>
}
function spacesTable(): ClaimQuery {
  return (createAdminClient() as unknown as { from: (t: string) => ClaimQuery }).from('spaces')
}

/**
 * Mint + stamp a claim token onto a seeded Space (called by the business seeder right after it
 * materializes the Space). Bound to (id, unclaimed), so a token is only ever attached to an unclaimed
 * Space. Returns the token, or null on failure. authz-ok: scoped to (id, unclaimed), only ever run
 * behind the admin publish path.
 */
export async function mintSpaceClaimToken(spaceId: string): Promise<string | null> {
  // 🔴 IDEMPOTENT ON PURPOSE. This used to overwrite `claim_token` unconditionally, bound only to
  // (id, unclaimed). approveBusinessImport explicitly permits re-running on an already-applied
  // intake and calls this again on that path — so re-approving an intake silently ROTATED the token
  // and killed every claim link already emailed to the real business owner. The owner gets a 404 on
  // a link we sent them, we hear nothing, and the outreach is simply lost.
  //
  // Return the live token when one exists. A token is only ever replaced deliberately, by a rotate
  // path, never as a side effect of an operator re-running an import.
  const existing = await getSpaceClaimToken(spaceId)
  if (existing) return existing

  const token = mintClaimToken()
  try {
    const { data, error } = await spacesTable()
      .update({ claim_token: token })
      // Compare-and-set on `claim_token is null` as well as (id, unclaimed): two concurrent
      // approvals would otherwise both pass the read above and the second would clobber the first.
      // No match means someone else won the race, so read theirs back rather than returning ours —
      // returning a token that is not in the row is how a dead link gets emailed.
      .eq('id', spaceId)
      .is('claimed_at', null)
      .is('claim_token', null)
      .select('id')
      .maybeSingle()
    if (error) return null
    if (!data?.id) return await getSpaceClaimToken(spaceId)
    return token
  } catch {
    return null
  }
}

/**
 * Whether the Space's real owner has claimed it (`claimed_at` stamped). The Business Seeder asks before
 * a re-apply: once an owner has claimed a seeded Space it is theirs, and a staff re-seed must never
 * overwrite what they wrote. FAIL-CLOSED: a read that errors or finds no row answers "claimed", so a
 * database hiccup can only ever withhold a re-seed, never clobber an owner's edits.
 */
export async function isSpaceClaimed(spaceId: string): Promise<boolean> {
  try {
    const { data, error } = await spacesTable().select('claimed_at').eq('id', spaceId).maybeSingle()
    if (error || !data) return true
    return !!(data as { claimed_at?: string | null }).claimed_at
  } catch {
    return true
  }
}

/**
 * The still-live claim token for a Space, or null when claimed / never minted. Reads the secret
 * directly, so the CALLER must gate this to platform staff before surfacing it (it builds the shareable
 * claim link an operator sends the real owner).
 */
export async function getSpaceClaimToken(spaceId: string): Promise<string | null> {
  try {
    const { data } = await spacesTable()
      .select('claim_token, claimed_at')
      .eq('id', spaceId)
      .maybeSingle()
    const row = data as { claim_token?: string | null; claimed_at?: string | null } | null
    if (!row || row.claimed_at) return null
    return row.claim_token ?? null
  } catch {
    return null
  }
}

/**
 * Of the given Space ids, the ones that are SEEDED AND STILL UNCLAIMED (a live claim token, no
 * claimed_at). The operator who seeded them owns them only as a placeholder until the real owner
 * claims, so the My Frequency menu leaves them out (owner ruling 2026-10-06: "keep them linked to
 * me, I just don't want to see them on the left menu"). Returns ids only, never the token.
 * FAIL-SAFE to an empty set, which shows everything, the pre-existing behavior.
 */
export async function listUnclaimedSeededSpaceIds(spaceIds: string[]): Promise<Set<string>> {
  const out = new Set<string>()
  if (spaceIds.length === 0) return out
  try {
    const q = spacesTable() as unknown as {
      select: (c: string) => {
        in: (col: string, v: string[]) => {
          not: (col: string, op: string, v: null) => {
            is: (col: string, v: null) => Promise<{ data: { id: string }[] | null; error: unknown }>
          }
        }
      }
    }
    const { data, error } = await q
      .select('id')
      .in('id', spaceIds)
      .not('claim_token', 'is', null)
      .is('claimed_at', null)
    if (error || !data) return out
    for (const row of data) out.add(row.id)
  } catch {
    // fall through: show everything
  }
  return out
}

/** A resolved, still-claimable Space behind a token (what the claim page renders). */
interface ResolvedSpaceClaim {
  spaceId: string
  slug: string
  name: string
}

/**
 * Resolve a claim token to its Space. Returns null when the token is unknown, already consumed (nulled),
 * or the Space is already claimed, so a used/guessed token reveals nothing. Reads only.
 */
export async function resolveSpaceClaim(token: string): Promise<ResolvedSpaceClaim | null> {
  if (!token || token.length < 8) return null
  try {
    const { data } = await spacesTable()
      .select('id, slug, name, claimed_at')
      .eq('claim_token', token)
      .maybeSingle()
    if (!data?.id) return null
    if ((data.claimed_at as string | null) ?? null) return null // already claimed
    return { spaceId: data.id as string, slug: (data.slug as string) ?? '', name: (data.name as string) ?? '' }
  } catch {
    return null
  }
}

/** The outcome of a successful claim. */
interface ClaimedSpace {
  spaceId: string
  slug: string
}

/**
 * A resolved claim token REGARDLESS of claimed state, for the claim page's "already claimed" handling.
 * Unlike resolveSpaceClaim (which hides a consumed token), this still finds the Space so the page can
 * redirect the owner who re-opens their used link back to their Space instead of 404ing them. Returns
 * null only when the token maps to no Space at all. Reads only.
 */
interface ResolvedSpaceClaimAny extends ResolvedSpaceClaim {
  claimed: boolean
  ownerProfileId: string | null
}
// REQUEST-CACHED: the claim page resolves the same token TWICE per request — once in
// generateMetadata (to author the share card) and once in the page body. Without this that is two
// round trips for one render, on the page a business owner lands on from an email. React's cache()
// dedupes within a single request only, so nothing is shared between visitors or between tokens.
export const resolveSpaceClaimAny = cache(async function resolveSpaceClaimAny(
  token: string,
): Promise<ResolvedSpaceClaimAny | null> {
  if (!token || token.length < 8) return null
  try {
    const { data } = await spacesTable()
      .select('id, slug, name, claimed_at, owner_profile_id')
      .eq('claim_token', token)
      .maybeSingle()
    if (!data?.id) return null
    return {
      spaceId: data.id as string,
      slug: (data.slug as string) ?? '',
      name: (data.name as string) ?? '',
      claimed: ((data.claimed_at as string | null) ?? null) != null,
      ownerProfileId: (data.owner_profile_id as string | null) ?? null,
    }
  } catch {
    return null
  }
})

/**
 * LIVE-3890: hand a just-claimed Space's listed (found) events to its new owner. Only events this Space
 * hosts that were listed for claim (claim_token set) and are still hostless, unclaimed and not removed.
 * Mirrors claimEvent's write (host_id + claimed_at, token kept). Never throws.
 */
export async function claimSpaceListedEvents(
  spaceId: string,
  profileId: string,
  claimedAtIso: string,
): Promise<void> {
  if (!spaceId || !profileId) return
  try {
    await (createAdminClient() as unknown as { from: (t: string) => EventsClaimQuery })
      .from('events')
      .update({ host_id: profileId, claimed_at: claimedAtIso })
      .eq('host_space_id', spaceId)
      .not('claim_token', 'is', null)
      .is('host_id', null)
      .is('claimed_at', null)
      .is('removed_at', null)
  } catch {
    // Best-effort: the Space claim already stands; the owner can still claim each event by its link.
  }
}
interface EventsClaimQuery extends PromiseLike<{ error: unknown }> {
  update: (patch: Record<string, unknown>) => EventsClaimQuery
  eq: (col: string, val: unknown) => EventsClaimQuery
  not: (col: string, op: string, val: null) => EventsClaimQuery
  is: (col: string, val: null) => EventsClaimQuery
}

/**
 * Claim a seeded Space: transfer ownership to `profileId`. A COMPARE-AND-SET filtered on (token,
 * unclaimed) so it only succeeds when the Space is still unclaimed and a race lets exactly one claimer
 * win. On success the owner column flips to the claimer and claimed_by/claimed_at stamp; then the claimer
 * is seated as an 'admin' member so their owner role is consistent across the owner column AND the
 * per-Space role ladder (matching transferSpaceOwnership). The token is KEPT (not nulled): claimed_at is
 * the consumed marker (the CAS filters on it), and keeping the token lets the owner who re-opens their
 * used link be redirected back to their Space (resolveSpaceClaimAny) instead of hitting a 404. Returns
 * the claimed Space, or null when the token is unknown / already used. authz-ok: bound to the claim
 * token; the caller (the claim page action) requires the claimer be signed in.
 */
export async function claimSpace(token: string, profileId: string): Promise<ClaimedSpace | null> {
  if (!token || !profileId) return null
  const nowIso = new Date().toISOString()
  try {
    // Read the PRIOR owner (the platform staffer who seeded the Space) before the transfer, scoped to the
    // still-unclaimed token, so we can revoke their seeded admin seat after a successful hand-off.
    const { data: pre } = await spacesTable()
      .select('owner_profile_id')
      .eq('claim_token', token)
      .is('claimed_at', null)
      .maybeSingle()
    const priorOwnerId = (pre?.owner_profile_id as string | null) ?? null

    const { data, error } = await spacesTable()
      .update({ owner_profile_id: profileId, claimed_by: profileId, claimed_at: nowIso })
      .eq('claim_token', token)
      .is('claimed_at', null)
      // SEC-082: never while a re-seed holds the Space, so the seed cannot overwrite a fresh claim.
      .or(noLiveSeedLease(nowIso))
      .select('id, slug')
      .maybeSingle()
    if (error || !data?.id) return null
    const spaceId = data.id as string
    // Seat the claimer as an admin member (upsert on (space_id, profile_id)), so the owner role reads
    // consistently through getSpaceCapabilities. Best-effort: the owner column already transferred.
    await addSpaceMember({ spaceId, profileId, role: 'admin', status: 'active' })
    // LIVE-3890: the events we listed for this business come with the Space. A found event is moved
    // into the organizer's Space (host_space_id) before the claim email goes out, but claiming the
    // Space used to leave every one of those events hostless, so the new owner could not edit or
    // cancel them and each still showed "the organizer hasn't claimed this listing yet". Same
    // compare-and-set as claimEvent: only rows still unclaimed and hostless move. Best-effort.
    await claimSpaceListedEvents(spaceId, profileId, nowIso)
    // Complete the hand-off: revoke the seeder/operator's seeded admin membership. Without this the staffer
    // who seeded the Space keeps a durable active `admin` space_members row (full canManageMembers /
    // canEditProfile) on the customer's Space even after they claim it. Skip when the prior owner is the
    // claimer (idempotent re-claim safety) or unknown. Best-effort — the ownership transfer already stands.
    if (priorOwnerId && priorOwnerId !== profileId) {
      await removeSpaceMember(spaceId, priorOwnerId)
    }
    // The Crew Space tools follow the new owner (LIVE-2901): a claimer who pays for Crew gets them, and
    // the seeder's grant, if any, is cleared. A no-op while CREW_SPACE_TOOLS is off; never throws.
    await syncCrewSpaceEntitlements(profileId)
    return { spaceId, slug: (data.slug as string) ?? '' }
  } catch {
    return null
  }
}
