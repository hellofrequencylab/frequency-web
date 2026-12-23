// The Quest — Journey COMPLETION transaction (ADR-Quest completion model).
//
// When a member crosses the bar (14 distinct in-window practice days + the
// Expression Challenge), this writes the canonical completion record exactly once
// and grants the rewards: a Trophy (the journey_completions row itself) and +75 Zaps.
// Rank advances here — the after_zap_transaction trigger no longer touches
// current_season_rank, so the completion path owns it.
//
// NO GEMS ARE PAID FOR FINISHING A JOURNEY (LIVE-185). The v2 escalating per-Journey
// Gem ladder (initiate 25 / adept 50 / master 100) is RETIRED by ADR-305 and marked
// retired in docs/NAMING.md §Economy: recognition rides the Pillar Trophy and, on the
// third finish, the Certificate (which pays its own 100 Gems in grantCertificate below).
// This path paid the ladder anyway until LIVE-185, so a member could bank Gems that
// /the-quest and the help center never promised. Pinned by lib/quest/complete.test.ts.
//
// Everything is best-effort and idempotent: a redelivered or concurrent call never
// double-pays (the unique journey_completions row is the lock), and a failure never
// throws to the caller (a practice log / challenge completion must never break).
// Server-only (admin client = service_role, which bypasses prevent_economy_self_edit).

import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentSeason } from '@/lib/seasons'
import { awardZapsForAction, type ZapAction } from '@/lib/zaps'
import { awardGems } from '@/lib/gems'
import { higherRank, rankForCompletion, type SeasonRank } from '@/lib/season-ranks'
import { journeysFinishedThisSeason } from '@/lib/quest/completion-read'
import { evaluateJourneyCompletion } from '@/lib/quest/completion'
import { grantJourneyBadgeOnCompletion, grantStoreItem } from '@/lib/awards/cosmetics'
import { QUEST } from '@/lib/gamification'
import { celebrateInCircleFeed } from '@/lib/circles/social-fuel'
import { grantJourneyCompletionGems } from '@/lib/journeys/grants'
import { questRecoveryCandidates, repairUnpaidQuestClaims, settleJourneyFinishPurse, settleJourneyTrophy } from '@/lib/quest/settle'

export interface CompleteJourneyResult {
  completed: boolean
  alreadyDone?: boolean
  rank?: SeasonRank
  zaps?: number
  /** The Journey's own completion Gems newly paid on this finish (0 when already paid). */
  gems?: number
  /** The season capstone fired on this completion (3rd Journey → Master). */
  certificate?: boolean
}

/**
 * The season CAPSTONE (Rewards Economy v3, ADR-305 / REWARDS-ECONOMY.md §7): finishing the
 * THIRD Journey of a season (Master rank) grants, ONCE per member per season:
 *   · the 'certificate' achievement (a user_achievements row), and
 *   · the 'certificate-seal' cosmetic (grantStoreItem), and
 *   · 100 Gems (awardGems action_type 'certificate_bonus').
 * Idempotent via the reward_grants rule_key `certificate:{season}` (claim-then-pay): the
 * unique (rule_key, profile_id) insert is the lock; only a fresh claim grants. Best-effort:
 * the 'certificate' achievement row + 'certificate-seal' store item are seeded separately,
 * so a missing row here is a no-op (grantStoreItem returns false, the achievement insert is
 * skipped on a lookup miss) and NEVER throws. Returns true when the capstone newly fired.
 */
