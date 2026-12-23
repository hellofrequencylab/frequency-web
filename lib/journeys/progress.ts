// Journeys v2 — the member-facing progress reader (ADR-253, ADR-252 · docs/JOURNEYS.md §4).
// The single v2 replacement for the retired season qualifying-weeks derivation
// (getActiveJourneyProgress): a member's enrolled Journeys with phase/program completion derived
// from journey_lesson_progress + the block tree (lib/journeys/tree.ts). One read powers the right
// rail "current track", the crew/journey page, member-stage signals, and the next-lesson nudges
// (vera-dispatch / journey-prompt). Server-only — typed admin handle (journey_enrollments is in
// the generated types as of ADR-253 step 5).

import { createAdminClient } from '@/lib/supabase/admin'
import { buildJourneyTree, leafTitle, stepTitle, type BlockRow, type LeafType } from './tree'
import { cadenceUnit, phaseLockStates } from './schedule'
import { whatsLeft, type WhatsLeft } from './whats-left'
import { lessonLinkOpen } from './entry-gate'
import { closedJourneyIds } from './access-boundaries'
import { TEAM_ONBOARDING_CATEGORY } from '@/lib/team/onboarding/contract'

function db() {
  return createAdminClient()
}

/** One enrolled Journey with the viewer's v2 completion. The clean, minimal surface that
 *  replaces the old season JourneyProgress everywhere member-facing. */
export interface MemberJourneyProgress {
  planId: string
  slug: string
  title: string
  emoji: string | null
  accent: string | null
  /** Overall program completion (0-100), derived from the tree. */
  percent: number
  /** Phases finished vs total (the milestone cadence members feel). */
  phasesComplete: number
  phasesTotal: number
  /** Whole program complete (every required leaf done). */
  complete: boolean
  /** The next not-done lesson — the "current step" + its deep link into the player. Null when
   *  nothing is left, and when the lesson door would refuse this member (the Journey went back to
   *  draft, or their access ended): the progress figures stay, the link is not offered. */
  nextLesson: { id: string; title: string; href: string; type?: LeafType; estMinutes?: number | null } | null
  /** Enrolled in a Circle Run (cohort) vs solo (run_id null). */
  inCohort: boolean
  /** The Journey's cover, for the Library card. */
  coverImage: string | null
  /** Repeats each year (journey_plans.ongoing): never shown as finished. */
  ongoing: boolean
  /** Where the cover crops from (journey_plans.cover_focus, a CSS position), or null. */
  coverFocus: string | null
  /** What one phase is called on this Journey's cadence: a week, or a month. */
  unit: 'week' | 'month'
  /** Each phase's completion (0-100) in order, for a phase-by-phase progress bar. */
  phasePercents: number[]
  /** Required lessons still to do. */
  lessonsLeft: number
  /** Required steps done and in all, for the "3 of 10 steps done" line every view shows. */
  stepsDone?: number
  stepsTotal?: number
  /** What's left in the week (or month) the member is in: the one count Library, Course and Focus
   *  all show (lib/journeys/whats-left.ts). */
  whatsLeft: WhatsLeft
  /** The day the week holding the next step opens, when it has not opened yet (ISO). Null when the
   *  member can take the next step now. The Library says "Week 2 opens Mon, Jan 11" from it. */
  opensAt?: string | null
  /** The day the member finished the Journey (journey_enrollments.completed_at), or null. */
  finishedAt?: string | null
  /** The first step's name, for a Journey not started yet ("Starts with Open the door"). */
  firstStepTitle?: string | null
}

const BLOCK_COLS = 'id, parent_id, block_type, sort_order, title, required, est_minutes, practice_id, practice:practices(title)'

function toBlock(r: Record<string, unknown>): BlockRow {
  return {
    id: String(r.id),
    parent_id: (r.parent_id as string) ?? null,
    block_type: (r.block_type as string) ?? 'practice',
    sort_order: Number(r.sort_order ?? 0),
    title: stepTitle(r.title as string | null, r.practice as { title: string | null } | null),
    required: (r.required as boolean) ?? true,
    est_minutes: (r.est_minutes as number) ?? null,
    practice_id: (r.practice_id as string) || null,
  }
}

interface PlanLite {
  id: string
  slug: string
  title: string
  emoji: string | null
  accent: string | null
  cover_image: string | null
  ongoing: boolean | null
  cover_focus: string | null
  drip_interval_days: number | null
  visibility: string | null
  author_id: string | null
  category: string | null
}

