// The Quest: rewards that are settled in ONE database transaction (Path B, Programs, round 4).
//
// Three rewards used to be written as separate requests with nothing holding them together: the
// Expression Challenge purse (mark, claim, ledger), the Journey finish purse (claim, award) and
// the Trophy badge (read, insert). Each had a state it could not leave. The functions in
// supabase/migrations/20270402110100_quest_rewards_settle_once.sql do each one under a lock and
// in one transaction, so a failure rolls the whole reward back and a retry starts clean.
//
// That migration is a PROPOSAL and may not be applied yet. Every call here answers one of:
//   ok      the function ran; `data` says what it did
//   missing the function is not installed (or the answer is not in its shape): the caller keeps
//           its old path, exactly as before this file existed
//   failed  the function is installed and the call failed: nothing was written, a retry can pay
// Server-only: every caller passes the service-role client it already holds. Never throws.

import type { SupabaseClient } from '@supabase/supabase-js'

// The caller's own service-role handle is passed in: this module opens no client of its own.
type Admin = SupabaseClient
type RpcError = { code?: string; message?: string }
type Settled<T> = { status: 'ok'; data: T } | { status: 'missing' } | { status: 'failed' }

const NOT_INSTALLED = /could not find the function|function .* does not exist/i

async function call<T>(
  admin: Admin,
  fn: string,
  args: Record<string, unknown>,
  inShape: (data: unknown) => data is T,
): Promise<Settled<T>> {
  const client = admin as unknown as { rpc?: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: RpcError | null }> }
  if (typeof client.rpc !== 'function') return { status: 'missing' }
  try {
    // Called on the client, never through a detached alias (SupabaseClient.rpc reads `this`).
    const { data, error } = await client.rpc(fn, args)
    if (error) {
      if (error.code === 'PGRST202' || error.code === '42883' || NOT_INSTALLED.test(error.message ?? '')) return { status: 'missing' }
      console.error(`[quest.settle] ${fn} failed, nothing written`, error.message)
      return { status: 'failed' }
    }
    return inShape(data) ? { status: 'ok', data } : { status: 'missing' }
  } catch (err) {
    console.error(`[quest.settle] ${fn} threw, nothing written`, err instanceof Error ? err.message : err)
    return { status: 'failed' }
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

interface ExpressionPurse { marked: boolean; zaps: number; gems: number }

/** Mark the Expression Challenge done and pay its one purse, together. */
export function settleExpressionPurse(
  admin: Admin,
  input: { profileId: string; challengeId: string; journeyId: string; season: number; mode: 'circle' | 'online'; circleId: string | null; zaps: number; gems: number },
): Promise<Settled<ExpressionPurse>> {
  return call(
    admin,
    'settle_expression_purse',
    {
      _profile: input.profileId,
      _challenge: input.challengeId,
      _journey: input.journeyId,
      _season: input.season,
      _mode: input.mode,
      _circle: input.circleId,
      _zaps: input.zaps,
      _gems: input.gems,
    },
    (d): d is ExpressionPurse => isRecord(d) && typeof d.marked === 'boolean' && typeof d.zaps === 'number' && typeof d.gems === 'number',
  )
}

/** Pay the Journey finish Zap purse for a recorded completion: claim and Zaps together. */
export function settleJourneyFinishPurse(
  admin: Admin,
  input: { profileId: string; journeyId: string; season: number; amount: number; dailyCap: number | null; nominal: number },
): Promise<Settled<{ paid: boolean }>> {
  return call(
    admin,
    'settle_journey_finish_purse',
    {
      _profile: input.profileId,
      _journey: input.journeyId,
      _season: input.season,
      _amount: input.amount,
      _daily_cap: input.dailyCap,
      _nominal: input.nominal,
    },
    (d): d is { paid: boolean } => isRecord(d) && typeof d.paid === 'boolean',
  )
}

/** Grant a cosmetic the member does not hold yet. Two calls at once add one. */
function grantStoreItemOnce(admin: Admin, profileId: string, slug: string): Promise<Settled<{ granted: boolean }>> {
  return call(admin, 'grant_store_item_once', { _profile: profileId, _slug: slug }, (d): d is { granted: boolean } => isRecord(d) && typeof d.granted === 'boolean')
}

interface UnpaidClaimsRepair { finish: number; expression_zaps: number; expression_gems: number }

/**
 * Pay what one member claimed and was never paid: a claim row the old write order left with no
 * ledger row behind it (supabase/migrations/20270402110300_quest_unpaid_claims_repair.sql). The
 * database decides from the rows, under a lock, so repeating this pays nothing more.
 * `finishAmount` 0 means the finish purse is switched off; Expression claims are still repaired.
 */
export function repairUnpaidQuestClaims(
  admin: Admin,
  input: { profileId: string; finishAmount: number; dailyCap: number | null },
): Promise<Settled<UnpaidClaimsRepair>> {
  return call(
    admin,
    'repair_unpaid_quest_claims',
    { _profile: input.profileId, _finish_amount: input.finishAmount, _finish_daily_cap: input.dailyCap },
    (d): d is UnpaidClaimsRepair =>
      isRecord(d) && typeof d.finish === 'number' && typeof d.expression_zaps === 'number' && typeof d.expression_gems === 'number',
  )
}

/** Members the recovery pass should settle this season, at most `limit` (the database caps it at 200). */
export function questRecoveryCandidates(admin: Admin, season: number, limit: number): Promise<Settled<string[]>> {
  return call(
    admin,
    'quest_reward_recovery_candidates',
    { _season: season, _limit: limit },
    (d): d is string[] => Array.isArray(d) && d.every((v) => typeof v === 'string'),
  )
}

// The Trophy: a finished Journey mints its Pillar badge, and the Full Spectrum banner once all
// four are held. The slugs and the "dominant Pillar" rule repeat lib/awards/cosmetics.ts
// (grantJourneyBadgeOnCompletion), which stays the path when the function above is not installed.
const JOURNEY_BADGES: Record<string, string> = {
  mind: 'journey-badge-mind',
  body: 'journey-badge-body',
  spirit: 'journey-badge-spirit',
  expression: 'journey-badge-expression',
}
const FULL_SPECTRUM_BADGE = 'full-spectrum-banner'

async function badgeSlugForJourney(admin: Admin, journeyId: string): Promise<string | null> {
  const { data: items } = await admin.from('journey_plan_items').select('domain_id').eq('plan_id', journeyId)
  const rows = (items ?? []) as { domain_id: string | null }[]
  if (rows.length === 0) return null
  const { data: pillars } = await admin.from('pillars').select('id, slug')
  const slugById = new Map(((pillars ?? []) as { id: string; slug: string }[]).map((p) => [p.id, p.slug]))
  const tally = new Map<string, number>()
  for (const it of rows) {
    const slug = it.domain_id ? slugById.get(it.domain_id) : undefined
    if (slug) tally.set(slug, (tally.get(slug) ?? 0) + 1)
  }
  const top = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]
  return top ? JOURNEY_BADGES[top[0]] ?? null : null
}

