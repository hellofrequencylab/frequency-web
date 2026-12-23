import 'server-only'
import { boundRpc } from '@/lib/supabase/bound-rpc'
import { createAdminClient } from '@/lib/supabase/admin'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { allowanceAt } from '@/lib/pricing/feature-meters'
import { spaceAllowanceVerdict } from '@/lib/pricing/space-allowance'
import { checkJourneyPeopleMeter } from '@/lib/spaces/counted-meters'
import { log, briefError } from '@/lib/log'
import { JOURNEY_FULL_MESSAGE } from './journey-access'
import { checkJourneyPublish, resolveJourneyPublishRule } from './publish-gate'
import type { JourneyVisibility } from './publish-limits'

// THE LAST PLACE GOES TO ONE REQUEST (Path A answer 9). Server-only.
//
// Publishing a Journey and taking a seat used to count in one request and write in another, so two
// tabs could both pass the same count. These two calls hand the count AND the write to the database
// in one locked call (supabase/migrations/20270402070000_journey_capacity_locked_writes.sql; the
// races are proven in test/local-db/journeys_capacity_races.py).
//
// THE MIGRATION IS A PROPOSAL, SO THIS FALLS BACK. When the function is not installed, or the call
// fails, the caller carries on exactly as before: the earlier count-then-write, which is right
// except under a race. `locked` says which happened. Nothing here refuses because a call failed.
//
// The NUMBERS are not decided here. The publish cap comes from resolveJourneyPublishRule
// (lib/journeys/publish-gate.ts); the people allowance from the pricing boundary below.

type RpcError = { code?: string; message?: string }
type RpcAnswer = { status: string } | 'unavailable'

/** One call to a function that is not in the generated types until its migration is applied.
 *  'unavailable' covers not installed (PostgREST PGRST202, Postgres 42883) and any failure. */
async function lockedCall(fn: string, args: Record<string, unknown>): Promise<RpcAnswer> {
  try {
    const admin = createAdminClient()
    const rpc = boundRpc<(
      fn: string,
      args: Record<string, unknown>,
    ) => PromiseLike<{ data: unknown; error: RpcError | null }>>(admin)
    const { data, error } = await rpc(fn, args)
    if (error) {
      const missing = error.code === 'PGRST202' || error.code === '42883'
      if (!missing) log.error('journeys.capacity.call_failed', { fn, code: error.code, message: error.message })
      return 'unavailable'
    }
    const status = (data as { status?: unknown } | null)?.status
    return typeof status === 'string' ? { status } : 'unavailable'
  } catch (err) {
    log.error('journeys.capacity.call_failed', { fn, message: briefError(err) })
    return 'unavailable'
  }
}

type PublishSlot = { ok: true; locked: boolean } | { ok: false; message: string }

const JOURNEY_MOVED_MESSAGE = 'This Journey changed while you were publishing it. Try again.'

/**
 * Take the publish place for `planId` and make it live at `target`, in one locked call. Call it
 * AFTER every other publish check has passed and BEFORE the writers that finish a publish
 * (publishPlan, setPlanVisibility); those repeat the same visibility and add what this does not
 * (the first-publish time, the creation token, moderation).
 *
 * A retry of a publish that already landed is `ok`: a live Journey holds its place already.
 */
export async function takeJourneyPublishSlot(planId: string, target: JourneyVisibility): Promise<PublishSlot> {
  let rule: Awaited<ReturnType<typeof resolveJourneyPublishRule>>
  try {
    rule = await resolveJourneyPublishRule(planId, target)
  } catch {
    return { ok: true, locked: false }
  }
  if (rule.kind === 'open') return { ok: true, locked: false }
  if (rule.kind === 'refused') return { ok: false, message: rule.message }

  const answer = await lockedCall('journey_publish_within_cap', {
    _plan: planId,
    _visibility: target,
    _cap: rule.cap,
    _space: rule.spaceId,
  })
  if (answer === 'unavailable' || answer.status === 'not_found') {
    // FALLBACK: the earlier count. It can be passed by two requests at once; it is never looser
    // than what ran before this file existed.
    const unlocked = await checkJourneyPublish(planId, target)
    return unlocked.ok ? { ok: true, locked: false } : { ok: false, message: unlocked.message ?? rule.message }
  }
  if (answer.status === 'published' || answer.status === 'already_published') return { ok: true, locked: true }
  if (answer.status === 'over_cap') return { ok: false, message: rule.message }
  return { ok: false, message: JOURNEY_MOVED_MESSAGE }
}

