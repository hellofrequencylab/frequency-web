// The Quest — Expression Challenge completion (ADR-Quest completion model).
//
// Each Journey is capped by one Expression Challenge: a season_challenges row whose
// journey_id links it to the Journey. Completing it is REQUIRED to finish the Journey
// and pays on its own — done in person at a Circle earns Zaps (EXPRESSION_CIRCLE_ZAPS),
// posted solo online earns Gems (EXPRESSION_ONLINE_GEMS). Finishing it can immediately
// finish the Journey, so this calls tryCompleteJourney at the end.
//
// The existing challenge engine (lib/achievements.ts advanceChallenges) is COUNTER
// driven — it ticks criteria toward a target. An Expression Challenge is a single
// deliberate act, not a counter, so this marks it done directly (upserting
// challenge_progress to completed) rather than re-using the counter path. The reward
// + the journey-finish hook live here so the act is paid and the Journey can complete.
// Server-only (admin client); best-effort, never throws.

import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentSeason } from '@/lib/seasons'
import { awardZaps } from '@/lib/zaps'
import { QUEST } from '@/lib/gamification'
import { tryCompleteJourney, type CompleteJourneyResult } from '@/lib/quest/complete'
import { settleExpressionPurse } from '@/lib/quest/settle'

interface CompleteExpressionOpts {
  /** In person at a Circle ('circle') pays Zaps; posted solo online ('online') pays Gems. */
  mode: 'circle' | 'online'
  /** The Circle the Expression happened at (mode === 'circle'); recorded on the grant. */
  circleId?: string
}

interface CompleteExpressionResult {
  ok: boolean
  /** false when there is no active season or no Expression Challenge for the Journey.
   *  true with ok false when the challenge exists but the member is not enrolled in the Journey. */
  found: boolean
  zaps: number
  gems: number
  /** The journey-finish outcome this Expression may have unlocked. */
  journey?: CompleteJourneyResult
}

/** Claim-then-pay Gem grant (mirrors lib/journeys/grants.ts grantGemsOnce). */
async function grantGemsOnce(
  admin: ReturnType<typeof createAdminClient>,
  ruleKey: string,
  profileId: string,
  amount: number,
  label: string,
  metadata: Record<string, unknown>,
): Promise<boolean> {
  if (amount <= 0) return false
  const { error } = await admin
    .from('reward_grants')
    .insert({ rule_key: ruleKey, profile_id: profileId, reward_kind: 'gems', amount, detail: label })
  if (error) {
    if (error.code === '23505') return false // already granted / lost the race
    // 2026-09-05 (scan2 R3): a non-duplicate claim error used to read as "already granted". Nothing was
    // claimed or paid; log at error level so the forfeited Gems are visible, and let a retry re-pay.
    console.error('[expression.grantGemsOnce] reward_grants claim failed (not paid, retryable)', { ruleKey: ruleKey, error: error.message })
    return false
  }
  // The claim is the lock, but the GEMS must actually land. If the ledger insert fails,
  // release the claim so a retry can re-pay (else: claimed-but-unpaid permanently).
  const { error: txErr } = await admin.from('gem_transactions').insert({
    profile_id: profileId,
    action_type: 'expression_challenge',
    amount,
    metadata: { rule: ruleKey, label, ...metadata },
  })
  if (txErr) {
    await admin.from('reward_grants').delete().eq('rule_key', ruleKey).eq('profile_id', profileId)
    return false
  }
  return true
}

/**
 * Complete a Journey's Expression Challenge for a member, pay the by-mode reward, and
 * try to finish the Journey. Idempotent: re-completing only re-runs the journey-finish
 * check (already paid grants are not re-paid; an already-finished Journey is a no-op).
 */