/**
 * Settle the Trophy for one finished Journey. Safe to call any number of times and from any
 * number of requests: each cosmetic is held once. `missing` means the database function is not
 * installed, and the caller decides whether its old path is safe to use.
 */
export async function settleJourneyTrophy(
  admin: Admin,
  profileId: string,
  journeyId: string,
): Promise<{ status: 'ok' | 'missing' | 'failed'; badge: boolean; banner: boolean }> {
  const none = { badge: false, banner: false }
  try {
    const slug = await badgeSlugForJourney(admin, journeyId)
    if (!slug) {
      // No Pillar badge for this Journey. Still say whether the function is there.
      const probe = await grantStoreItemOnce(admin, profileId, '')
      return { status: probe.status, ...none }
    }
    const badge = await grantStoreItemOnce(admin, profileId, slug)
    if (badge.status !== 'ok') return { status: badge.status, ...none }

    const all = Object.values(JOURNEY_BADGES)
    const { data: items } = await admin.from('store_items').select('id, slug').in('slug', all)
    const ids = ((items ?? []) as { id: string }[]).map((i) => i.id)
    let banner = false
    if (ids.length >= all.length) {
      const { data: held } = await admin.from('store_redemptions').select('item_id').eq('profile_id', profileId).in('item_id', ids)
      const distinct = new Set(((held ?? []) as { item_id: string }[]).map((r) => r.item_id))
      if (distinct.size >= all.length) {
        const res = await grantStoreItemOnce(admin, profileId, FULL_SPECTRUM_BADGE)
        banner = res.status === 'ok' && res.data.granted
      }
    }
    return { status: 'ok', badge: badge.data.granted, banner }
  } catch (err) {
    console.error('[quest.settleJourneyTrophy]', err instanceof Error ? err.message : err)
    return { status: 'failed', ...none }
  }
}