/** Distinct member ids with at least one active (not-yet-completed) Journey enrollment — the
 *  candidate set for the daily next-step prompt cron. Keeps the untyped enrollment read behind
 *  this lib (journey_enrollments isn't in the generated types yet). */
export async function listEnrolledMemberIds(): Promise<string[]> {
  // JRN-012: PostgREST caps a read at max_rows (1000, supabase/config.toml) even for the service
  // role, so one unranged read silently dropped every member past the first 1000 rows. Read in
  // ordered pages until a short page, and throw on an error so the cron reports it instead of
  // reading a failure as "nobody is enrolled".
  const PAGE = 1000
  const ids = new Set<string>()
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db()
      .from('journey_enrollments')
      .select('profile_id')
      .is('completed_at', null)
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1)
    if (error) throw new Error(`listEnrolledMemberIds: ${error.message}`)
    const rows = (data ?? []) as { profile_id: string }[]
    for (const r of rows) ids.add(r.profile_id)
    if (rows.length < PAGE) break
  }
  return [...ids]
}

/**
 * A member's enrolled Journeys with v2 progress, newest enrollment first. Empty when the member
 * has no enrollment. `activeOnly` (default true) hides finished Journeys — the live "what you're
 * working on" view the rail/crew page want; pass false to include completed enrollments.
 */
