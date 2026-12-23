'use server'

// The player's claim from the Trail page (FH-016S). The player types or pastes the code printed at the
// stop (the same code a scan carries). The action derives the profile itself, resolves the placement
// fresh, opens a run-bound claim token and credits through claimAsPlayer, which checks scope and
// eligibility and calls hunt_claim_apply (lib/hunts/apply-claim.ts). It never takes a profile id,
// run id or mission key from the request: the placement binding picks the mission.
// A visit kept for staff review (FH-020V) answers `held` with its own words; nothing is credited.
// A Mystery stop (FH-042S) takes the player's answer from the same form. The server judges it
// (lib/hunts/claim-store.ts, lib/hunts/mystery.ts); only the verdict comes back, worded here.
// A stop the database refuses because its venue left, or because the Trail or stop is outside its dates,
// answers in those words (lib/hunts/closures.ts `closedAnswer`), never as a bare failure.
// Dark until HUNTS_CLAIMS_ENABLED is on.

import { createHash } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { deferHuntEvent, reasonClass } from '@/lib/hunts/analytics'
import { claimAsPlayer, loadScanPlacement, openClaim } from '@/lib/hunts/claim-store'
import { closedAnswer, closedAnswerMessage } from '@/lib/hunts/closures'
import { huntSwitchOn } from '@/lib/hunts/flags'
import { HELD_VISIT_MESSAGE } from '@/lib/hunts/player'

export type ClaimStopState = {
  status: 'idle' | 'credited' | 'already_credited' | 'held' | 'error'
  message: string
  /** The stop asks a question: the form shows the answer field and keeps the code. */
  askAnswer?: boolean
}

const CODE = /^[a-z0-9-]{6,80}$/
const SLUG = /^[a-z0-9-]{1,120}$/
const UPDATED = 'This Trail changed since you started. Open the Trail again to carry on.'
const error = (message: string): ClaimStopState => ({ status: 'error', message })
const MAX_ANSWER = 120
const tries = (n: number) => `${n} ${n === 1 ? 'try' : 'tries'}`
const withHint = (line: string, hint?: string) => (hint ? `${line} Hint: ${hint}` : line)

/** The words for a Mystery verdict or a closed stop. Never says what the answer was. */
function refusalMessage(outcome: { reason: string; attemptsLeft?: number; hint?: string }): ClaimStopState {
  switch (outcome.reason) {
    case 'answer_required':
      return { ...error('This stop asks a question. Type your answer and confirm again.'), askAnswer: true }
    case 'answer_wrong':
      return { ...error(withHint(`Not quite. You have ${tries(outcome.attemptsLeft ?? 0)} left.`, outcome.hint)), askAnswer: true }
    case 'answer_locked':
      return error(withHint('That was the last try for this question. The stop that stands in for it still counts, so head there next.', outcome.hint))
    case 'mission_not_eligible':
      return error('This stop is not open for you yet, or it is on a path you did not take.')
    case 'version_superseded':
      return error(UPDATED)
    default:
      return error('This stop could not be confirmed.')
  }
}

export async function claimStopAction(_previous: ClaimStopState, formData: FormData): Promise<ClaimStopState> {
  if (!huntSwitchOn('claims')) return error('Stops cannot be confirmed yet.')
  const slug = formData.get('slug')
  const rawCode = formData.get('code')
  if (typeof slug !== 'string' || !SLUG.test(slug) || typeof rawCode !== 'string') return error('Enter the code from the stop.')
  const code = rawCode.trim().toLowerCase()
  if (!CODE.test(code)) return error('That code does not look right. Check it and try again.')
  const rawAnswer = formData.get('answer')
  const answer = typeof rawAnswer === 'string' && rawAnswer.trim() ? rawAnswer.trim().slice(0, MAX_ANSWER) : undefined

  const caller = await getCallerProfile()
  if (!caller) return error('Sign in to confirm a stop.')

  const placement = await loadScanPlacement({ code })
  if (!placement || placement.revokedAt !== null || placement.huntSlug !== slug) return error('That code is not part of this Trail.')

  const nowEpoch = Math.floor(Date.now() / 1000)
  const opened = await openClaim(caller.id, placement.id, nowEpoch)
  // FH-016T: a run pinned to an earlier version of the Trail is refused before any token exists.
  if (!opened.ok) return error(opened.reason === 'version_superseded' ? UPDATED : 'This stop could not be confirmed.')

  // One key per player, run and placement: a retry or a second device replays instead of double crediting.
  const idempotencyKey = createHash('sha256').update(`play:${caller.id}:${opened.runId}:${placement.id}`).digest('hex')
  const outcome = await claimAsPlayer(caller.id, { placementId: placement.id, token: opened.token, idempotencyKey, nowEpoch, ...(answer ? { answer } : {}) })
  // FH-025: the outcome class only. The code, the placement and the stop never reach the event.
  deferHuntEvent({
    event: 'hunt.stop_claim',
    actorProfileId: caller.id,
    // FH-048T: a claim that carried a Mystery guess, or was answered as one, is counted under `branches`.
    props: {
      hunt_id: placement.huntId, medium: 'typed', assurance: 'signed_node', reason_class: reasonClass(outcome.ok ? outcome.result : outcome.reason), replayed: outcome.ok && outcome.replayed,
      ...(answer || (!outcome.ok && /^answer_/.test(outcome.reason)) ? { expansion: 'branches' } : {}),
    },
  })
  if (!outcome.ok) return refusalMessage(outcome)

  if (outcome.result === 'credited' || outcome.result === 'already_credited') {
    revalidatePath(`/hunts/${slug}/play`)
    return outcome.result === 'credited'
      ? { status: 'credited', message: 'Stop confirmed.' }
      : { status: 'already_credited', message: 'You already confirmed this stop.' }
  }
  // FH-020V: the stop's placement opted in to staff review, so the visit is kept, not refused. Nothing
  // is credited yet, so the page is not revalidated; a repeat gets this same answer.
  if (outcome.result === 'held') return { status: 'held', message: HELD_VISIT_MESSAGE }
  // A venue that left the route, or a Trail or stop outside its dates: say so, and refresh the Trail so
  // the page a player has had open since before the change shows the stop as closed.
  const closed = closedAnswer(outcome.result)
  if (closed) {
    revalidatePath(`/hunts/${slug}/play`)
    return error(closedAnswerMessage(closed))
  }
  // FH-042T: the database refused a second branch of a fork. Same words as the app-side refusal.
  if (outcome.result === 'choice_taken') return error('This stop is not open for you yet, or it is on a path you did not take.')
  return error('This stop could not be confirmed.')
}