export async function completeExpressionChallenge(
  profileId: string,
  journeyId: string,
  opts: CompleteExpressionOpts,
): Promise<CompleteExpressionResult> {
  try {
    const season = (await getCurrentSeason())?.season_number
    if (season == null) return { ok: false, found: false, zaps: 0, gems: 0 }

    const admin = createAdminClient()

    // Locate the Expression Challenge: the season_challenges row linked to this Journey.
    const { data: challenge } = await admin
      .from('season_challenges')
      .select('id')
      .eq('journey_id', journeyId)
      .eq('season', season)
      .maybeSingle()

    const challengeId = (challenge as { id: string } | null)?.id
    if (!challengeId) return { ok: false, found: false, zaps: 0, gems: 0 }

    // SCAN-767: the act is self-attested (ADR-287), but it is the capstone of a Journey the
    // member is ON. Nothing on this path read enrolment, so any member could tap "At a Circle"
    // on every seeded Expression Challenge and bank 50 Zaps per Journey they never started.
    // journey_enrollments is the one record both the solo and the Run enrol paths write and
    // leaving deletes (lib/journey-plans.ts adoptPlan / leavePlan, lib/journeys/runs.ts).
    // A completed enrollment still counts: re-running is idempotent further down.
    const { data: enrollment } = await admin
      .from('journey_enrollments')
      .select('id')
      .eq('profile_id', profileId)
      .eq('plan_id', journeyId)
      .limit(1)
      .maybeSingle()
    if (!enrollment) return { ok: false, found: true, zaps: 0, gems: 0 }

    // THE MARK AND THE PURSE, TOGETHER (round 4). Written as separate requests, an award that
    // failed after the mark left a finished challenge that could never be paid: every later
    // submit read "already done". settle_expression_purse marks and pays in one transaction
    // under a per-member lock, and pays whenever neither purse was ever claimed or paid, so a
    // retry repays an interrupted award once and two modes at once still pay one purse. It is a
    // proposed migration: when it is not installed the steps below run exactly as before.
    const settled = await settleExpressionPurse(admin, {
      profileId,
      challengeId,
      journeyId,
      season,
      mode: opts.mode,
      circleId: opts.circleId ?? null,
      zaps: QUEST.EXPRESSION_CIRCLE_ZAPS,
      gems: QUEST.EXPRESSION_ONLINE_GEMS,
    })
    if (settled.status === 'failed') {
      // Nothing was marked and nothing was paid. Say so, so the member can try again.
      return { ok: false, found: true, zaps: 0, gems: 0 }
    }
    if (settled.status === 'ok') {
      const journey = await tryCompleteJourney(profileId, journeyId)
      return { ok: true, found: true, zaps: settled.data.zaps, gems: settled.data.gems, journey }
    }

    // Mark the challenge done. Upsert on the (profile_id, challenge_id) unique key so a
    // re-run is a no-op on an already-completed row.
    const { data: existing } = await admin
      .from('challenge_progress')
      .select('id, completed_at')
      .eq('profile_id', profileId)
      .eq('challenge_id', challengeId)
      .maybeSingle()
    const wasDone = !!(existing as { completed_at: string | null } | null)?.completed_at

    // `fresh` is decided by the WRITE, never by the read above. Two submits at the same moment
    // both read "not done"; each mode claims its own reward key, so a Circle submit and an online
    // submit were both first and both paid. Only the write that actually changes the row is the
    // first: a conditional update on a row still open, or the insert that wins the unique
    // (profile_id, challenge_id) key. A failed write marks nothing and pays nothing.
    let fresh = false
    if (existing) {
      if (!wasDone) {
        const { data: marked } = await admin
          .from('challenge_progress')
          .update({ completed_at: new Date().toISOString() })
          .eq('id', (existing as { id: string }).id)
          .is('completed_at', null)
          .select('id')
        fresh = Array.isArray(marked) && marked.length > 0
      }
    } else {
      const { error: markErr } = await admin.from('challenge_progress').insert({
        profile_id: profileId,
        challenge_id: challengeId,
        completed_at: new Date().toISOString(),
      })
      fresh = !markErr
    }

    // Pay the act by mode — only on a FRESH completion, so re-runs never double-pay and one act
    // is never paid in both modes. Each purse also carries its own reward_grants claim.
    let zaps = 0
    let gems = 0
    if (fresh) {
      if (opts.mode === 'circle') {
        // Claim-then-pay (P0 — final-scan patch list): the unique (rule_key, profile_id)
        // reward_grants insert backs the fresh-write guard above; only the fresh claim pays,
        // mirroring the Gem path's grantGemsOnce.
        const circleKey = `expression.circle:${profileId}:${journeyId}:${season}`
        const { error: claimErr } = await admin
          .from('reward_grants')
          .insert({ rule_key: circleKey, profile_id: profileId, reward_kind: 'zaps', amount: QUEST.EXPRESSION_CIRCLE_ZAPS, detail: 'Expression Challenge' })
        if (!claimErr) {
          const res = await awardZaps(profileId, QUEST.EXPRESSION_CIRCLE_ZAPS, {
            actionType: 'expression_challenge',
            metadata: { journeyId, season, circleId: opts.circleId ?? null },
          })
          if (res.awarded) {
            zaps = res.amount
          } else {
            // Nothing was awarded — release the claim so a retry can pay.
            await admin.from('reward_grants').delete().eq('rule_key', circleKey).eq('profile_id', profileId)
          }
        } else if (claimErr.code !== '23505') {
          // 2026-09-05 (scan2 R3): `if (!claimErr)` alone read every claim error as "already paid". A
          // non-duplicate error is a failed write: nothing claimed, nothing paid, a re-submit re-pays.
          console.error('[completeExpressionChallenge] reward_grants claim failed (not paid, retryable)', { ruleKey: circleKey, error: claimErr.message })
        }
      } else {
        const granted = await grantGemsOnce(
          admin,
          `expression.online:${profileId}:${journeyId}:${season}`,
          profileId,
          QUEST.EXPRESSION_ONLINE_GEMS,
          'Expression Challenge',
          { journeyId, season },
        )
        gems = granted ? QUEST.EXPRESSION_ONLINE_GEMS : 0
      }
    }

    // Finishing the Expression can immediately finish the Journey (if the 14 distinct
    // practice days are also met). Always re-check.
    const journey = await tryCompleteJourney(profileId, journeyId)

    return { ok: true, found: true, zaps, gems, journey }
  } catch (err) {
    console.error('[completeExpressionChallenge]', err instanceof Error ? err.message : err)
    return { ok: false, found: false, zaps: 0, gems: 0 }
  }
}
