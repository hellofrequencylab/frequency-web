'use server'

// Journeys v2 — the lesson player's complete action (ADR-252, J1b). Records a lesson check-off
// (member-owned via journey_lesson_progress) and computes which milestone rewards just
// unlocked (phase/journey complete) so the player can celebrate. The actual Gem/trophy grants
// for those events wire in J3; the events flow is in place now.

import { orderWaitingOn, stepOrderOf, teamTrackOpensAll } from '@/lib/journeys/step-order'
import { revalidatePath } from 'next/cache'
import { getCachedViewerProfile, getCallerProfile } from '@/lib/auth'
import { ok, fail, type ActionResult } from '@/lib/action-result'
import { getPlan, completeLesson, uncompleteLesson } from '@/lib/journey-plans'
import { loadJourneyEntryFacts } from '@/lib/journeys/entry-door'
import { canEnterJourney } from '@/lib/journeys/entry-gate'
import { getMemberRunForPlan, getSoloEnrollmentStart, stampEnrollmentComplete } from '@/lib/journeys/runs'
import { isPhaseUnlocked } from '@/lib/journeys/schedule'
import { getJourneyTree } from '@/lib/journeys/store'
import type { JourneyTree } from '@/lib/journeys/tree'
import { rewardEventsForTransition, type JourneyRewardEvent } from '@/lib/journeys/rewards'
import { grantJourneyRewards, grantExtraCreditIfAny, type GrantedJourneyReward } from '@/lib/journeys/grants'
import { canEditJourney } from '@/lib/journeys/authoring'
import { taskCheckBlock } from '@/lib/team/onboarding/task-gate'
import { syncTrackTodos } from '@/lib/team/onboarding/project-todos'
import { TEAM_ONBOARDING_CATEGORY } from '@/lib/team/onboarding/contract'
import { privateTrackOpenTo } from '@/lib/team/onboarding/lesson-task'
import { issueCertifiedOnFinish } from '@/lib/courses/credentials'
import { offersCertified } from '@/lib/courses/tracks'

/** Is the phase holding `itemId` still drip-locked? Mirrors the phaseLock map in learn-player.tsx. */
function isLessonDripLocked(tree: JourneyTree, itemId: string, anchorStart: Date, dripIntervalDays: number): boolean {
  for (let i = 0; i < tree.phases.length; i++) {
    for (const m of tree.phases[i].modules) {
      if (m.lessons.some((l) => l.id === itemId)) return !isPhaseUnlocked(anchorStart, i, dripIntervalDays)
    }
  }
  return false
}