type PeopleRule = { cap: number | null; scope: 'journey' | 'author' | null }
const NO_PEOPLE_CAP: PeopleRule = { cap: null, scope: null }

/**
 * BOUNDARY (Path A: lib/spaces/counted-meters.ts checkJourneyPeopleMeter). That function answers
 * "may ONE more person enrol" from a count it takes itself, which is the count-then-write this
 * file replaces. A locked write needs the NUMBER instead, so this reads the same two sources it
 * does: the Space's applied allowance for a Space's Journey (spaceAllowanceVerdict, which carries
 * the grace window, the grandfather floor and staff waivers), and the author's tier for a personal
 * one. Proposed interface so this can go: journeyPeopleAllowance(planId) -> { cap, scope }.
 *
 * FAIL-SAFE like the meter it mirrors: anything unreadable means no people cap is sent. The
 * author's own seat count (journey_plans.enroll_cap) is read by the database under the lock and
 * does not depend on this.
 */
async function journeyPeopleRule(planId: string): Promise<PeopleRule> {
  try {
    const { featureGatesLive } = await import('@/lib/pricing/settings')
    if (!(await featureGatesLive())) return NO_PEOPLE_CAP
    const admin = createAdminClient()
    const { data } = await admin.from('journey_plans').select('space_id, author_id').eq('id', planId).maybeSingle()
    const plan = data as { space_id: string | null; author_id: string | null } | null
    if (!plan) return NO_PEOPLE_CAP
    const root = await loadRootSpaceId()
    if (plan.space_id && plan.space_id !== root) {
      const { count } = await admin.from('journey_enrollments').select('id', { count: 'exact', head: true }).eq('plan_id', planId).is('completed_at', null)
      const verdict = await spaceAllowanceVerdict(plan.space_id, 'space_journey', count ?? 0)
      return verdict.enforced && verdict.effective != null ? { cap: verdict.effective, scope: 'journey' } : NO_PEOPLE_CAP
    }
    if (!plan.author_id) return NO_PEOPLE_CAP
    const { data: author } = await admin.from('profiles').select('membership_tier').eq('id', plan.author_id).maybeSingle()
    const cap = allowanceAt('journey_enrollees', (author as { membership_tier: string | null } | null)?.membership_tier ?? 'free')
    return cap == null ? NO_PEOPLE_CAP : { cap, scope: 'author' }
  } catch {
    return NO_PEOPLE_CAP
  }
}

type SeatsTaken = { ok: true; locked: boolean } | { ok: false; error: string }

/**
 * Seat these people in `planId` (solo seats, or the seats of one Run when `runId` is given), all of
 * them or none, in one locked call. Someone who already holds the seat is let through, so the same
 * request sent twice is safe.
 *
 * `locked: false` means the function is not installed (or failed) and NOTHING was written: the
 * caller writes the seats the way it did before.
 */
export async function takeJourneySeats(planId: string, profileIds: readonly string[], opts: { runId?: string | null } = {}): Promise<SeatsTaken> {
  const people = [...new Set(profileIds.filter(Boolean))]
  if (!planId || people.length === 0) return { ok: true, locked: false }
  const rule = await journeyPeopleRule(planId)
  const answer = await lockedCall('journey_seats_take_within_cap', {
    _plan: planId,
    _profiles: people,
    _people_cap: rule.cap,
    _people_scope: rule.cap == null ? null : rule.scope,
    _run: opts.runId ?? null,
  })
  if (answer === 'unavailable' || answer.status === 'not_found') return { ok: true, locked: false }
  if (answer.status === 'seated' || answer.status === 'replayed') return { ok: true, locked: true }
  if (answer.status === 'people_full') {
    // The sentence belongs to the pricing boundary; ask it rather than keep a second copy.
    const meter = await checkJourneyPeopleMeter(planId, await loadRootSpaceId()).catch(() => null)
    return { ok: false, error: meter && !meter.ok ? meter.error : JOURNEY_FULL_MESSAGE }
  }
  return { ok: false, error: JOURNEY_FULL_MESSAGE }
}