async function grantCertificate(
  admin: ReturnType<typeof createAdminClient>,
  profileId: string,
  season: number,
): Promise<boolean> {
  try {
    // Race-proof count + claim (BUG-8, migration 20260826000000): the SECURITY DEFINER RPC counts
    // the member's finished Journeys for the season AND inserts the certificate:{season} reward_grants
    // lock under one advisory lock, so two concurrent completions can't both observe a stale count.
    // Returns true ONLY for the call that wins the claim (>= 3 finished and not already granted), so
    // the one-time side effects below run exactly once. The RPC isn't in the generated types yet, so
    // it's called through the untyped surface (repo convention, see lib/traits/refresh.ts).
    const { data: won, error } = await (admin as unknown as {
      rpc: (
        fn: string,
        args: Record<string, unknown>,
      ) => Promise<{ data: boolean | null; error: { message: string } | null }>
    }).rpc('claim_season_certificate', { p_profile_id: profileId, p_season: season })
    if (error || !won) return false // below the bar, already granted, or lost the race

    // The 'certificate' achievement (seeded separately — skip cleanly if absent).
    const { data: ach } = await admin
      .from('achievements')
      .select('id')
      .eq('slug', 'certificate')
      .maybeSingle()
    const achId = (ach as { id: string } | null)?.id
    if (achId) {
      await admin
        .from('user_achievements')
        .upsert(
          { profile_id: profileId, achievement_id: achId },
          { onConflict: 'profile_id,achievement_id', ignoreDuplicates: true },
        )
    }

    // The unique 'certificate-seal' cosmetic (no-op if the store item isn't seeded yet).
    await grantStoreItem(profileId, 'certificate-seal')

    // 100 Gems — the capstone purse (no extra Zaps; §7).
    await awardGems(profileId, 'certificate_bonus', 100, { rule: `certificate:${season}`, season })

    return true
  } catch (err) {
    console.error('[grantCertificate]', err instanceof Error ? err.message : err)
    return false
  }
}

/** Claim-then-pay Zap grant (mirrors lib/rewards/creation.ts): the unique
 *  (rule_key, profile_id) reward_grants insert is the lock; only a fresh claim writes the zap
 *  ledger, so a redelivered/concurrent completion never double-pays. Because the claim is
 *  DECOUPLED from the journey_completions lock, a crash AFTER the completion row lands but
 *  BEFORE the award is recoverable — a later call re-claims and pays (C5). `amount` is the
 *  nominal purse recorded on the grant row; the authoritative value lands in zap_transactions
 *  via awardZapsForAction, which reads the live zap_config. */
async function grantZapsOnce(
  admin: ReturnType<typeof createAdminClient>,
  ruleKey: string,
  profileId: string,
  action: ZapAction,
  amount: number,
  label: string,
): Promise<boolean> {
  if (amount <= 0) return false
  const { error } = await admin
    .from('reward_grants')
    .insert({ rule_key: ruleKey, profile_id: profileId, reward_kind: 'zaps', amount, detail: label })
  if (error) return false // already granted / lost the race
  // The claim is the lock, but the ZAPS must actually land. If the award fails (a transient
  // ledger error, or an inactive zap_config row → awarded:false), release the claim so a retry
  // can re-pay — otherwise the lock is permanent and the purse is never credited (claimed-but-unpaid).
  const res = await awardZapsForAction(profileId, action)
  if (!res.awarded) {
    await admin.from('reward_grants').delete().eq('rule_key', ruleKey).eq('profile_id', profileId)
    return false
  }
  return true
}

/** The live finish purse: amount, daily cap and whether it is switched on, read from zap_config
 *  the way awardZapsForAction reads them. No row means the default purse, switched on. */
async function readFinishPurseConfig(
  admin: ReturnType<typeof createAdminClient>,
): Promise<{ active: boolean; amount: number; dailyCap: number | null }> {
  const { data: cfg } = await admin
    .from('zap_config')
    .select('zaps_amount, daily_cap, is_active')
    .eq('action_type', 'journey_finished')
    .maybeSingle()
  const config = cfg as { zaps_amount: number | null; daily_cap: number | null; is_active: boolean | null } | null
  const amount = Math.floor(Number(config?.zaps_amount ?? QUEST.JOURNEY_FINISH_ZAPS))
  return { active: config?.is_active !== false, amount: Number.isFinite(amount) ? amount : 0, dailyCap: config?.daily_cap ?? null }
}