export async function completeJourneyLessonAction(
  slug: string,
  itemId: string,
): Promise<ActionResult<{ events: JourneyRewardEvent[]; granted: GrantedJourneyReward[]; bonusZaps: number; credentialId: string | null }>> {
  const caller = await getCallerProfile()
  if (!caller) return fail('Sign in to track your progress.')
  const loaded = await getPlan(slug)
  if (!loaded) return fail('Journey not found.')
  const planId = loaded.plan.id

  // ── THE DOOR (ADR-1397), mirrored from learn/page.tsx (SCAN-725) ────────────────────────────
  // The page admits the author, a manager or an enrolled member and nobody else. The action used to
  // admit any signed-in caller, so a member who never enrolled (or never bought) could tick every
  // lesson and collect the phase Gems, the extra-credit Zaps and a journey_complete event on content
  // they cannot open. Same helper as the page (lib/journeys/entry-door), so the two cannot drift.
  const entry = await loadJourneyEntryFacts(caller.id, loaded.plan)
  if (!canEnterJourney(entry)) return fail('Journey not found.')
  // The page's other refusal, which this action lacked: a PRIVATE Journey is its author's draft, so a
  // member enrolled before it went back to draft cannot open its lessons and must not tick them (or
  // collect their rewards) either. Same exception as the page: a team onboarding track.
  if (loaded.plan.visibility === 'private' && loaded.plan.author_id !== caller.id && !privateTrackOpenTo(loaded.plan, entry)) {
    return fail('Journey not found.')
  }
  const { canManage } = entry
  // The item must belong to THIS plan: completeLesson is a bare upsert keyed by item id.
  const item = loaded.items.find((it) => it.id === itemId)
  if (!item) return fail('That lesson is not part of this Journey.')
  // TEAM ONBOARDING (LIVE-3785): an Auto task is checked off only once its proof can see the work. The
  // gate lives here, in the one action that records a lesson, so no button can tick around it. Someone
  // who runs the Space is walking the track, not taking it, and passes.
  if (!canManage) {
    const notYet = await taskCheckBlock(loaded.plan, item, { id: caller.id, handle: (await getCachedViewerProfile())?.handle ?? null })
    if (notYet) return fail(notYet)
  }

  const before = await getJourneyTree(slug, caller.id)

  // The drip lock the page enforces: phase i unlocks at anchor + i × interval, where the anchor is
  // the Run's start (cohort) or the member's own enrolment start (solo). No anchor, no lock. An
  // author or manager previews freely, as on the page. Best-effort like the page's own Run read.
  if (!canManage && loaded.plan.author_id !== caller.id && before && !teamTrackOpensAll(loaded.plan)) {
    try {
      const run = await getMemberRunForPlan(caller.id, planId)
      const anchorStart = run ? run.startedAt : await getSoloEnrollmentStart(caller.id, planId)
      const dripIntervalDays = run ? run.dripIntervalDays : ((loaded.plan as { drip_interval_days?: number }).drip_interval_days ?? 7)
      if (anchorStart && isLessonDripLocked(before, itemId, new Date(anchorStart), dripIntervalDays)) {
        return fail('That lesson has not unlocked yet.')
      }
    } catch {
      /* Runs not enabled yet — no drip lock to apply */
    }
  }

  // Strict step order (JRN-044): a host who turned on "Steps in order" gets it held here too, so no button
  // can tick past it. Free order (the default, and always for team onboarding) checks nothing.
  if (!canManage && loaded.plan.author_id !== caller.id && before) {
    const waitingOn = orderWaitingOn(before, stepOrderOf(loaded.plan)).get(itemId)
    if (waitingOn) {
      const first = before.phases.flatMap((p) => p.modules.flatMap((m) => m.lessons)).find((l) => l.id === waitingOn)
      return fail(first ? `This Journey goes in order. Finish "${first.title}" first.` : 'This Journey goes in order. Finish the step before this one first.')
    }
  }

  const ticked = await completeLesson(caller.id, planId, itemId)
  if (!ticked.ok) return fail(ticked.error)
  const after = await getJourneyTree(slug, caller.id)

  const events =
    before && after ? rewardEventsForTransition({ profileId: caller.id, planId, before, after }) : []

  // JRN-010: the last lesson finishes the Journey for every Journey, ranked or not, so the
  // enrolment is stamped here too (it frees the seat and stops the drip and prompt notices).
  if (events.some((e) => e.kind === 'journey_complete')) await stampEnrollmentComplete(caller.id, planId)

  // SCAN-722: nobody who can edit this Journey (author, Space manager, operator) collects its
  // rewards. Editors set the phase count and every block's bonus_zaps, so paying them would let a
  // member mint unlimited Zaps and Gems from a private draft. Their check-offs still track progress.
  const editor = await canEditJourney(planId, caller.id)

  // Grant the milestone Gems for any phase/journey just completed (idempotent, best-effort).
  let granted: GrantedJourneyReward[] = []
  if (events.length && !editor) {
    try {
      granted = await grantJourneyRewards({
        profileId: caller.id,
        completionGems: loaded.plan.completion_gems ?? 30,
        events,
      })
    } catch {
      /* rewards are best-effort — never block the check-off */
    }
  }

  // Extra-credit Challenge (ADR-300 Part 2): if this block is an above-and-beyond bonus task,
  // pay its bonus Zaps exactly once. Best-effort — never blocks the check-off.
  let bonusZaps = 0
  if (!editor) {
    try {
      bonusZaps = await grantExtraCreditIfAny(caller.id, planId, itemId)
    } catch {
      /* best-effort */
    }
  }

  // JRN-048 (owner 2026-12-15: the certificate says Certified): finishing a Journey whose host turned the
  // certificate on issues a real Certified credential (public at /credentials/<id>). Review-certified
  // courses (the Community Book) and editors never get one this way. Best-effort, never blocks the check-off.
  let credentialId: string | null = null
  if (events.some((e) => e.kind === 'journey_complete') && loaded.plan.certificate_enabled && !editor && !offersCertified(slug)) {
    credentialId = await issueCertifiedOnFinish(planId, caller.id)
  }

  // Team onboarding (owner 2026-12-16): the track's to-do in Projects mirrors this Journey. Never throws.
  if (loaded.plan.category === TEAM_ONBOARDING_CATEGORY) await syncTrackTodos(caller.id)

  revalidatePath(`/journeys/${slug}/learn`)
  revalidatePath('/journeys/library')
  revalidatePath('/academy')
  return ok({ events, granted, bonusZaps, credentialId })
}

