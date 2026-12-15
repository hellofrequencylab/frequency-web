// Journeys v2 — the member-facing progress reader (ADR-253, ADR-252 · docs/JOURNEYS.md §4).
// The single v2 replacement for the retired season qualifying-weeks derivation
// (getActiveJourneyProgress): a member's enrolled Journeys with phase/program completion derived
// from journey_lesson_progress + the block tree (lib/journeys/tree.ts). One read powers the right
// rail "current track", the crew/journey page, member-stage signals, and the next-lesson nudges
// (vera-dispatch / journey-prompt). Server-only — typed admin handle (journey_enrollments is in
// the generated types as of ADR-253 step 5).

import { createAdminClient } from '@/lib/supabase/admin'
import { buildJourneyTree, leafTitle, type BlockRow } from './tree'
import { cadenceUnit } from './schedule'
import { whatsLeft, type WhatsLeft } from './whats-left'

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
  /** The next not-done lesson — the "current step" + its deep link into the player. */
  nextLesson: { id: string; title: string; href: string } | null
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
  /** What's left in the week (or month) the member is in: the one count Library, Course and Focus
   *  all show (lib/journeys/whats-left.ts). */
  whatsLeft: WhatsLeft
}

const BLOCK_COLS = 'id, parent_id, block_type, sort_order, title, required, est_minutes, practice_id'

function toBlock(r: Record<string, unknown>): BlockRow {
  return {
    id: String(r.id),
    parent_id: (r.parent_id as string) ?? null,
    block_type: (r.block_type as string) ?? 'practice',
    sort_order: Number(r.sort_order ?? 0),
    title: (r.title as string) ?? null,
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
    .select('plan_id, run_id, completed_at, started_at, plan:journey_plans(id, slug, title, emoji, accent, cover_image, ongoing, cover_focus, drip_interval_days)')
    .eq('profile_id', profileId)
    .order('started_at', { ascending: false })
  if (activeOnly) enrollQuery = enrollQuery.is('completed_at', null)
  const { data: enrollRows } = await enrollQuery

  type Enrollment = { plan_id: string; run_id: string | null; plan: PlanLite | null }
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

  const out: MemberJourneyProgress[] = []
  for (const e of enrollments) {
    const plan = e.plan as PlanLite
    const blocks = blocksByPlan.get(e.plan_id) ?? []
    const tree = buildJourneyTree(blocks, doneByPlan.get(e.plan_id) ?? [])
    const next = tree.currentLessonId
      ? blocks.find((b) => b.id === tree.currentLessonId) ?? null
      : null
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
        ? { id: next.id, title: leafTitle(next.title, next.block_type), href: `/journeys/${plan.slug}/play?lesson=${encodeURIComponent(next.id)}` }
        : null,
      inCohort: !!e.run_id,
      coverImage: plan.cover_image ?? null,
      ongoing: plan.ongoing === true,
      coverFocus: plan.cover_focus?.trim() || null,
      unit: cadenceUnit(plan.drip_interval_days ?? 7),
      phasePercents: tree.phases.map((p) => p.percent),
      lessonsLeft: Math.max(0, tree.totalRequired - tree.doneRequired),
      whatsLeft: whatsLeft(tree),
    })
  }
  return out
}