/**
 * The finish purse, claim and Zaps in ONE transaction when settle_journey_finish_purse is
 * installed (round 4): a request that stops part way writes neither, so the next call pays, and
 * two calls at once pay one. The amount and the daily cap are the live zap_config values, read
 * the way awardZapsForAction reads them. Not installed: the claim-then-pay above, as before.
 */
async function payFinishPurse(
  admin: ReturnType<typeof createAdminClient>,
  ruleKey: string,
  profileId: string,
  journeyId: string,
  season: number,
): Promise<boolean> {
  const config = await readFinishPurseConfig(admin)
  if (!config.active) return false // switched off: pays nothing, claims nothing
  {
    const settled = await settleJourneyFinishPurse(admin, {
      profileId,
      journeyId,
      season,
      amount: config.amount,
      dailyCap: config.dailyCap,
      nominal: QUEST.JOURNEY_FINISH_ZAPS,
    })
    if (settled.status === 'ok') return settled.data.paid
    if (settled.status === 'failed') return false
  }
  return grantZapsOnce(admin, ruleKey, profileId, 'journey_finished', QUEST.JOURNEY_FINISH_ZAPS, 'Journey finished')
}

/**
 * Rank = journeys finished this season. Advance the member's current rank and bump the monotonic
 * lifetime peak. Service-role bypasses prevent_economy_self_edit, so a plain profiles update is
 * allowed. Safe to repeat: it only ever raises.
 */
async function raiseSeasonRank(
  admin: ReturnType<typeof createAdminClient>,
  profileId: string,
): Promise<{ newRank: SeasonRank; currentSeason: SeasonRank; raisedSeason: SeasonRank }> {
  const count = await journeysFinishedThisSeason(profileId)
  const newRank = rankForCompletion(count)

  const { data: profile } = await admin
    .from('profiles')
    .select('current_season_rank, lifetime_rank')
    .eq('id', profileId)
    .maybeSingle()
  const prof = profile as { current_season_rank: SeasonRank | null; lifetime_rank: SeasonRank | null } | null
  const currentSeason = prof?.current_season_rank ?? 'ghost'
  const currentLifetime = prof?.lifetime_rank ?? 'ghost'

  // NON-LOWERING write: the season-finished count is read non-atomically, so a
  // concurrent completion can momentarily observe a STALE (lower) count and compute a
  // lower rank than one already written. Only ever RAISE current_season_rank — never
  // overwrite a higher rank with a lower one. lifetime_rank is already the monotonic
  // peak via higherRank. Skip the write entirely when neither would change.
  const raisedSeason = higherRank(currentSeason, newRank)
  const raisedLifetime = higherRank(currentLifetime, newRank)
  if (raisedSeason !== currentSeason || raisedLifetime !== currentLifetime) {
    await admin
      .from('profiles')
      .update({ current_season_rank: raisedSeason, lifetime_rank: raisedLifetime })
      .eq('id', profileId)
  }
  return { newRank, currentSeason, raisedSeason }
}

/**
 * Finish the rewards of a completion that is ALREADY recorded. This is the retry and the recovery
 * step: it never writes a completion, and every part of it is safe to repeat and safe beside a
 * sibling request, so it finishes exactly what the first request left undone.
 */