/**
 * Undo a lesson check-off. The complete path above has existed since ADR-252 and this one has
 * not, so a member could tick a lesson and never untick it — a mis-tap was permanent, and the
 * progress bar it moved could not be moved back. `uncompleteLesson` was written at the same time
 * as `completeLesson` and simply never wired to a surface (SCAN-502 group a).
 *
 * 🔴 IT DELIBERATELY DOES NOT CLAW ANYTHING BACK. Completing can grant milestone Gems, a trophy
 * and extra-credit Zaps, and every one of those grants is once-ever and idempotent by design.
 * Reversing them on an undo would mean a member who mis-tapped, corrected it, and then genuinely
 * finished the lesson would end up with LESS than a member who never mis-tapped — the correction
 * would cost them. So this removes the progress row and nothing else: the syllabus tick and the
 * progress bar go back, anything already earned stays earned. Re-completing later is a no-op on
 * the grant side precisely because those paths are once-ever.
 *
 * No reward events are computed or returned, because none fire: rewardEventsForTransition reads a
 * FORWARD transition, and there is no "phase un-completed" event in the model.
 */
export async function uncompleteJourneyLessonAction(
  slug: string,
  itemId: string,
): Promise<ActionResult<null>> {
  const caller = await getCallerProfile()
  if (!caller) return fail('Sign in to track your progress.')
  const loaded = await getPlan(slug)
  if (!loaded) return fail('Journey not found.')

  // The same door as the check-off above. Once access has ended (a refund, a lapsed membership, a
  // Journey back in draft) the completed lessons stay exactly as they were, so the undo is refused
  // too, and it only ever reaches a lesson of THIS Journey (uncompleteLesson is keyed by item id).
  const entry = await loadJourneyEntryFacts(caller.id, loaded.plan)
  if (!canEnterJourney(entry)) return fail('Journey not found.')
  if (loaded.plan.visibility === 'private' && loaded.plan.author_id !== caller.id && !privateTrackOpenTo(loaded.plan, entry)) {
    return fail('Journey not found.')
  }
  if (!loaded.items.some((it) => it.id === itemId)) return fail('That lesson is not part of this Journey.')

  const unticked = await uncompleteLesson(caller.id, itemId)
  if (!unticked.ok) return fail(unticked.error)
  // The count on the track's to-do goes back; a ticked to-do stays ticked.
  if (loaded.plan.category === TEAM_ONBOARDING_CATEGORY) await syncTrackTodos(caller.id)

  revalidatePath(`/journeys/${slug}/learn`)
  revalidatePath('/journeys/library')
  revalidatePath('/academy')
  return ok(null)
}