export async function getMemberJourneyProgress(
  profileId: string,
  opts: { activeOnly?: boolean } = {},
): Promise<MemberJourneyProgress[]> {
  const { activeOnly = true } = opts
  const admin = db()

  let enrollQuery = admin
    .from('journey_enrollments')
    .select('plan_id, run_id, completed_at, started_at, plan:journey_plans(id, slug, title, emoji, accent, cover_image, ongoing, cover_focus, drip_interval_days, visibility, author_id, category)')
    .eq('profile_id', profileId)
    .order('started_at', { ascending: false })
  if (activeOnly) enrollQuery = enrollQuery.is('completed_at', null)
  const { data: enrollRows } = await enrollQuery

  type Enrollment = { plan_id: string; run_id: string | null; completed_at: string | null; started_at: string | null; plan: PlanLite | null }
  // De-dupe by plan (a member could hold both a solo + run enrollment for the same plan;
  // keep the first — newest started_at — and prefer a cohort enrollment for the badge).
  const byPlan = new Map<string, Enrollment>()
  for (const r of (enrollRows ?? []) as unknown as Enrollment[]) {
    if (!r.plan) continue
    const existing = byPlan.get(r.plan_id)
    if (!existing) byPlan.set(r.plan_id, r)
    else if (!existing.run_id && r.run_id) byPlan.set(r.plan_id, r) // prefer the cohort enrollment
  }
  const enrollments = [...byPlan.values()]
  if (enrollments.length === 0) return []

  const planIds = enrollments.map((e) => e.plan_id)

  // One read per plan for its block tree and the member's completed lessons. A single read across
  // every enrolled plan hit PostgREST's 1000-row cap (supabase/config.toml max_rows) for a member on
  // many Journeys, so a Journey's items or done marks silently dropped and Library showed 0% where
  // Course showed 10% (team-a-welcome, 2026-12-15). Per plan, each read matches what Course reads.
  const perPlan = await Promise.all(
    planIds.map(async (planId) => {
      const [{ data: items }, { data: prog }] = await Promise.all([
        admin.from('journey_plan_items').select(`plan_id, ${BLOCK_COLS}`).eq('plan_id', planId).order('sort_order', { ascending: true }),
        admin.from('journey_lesson_progress').select('plan_id, item_id').eq('profile_id', profileId).eq('plan_id', planId),
      ])
      return { items: items ?? [], prog: prog ?? [] }
    }),
  )
  const itemRows = perPlan.flatMap((p) => p.items)
  const progRows = perPlan.flatMap((p) => p.prog)

  const blocksByPlan = new Map<string, BlockRow[]>()
  for (const row of itemRows) {
    const r = row as Record<string, unknown>
    const planId = String(r.plan_id)
    const list = blocksByPlan.get(planId) ?? []
    list.push(toBlock(r))
    blocksByPlan.set(planId, list)
  }
  const doneByPlan = new Map<string, string[]>()
  for (const row of progRows) {
    const r = row as { plan_id: string; item_id: string }
    const list = doneByPlan.get(r.plan_id) ?? []
    list.push(r.item_id)
    doneByPlan.set(r.plan_id, list)
  }

  // The drip anchor, as the Course reads it (lib/journeys/learn-route.ts): a Run drips from the Run's
  // start on the Run's cadence, a solo learner from their own enrolment start on the plan's.
  const runIds = [...new Set(enrollments.map((e) => e.run_id).filter((id): id is string => !!id))]
  const runById = new Map<string, { started_at: string | null; drip_interval_days: number | null }>()
  if (runIds.length) {
    const { data: runRows } = await admin.from('journey_runs').select('id, started_at, drip_interval_days').in('id', runIds)
    for (const r of (runRows ?? []) as { id: string; started_at: string | null; drip_interval_days: number | null }[]) runById.set(r.id, r)
  }

  // The member's live access records, the fact the lesson door reads (isPlanAdopted). A seat can
  // outlast it (a refund ends the access and leaves a Run seat; a leave that half-failed), and a
  // Journey can go back to draft under its members. Either way the door refuses, so no lesson of
  // it is offered below. A failed read offers nothing rather than a link that may not open.
  const { data: accessRows } = await admin.from('journey_plan_adoptions').select('plan_id, active').eq('profile_id', profileId).in('plan_id', planIds)
  const liveAccess = new Set(((accessRows ?? []) as { plan_id: string; active: boolean | null }[]).filter((a) => a.active === true).map((a) => a.plan_id))
  // What still holds each Journey open, asked again on this read: a membership Journey needs the
  // membership to be current and a team track needs the Team seat (lib/journeys/access-boundaries.ts).
  // The door refuses without them, so no lesson link is offered. The Journey stays in the list with
  // its progress; its link is the course home, which sends a refused member to the Journey's own
  // page, where the membership line and its link are the way back in.
  const closedNow = await closedJourneyIds(profileId, planIds)

  const out: MemberJourneyProgress[] = []
  for (const e of enrollments) {
    const plan = e.plan as PlanLite
    const blocks = blocksByPlan.get(e.plan_id) ?? []
    const tree = buildJourneyTree(blocks, doneByPlan.get(e.plan_id) ?? [])
    const linkOpen = lessonLinkOpen({
      viewerProfileId: profileId,
      authorId: plan.author_id ?? null,
      visibility: plan.visibility ?? null,
      teamTrack: plan.category === TEAM_ONBOARDING_CATEGORY && !closedNow.has(e.plan_id),
      enrolled: liveAccess.has(e.plan_id) && !closedNow.has(e.plan_id),
    })
    const next = tree.currentLessonId && linkOpen
      ? blocks.find((b) => b.id === tree.currentLessonId) ?? null
      : null
    const leaves = tree.phases.flatMap((p) => p.modules.flatMap((m) => m.lessons))
    const nextLeaf = next ? leaves.find((l) => l.id === next.id) ?? null : null
    const at = whatsLeft(tree).phaseIndex
    const run = e.run_id ? runById.get(e.run_id) ?? null : null
    const anchor = run ? run.started_at : e.started_at
    const drip = run?.drip_interval_days ?? plan.drip_interval_days ?? 7
    const lock = phaseLockStates(tree.phases.length, anchor, drip)[at]
    out.push({
      planId: plan.id,
      slug: plan.slug,
      title: plan.title,
      emoji: plan.emoji,
      accent: plan.accent,
      percent: tree.percent,
      phasesComplete: tree.phases.filter((p) => p.complete).length,
      phasesTotal: tree.phases.length,
      complete: tree.complete,
      nextLesson: next
        ? {
            id: next.id,
            title: leafTitle(next.title, next.block_type),
            href: `/journeys/${plan.slug}/play?lesson=${encodeURIComponent(next.id)}`,
            type: nextLeaf?.type,
            estMinutes: nextLeaf?.estMinutes ?? null,
          }
        : null,
      inCohort: !!e.run_id,
      coverImage: plan.cover_image ?? null,
      ongoing: plan.ongoing === true,
      coverFocus: plan.cover_focus?.trim() || null,
      unit: cadenceUnit(plan.drip_interval_days ?? 7),
      phasePercents: tree.phases.map((p) => p.percent),
      lessonsLeft: Math.max(0, tree.totalRequired - tree.doneRequired),
      stepsDone: tree.doneRequired,
      stepsTotal: tree.totalRequired,
      // Written as the call on purpose: the JRN-036 probe pins this line (the one shared count).
      whatsLeft: whatsLeft(tree),
      opensAt: !tree.complete && lock?.locked && lock.unlockAt ? lock.unlockAt.toISOString() : null,
      finishedAt: e.completed_at ?? null,
      firstStepTitle: leaves[0] ? leaves[0].title : null,
    })
  }
  return out
}