async function settleRecordedCompletion(
  admin: ReturnType<typeof createAdminClient>,
  profileId: string,
  journeyId: string,
  season: number,
): Promise<CompleteJourneyResult> {
  const zapPurseKey = `journey.finish.zaps:${profileId}:${journeyId}:${season}`
  const pursePaidNow = await payFinishPurse(admin, zapPurseKey, profileId, journeyId, season)
  // The Trophy badge of a completion that stopped before it (round 4). grant_store_item_once
  // holds each cosmetic once under a lock, so this is safe on every retry and beside a
  // sibling request. When that function is not installed the badge is NOT repeated here:
  // store_redemptions has no unique key, so the old read-then-insert could add a second copy.
  await settleJourneyTrophy(admin, profileId, journeyId)
  // A purse that was still unpaid means the call that wrote the completion row stopped before
  // it reached its rewards. The purse is paid before the rank is settled and before the
  // Journey's own Gems and the Certificate, so finish those here too: without this the member
  // keeps a completion with a lower rank and no Gems until they finish another Journey. Each
  // step is safe to repeat (the rank only rises; the Gems and the Certificate carry their own
  // one-time claim), so a sibling request still in flight cannot be paid twice.
  // The result reports what THIS call paid, so the request that lands a reward can say so.
  if (pursePaidNow) {
    await raiseSeasonRank(admin, profileId)
    const gems = await grantJourneyCompletionGems(profileId, journeyId)
    const certificate = await grantCertificate(admin, profileId, season)
    return { completed: false, alreadyDone: true, zaps: QUEST.JOURNEY_FINISH_ZAPS, gems, certificate }
  }
  return { completed: false, alreadyDone: true }
}

/**
 * The recovery pass for one member: settle every completion they have recorded this season, then
 * pay anything they claimed and were never paid. A completion whose request stopped before its
 * purse or its Trophy is finished here, once. A claim the old write order left with no ledger row
 * behind it (Journey finish purse or Expression purse) is paid here, once, when
 * repair_unpaid_quest_claims is installed; without it such a claim still reads as paid.
 * Returns how many rewards were paid on this pass. Never throws. Scheduled through
 * lib/quest/recovery.ts; a later practice log reaches the settle step through tryCompleteJourney.
 */
export async function recoverJourneyRewards(profileId: string): Promise<number> {
  try {
    const season = (await getCurrentSeason())?.season_number
    if (season == null) return 0
    const admin = createAdminClient()
    const { data } = await admin.from('journey_completions').select('journey_id').eq('profile_id', profileId).eq('season', season)
    let repaired = 0
    for (const row of (data ?? []) as { journey_id: string }[]) {
      const res = await settleRecordedCompletion(admin, profileId, row.journey_id, season)
      if (res.zaps) repaired += 1
    }
    const purse = await readFinishPurseConfig(admin)
    const unpaid = await repairUnpaidQuestClaims(admin, {
      profileId,
      finishAmount: purse.active ? purse.amount : 0,
      dailyCap: purse.dailyCap,
    })
    if (unpaid.status === 'ok') repaired += unpaid.data.finish + unpaid.data.expression_zaps + unpaid.data.expression_gems
    return repaired
  } catch (err) {
    console.error('[recoverJourneyRewards]', err instanceof Error ? err.message : err)
    return 0
  }
}

/** A completion or claim younger than this may belong to a request that is still paying. */
const RECOVERY_WAIT_MINUTES = 10

/**
 * Who the scheduled recovery pass should settle (lib/quest/recovery.ts), at most `limit` members.
 * Reads only. `function`: quest_reward_recovery_candidates answered (migration 20270402110300).
 * `scan`: that function is not installed, so this season's newest completions with no finish
 * purse claim after the wait are used instead. `none`: no season, or the function failed, or the
 * read threw; the caller does nothing and the next run asks again.
 */
export async function listRewardRecoveryMembers(
  limit: number,
  nowMs: number = Date.now(),
): Promise<{ source: 'function' | 'scan' | 'none'; members: string[] }> {
  try {
    const season = (await getCurrentSeason())?.season_number
    if (season == null) return { source: 'none', members: [] }
    const admin = createAdminClient()
    const asked = await questRecoveryCandidates(admin, season, limit)
    if (asked.status === 'failed') return { source: 'none', members: [] }
    if (asked.status === 'ok') return { source: 'function', members: asked.data }

    const before = new Date(nowMs - RECOVERY_WAIT_MINUTES * 60_000).toISOString()
    const { data } = await admin
      .from('journey_completions')
      .select('profile_id, journey_id')
      .eq('season', season)
      .lte('completed_at', before)
      .order('completed_at', { ascending: false })
      .limit(limit * 4)
    const rows = (data ?? []) as { profile_id: string; journey_id: string }[]
    if (rows.length === 0) return { source: 'scan', members: [] }
    const keyOf = (r: { profile_id: string; journey_id: string }) => `journey.finish.zaps:${r.profile_id}:${r.journey_id}:${season}`
    const { data: claims, error } = await admin.from('reward_grants').select('rule_key').in('rule_key', rows.map(keyOf))
    if (error) return { source: 'scan', members: [] } // cannot tell who is claimed: look at nobody this run
    const claimed = new Set(((claims ?? []) as { rule_key: string }[]).map((c) => c.rule_key))
    return { source: 'scan', members: [...new Set(rows.filter((r) => !claimed.has(keyOf(r))).map((r) => r.profile_id))].slice(0, limit) }
  } catch (err) {
    console.error('[listRewardRecoveryMembers]', err instanceof Error ? err.message : err)
    return { source: 'none', members: [] }
  }
}

/**
 * Try to complete a Journey for a member. Re-checks eligibility, writes the
 * journey_completions row exactly once, advances rank, and pays the Zap purse +
 * the Trophy on a GENUINELY fresh completion only. Never throws.
 */
export async function tryCompleteJourney(
  profileId: string,
  journeyId: string,
): Promise<CompleteJourneyResult> {
  try {
    const season = (await getCurrentSeason())?.season_number
    if (season == null) return { completed: false }

    const eligibility = await evaluateJourneyCompletion(profileId, journeyId, season)
    if (!eligibility.finished) return { completed: false }

    const admin = createAdminClient()

    // The +75 Zap purse rides its OWN reward_grants claim (below), decoupled from the
    // journey_completions lock — a crash after the completion row but before the award is
    // recoverable on any later call. rule_key is per (member, journey, season) (C5).
    const zapPurseKey = `journey.finish.zaps:${profileId}:${journeyId}:${season}`

    // The Trophy + the lock. Insert the canonical completion row; the unique
    // (profile_id, journey_id, season) constraint makes a redelivery a no-op. Only a
    // row we actually inserted (returned id) is a fresh completion worth paying.
    const { data: inserted, error: insertErr } = await admin
      .from('journey_completions')
      .upsert(
        { profile_id: profileId, journey_id: journeyId, season },
        { onConflict: 'profile_id,journey_id,season', ignoreDuplicates: true },
      )
      .select('id')

    if (insertErr) {
      console.error('[tryCompleteJourney] insert', insertErr.message)
      return { completed: false }
    }
    // Stamp the enrollment(s) complete — on BOTH branches, before the alreadyDone return.
    // journey_enrollments.completed_at was read in four places (progress, drip-sends, meter
    // usage, the prompt cron) but written by nothing, so enrollments lived forever and the
    // daily next-step nudge never stopped. Stamping here also covers the re-take: a member who
    // finished solo and later joins a Run of the same plan in the same season lands in the
    // alreadyDone branch, and their FRESH run enrollment still needs the stamp or On Air pins
    // the final week forever (getCurrentLeg releases only when every enrollment is stamped).
    // Best-effort: a stamp failure never blocks the completion.
    await admin
      .from('journey_enrollments')
      .update({ completed_at: new Date().toISOString() })
      .eq('profile_id', profileId)
      .eq('plan_id', journeyId)
      .is('completed_at', null)
      .then(({ error: stampErr }) => {
        if (stampErr) console.error('[tryCompleteJourney] completed_at stamp', stampErr.message)
      })

    // Retire the journey-sourced practice rows — on BOTH branches, like the stamp above. A
    // RE-TAKER (finished solo earlier this season, then finished a Run of the same plan)
    // lands in the alreadyDone branch with fresh journey rows from the re-enroll; without
    // the retire here those rows leak active forever, and the reconcile can never repair
    // them (the stamp resolves every enrollment, so getCurrentLeg drops the plan before its
    // per-plan sync runs). Their SELF-adopted rows are untouched. Dynamic import
    // (practices.ts reaches this module dynamically; a static edge here would cycle).
    try {
      const { retireJourneyPracticeRows } = await import('@/lib/practices')
      await retireJourneyPracticeRows(profileId, journeyId, 'completed')
    } catch {
      // repairable by leave / plan delete; never blocks the completion
    }

    // ignoreDuplicates → zero rows returned when the completion already existed. The Trophy +
    // lock are in place, but the ORIGINAL call may have crashed after the row landed and before
    // the +75 Zap purse was paid (C5). The purse carries its own reward_grants claim, so
    // re-attempt it here: it re-pays a claimed-but-unlanded purse and is a cheap unique-conflict
    // no-op once already paid. The OTHER finish rewards stay gated on the fresh insert below.
    if (!inserted || inserted.length === 0) {
      return settleRecordedCompletion(admin, profileId, journeyId, season)
    }

    // Rank = journeys finished this season (now includes this one).
    const { newRank, currentSeason, raisedSeason } = await raiseSeasonRank(admin, profileId)

    // +75 Zaps (the finish purse). Claim-then-pay through reward_grants (C5) so the purse
    // survives a redelivery/crash between the completion row and the award. Reads the live
    // amount from zap_config; the grant row records the canonical purse for the Vault log.
    await payFinishPurse(admin, zapPurseKey, profileId, journeyId, season)

    // The Journey's own completion Gems (LIVE-2367): the number its author set and its card
    // promises, paid once per member per Journey (its own reward_grants claim, so a re-take in a
    // later season never pays twice). Best-effort, never blocks the completion.
    const gems = await grantJourneyCompletionGems(profileId, journeyId)

    // The Trophy cosmetic: finishing a Journey mints its Pillar (Mind/Body/Spirit) badge
    // (REWARDS-ECONOMY.md §7), and the Full Spectrum banner once all four are held.
    // Idempotent + best-effort — granted directly here so the Trophy lands with the finish.
    // Through the locked grant when it is installed, so this and a recovering retry hold one.
    const trophy = await settleJourneyTrophy(admin, profileId, journeyId)
    if (trophy.status === 'missing') await grantJourneyBadgeOnCompletion(profileId, journeyId).catch(() => false)

    // The Certificate (season capstone): finishing the THIRD Journey this season = Master. Granted
    // race-proof by the claim_season_certificate RPC (migration 20260826000000, BUG-8): it counts the
    // member's finished Journeys AND claims the certificate:{season} lock under one advisory lock, so
    // two concurrent completions can never both read a stale count < 3. Called on EVERY completion;
    // the RPC returns false below the 3-Journey bar, so no separate pre-count read is needed here.
    const certificate = await grantCertificate(admin, profileId, season)

    // Social fuel (Resonance Engine Phase 5 · ADR-386): fire the milestone into the member's
    // CIRCLE feeds as peer recognition (crowd-in), not a private modal. Best-effort + swallowed:
    // a missed shoutout never affects the completion. Master-rank gets its own line when this
    // finish newly raised them to Master; otherwise the Journey-finished celebration.
    void (async () => {
      try {
        const { data: who } = await admin.from('profiles').select('handle').eq('id', profileId).maybeSingle()
        const handle = (who as { handle: string | null } | null)?.handle
        if (!handle) return
        const { data: jr } = await admin.from('journey_plans').select('title').eq('id', journeyId).maybeSingle()
        const detail = (jr as { title: string | null } | null)?.title ?? null
        const becameMaster = newRank === 'master' && raisedSeason === 'master' && currentSeason !== 'master'
        await celebrateInCircleFeed(profileId, {
          handle,
          kind: becameMaster ? 'master_rank' : 'journey_finished',
          detail: becameMaster ? null : detail,
        })
      } catch {
        /* a missed celebration never breaks the completion */
      }
    })()

    return { completed: true, rank: newRank, zaps: QUEST.JOURNEY_FINISH_ZAPS, gems, certificate }
  } catch (err) {
    console.error('[tryCompleteJourney]', err instanceof Error ? err.message : err)
    return { completed: false }
  }
}
