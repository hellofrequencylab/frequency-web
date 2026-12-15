'use server'

// Journeys v2 — structure editor actions (ADR-252, J4b). CRUD over the block tree for whoever
// canEditJourney admits (the author, an operator, or a manager of the owning Space; LIVE-732):
// add phases + lessons, edit a lesson's title/body/type/required, reorder within a lane of
// siblings (arrows or drag, practices and lessons alike, LIVE-689), and delete (children cascade
// via the parent_id FK). Direct admin-client writes behind that one gate (authorPlan); the v2 block
// types (phase/module + leaf types) need the J0 migration applied.

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Database, Json } from '@/lib/database.types'
import { ok, fail, type ActionResult } from '@/lib/action-result'
import { getPlan } from '@/lib/journey-plans'
import { createPractice } from '@/lib/practices'
import { WRITING_COACHING_FALLBACK } from '@/lib/ai/writing-coaching'
import { draftSlotCoaching } from '@/lib/ai/journey-slot-coaching'
import { planJourneyEdits, type JourneyForEdit } from '@/lib/ai/journey-edit'
import { getCurrentSeason } from '@/lib/seasons'
import { getPillars } from '@/lib/pillars'
import {
  composeIntoPhase,
  pillarIdsBySlug,
  insertChildren,
  extraCreditRow,
  EXTRA_CREDIT_PLACEHOLDER,
} from '@/lib/journeys/compose'
import { personalJourneyRows } from '@/lib/journeys/support-template'
import { canEditJourney } from '@/lib/journeys/authoring'
import { WARMUP_MESSAGE_MAX } from '@/lib/on-air'
import { toPortable, type PortableJourney } from '@/lib/journeys/portable'
import { log } from '@/lib/log'
import { laneOf, moveWithin, planSiblingOrder, type OrderWrite, type SiblingRow } from '@/lib/journeys/block-order'

type BlockUpdate = Database['public']['Tables']['journey_plan_items']['Update']

// Typed admin handle — the v2 block columns (block_type/parent_id/body) are in the generated
// types as of ADR-253 step 5.
function db() {
  return createAdminClient()
}

const LEAF_TYPES = ['lesson', 'video', 'reading', 'exercise', 'reflection', 'check', 'resource'] as const

/** The edit guard every action in this file runs first. It admits exactly who the editor page
 *  admits, because both ask `canEditJourney` (lib/journeys/authoring.ts): the author, a platform
 *  operator (admin.access), or a manager of the Space the Journey belongs to (team authoring).
 *  Before LIVE-732 this guard carried its own author-or-operator copy, so a Space manager could
 *  open the editor and every save was refused (ADR-1686). Do not re-derive the rule here. */
async function authorPlan(slug: string): Promise<{ planId: string; profileId: string } | null> {
  const caller = await getCallerProfile()
  if (!caller) return null
  const loaded = await getPlan(slug)
  if (!loaded) return null
  if (!(await canEditJourney(loaded.plan.id, caller.id))) return null
  return { planId: loaded.plan.id, profileId: caller.id }
}

async function nextSortOrder(
  admin: ReturnType<typeof createAdminClient>,
  planId: string,
  parentId: string | null,
): Promise<number> {
  let q = admin.from('journey_plan_items').select('sort_order').eq('plan_id', planId)
  q = parentId ? q.eq('parent_id', parentId) : q.is('parent_id', null)
  const { data } = await q.order('sort_order', { ascending: false }).limit(1)
  return ((data?.[0] as { sort_order: number } | undefined)?.sort_order ?? -1) + 1
}

/** JRN-013: a block's parent must be a block of THIS Journey. The insert actions took parent_id from
 *  the client, so a crafted call could hang a block under another Journey's phase, where it is
 *  orphaned in its own tree, deleted with the other Journey's phase (parent_id cascades), and
 *  makes that phase look non-empty. A null parent is the top level and always fine. */
async function parentInPlan(
  admin: ReturnType<typeof createAdminClient>,
  planId: string,
  parentId: string | null,
): Promise<boolean> {
  if (!parentId) return true
  const { data, error } = await admin
    .from('journey_plan_items')
    .select('id')
    .eq('id', parentId)
    .eq('plan_id', planId)
    .maybeSingle()
  return !error && !!data
}

/** JRN-013: the practice a block links must be one the author may use: an approved library
 *  practice, the author's own, or one that belongs to the Journey's Space. Otherwise another
 *  member's private draft practice could be pulled into a Journey and shown to its members. */
async function loadUsablePractice(
  admin: ReturnType<typeof createAdminClient>,
  planId: string,
  profileId: string,
  practiceId: string,
): Promise<{ title: string | null; domain_id: string | null } | null> {
  const [{ data: pr }, { data: plan }] = await Promise.all([
    admin.from('practices').select('title, domain_id, status, created_by, space_id').eq('id', practiceId).maybeSingle(),
    admin.from('journey_plans').select('space_id').eq('id', planId).maybeSingle(),
  ])
  const practice = pr as
    | { title: string | null; domain_id: string | null; status: string | null; created_by: string | null; space_id: string | null }
    | null
  if (!practice) return null
  const planSpace = (plan as { space_id: string | null } | null)?.space_id ?? null
  const usable =
    practice.status === 'approved' ||
    practice.created_by === profileId ||
    (!!practice.space_id && practice.space_id === planSpace)
  return usable ? { title: practice.title, domain_id: practice.domain_id } : null
}

function done(slug: string): void {
  revalidatePath(`/journeys/${slug}/edit`)
  revalidatePath(`/journeys/${slug}/learn`)
}

/** The phase Vera should fill: the FIRST EMPTY top-level phase (e.g. a Spark-seeded "Week 1"), so
 *  she fills the existing arc instead of stacking a new phase beside it. Falls back to a new phase
 *  when every phase already has content (or there are none). */
async function reuseOrCreatePhase(admin: ReturnType<typeof createAdminClient>, planId: string, title: string): Promise<string | null> {
  const { data: phases, error: phasesError } = await admin
    .from('journey_plan_items')
    .select('id')
    .eq('plan_id', planId)
    .eq('block_type', 'phase')
    .is('parent_id', null)
    .order('sort_order', { ascending: true })
  if (phasesError) return null
  for (const ph of (phases ?? []) as { id: string }[]) {
    const { count, error: countError } = await admin
      .from('journey_plan_items')
      .select('id', { count: 'exact', head: true })
      .eq('parent_id', ph.id)
    if (countError || count == null) return null
    if (count === 0) return ph.id
  }
  const sort = await nextSortOrder(admin, planId, null)
  const { data } = await admin
    .from('journey_plan_items')
    .insert({ plan_id: planId, block_type: 'phase', parent_id: null, title, sort_order: sort, required: true })
    .select('id')
    .maybeSingle()
  return (data as { id: string } | null)?.id ?? null
}

export async function addPhaseAction(slug: string): Promise<ActionResult<{ id: string }>> {
  const a = await authorPlan(slug)
  if (!a) return fail('Only the author can edit this journey.')
  const admin = db()
  const sort = await nextSortOrder(admin, a.planId, null)
  const { data, error } = await admin
    .from('journey_plan_items')
    .insert({ plan_id: a.planId, block_type: 'phase', parent_id: null, title: 'New phase', sort_order: sort, required: true })
    .select('id')
    .maybeSingle()
  if (error || !data) return fail('Could not add the phase.')
  done(slug)
  return ok({ id: String((data as { id: string }).id) })
}

/** Add a Module container under a Phase (build item §11.1 #3) — lets long Journeys group
 *  lessons into sessions within a phase. The player/tree already render Phase → Module → Lesson. */
export async function addModuleAction(slug: string, phaseId: string): Promise<ActionResult<{ id: string }>> {
  const a = await authorPlan(slug)
  if (!a) return fail('Only the author can edit this journey.')
  const admin = db()
  if (!(await parentInPlan(admin, a.planId, phaseId))) return fail('That phase is not part of this Journey.')
  const sort = await nextSortOrder(admin, a.planId, phaseId)
  const { data, error } = await admin
    .from('journey_plan_items')
    .insert({ plan_id: a.planId, block_type: 'module', parent_id: phaseId, title: 'New module', sort_order: sort, required: true })
    .select('id')
    .maybeSingle()
  if (error || !data) return fail('Could not add the module.')
  done(slug)
  return ok({ id: String((data as { id: string }).id) })
}

export async function addLessonAction(
  slug: string,
  parentId: string | null,
  blockType: string,
): Promise<ActionResult<{ id: string }>> {
  const a = await authorPlan(slug)
  if (!a) return fail('Only the author can edit this journey.')
  const type = (LEAF_TYPES as readonly string[]).includes(blockType) ? blockType : 'lesson'
  const admin = db()
  if (!(await parentInPlan(admin, a.planId, parentId))) return fail('That phase is not part of this Journey.')
  const sort = await nextSortOrder(admin, a.planId, parentId)
  const { data, error } = await admin
    .from('journey_plan_items')
    .insert({ plan_id: a.planId, block_type: type, parent_id: parentId, title: 'New lesson', sort_order: sort, required: true })
    .select('id')
    .maybeSingle()
  if (error || !data) return fail('Could not add the lesson.')
  done(slug)
  return ok({ id: String((data as { id: string }).id) })
}

/** Add an empty extra-credit Challenge under a phase (ADR-300 Part 2): a bonus, not-required task
 *  that pays bonus Zaps on completion. The author fills in the title/body and tunes the Zaps. */
export async function addExtraCreditAction(slug: string, parentId: string | null): Promise<ActionResult<{ id: string }>> {
  const a = await authorPlan(slug)
  if (!a) return fail('Only the author can edit this journey.')
  const admin = db()
  if (!(await parentInPlan(admin, a.planId, parentId))) return fail('That phase is not part of this Journey.')
  const sort = await nextSortOrder(admin, a.planId, parentId)
  const row = extraCreditRow(EXTRA_CREDIT_PLACEHOLDER.title, EXTRA_CREDIT_PLACEHOLDER.body)
  const { data, error } = await admin
    .from('journey_plan_items')
    .insert({ ...row, plan_id: a.planId, parent_id: parentId, sort_order: sort })
    .select('id')
    .maybeSingle()
  if (error || !data) return fail('Could not add the extra credit.')
  done(slug)
  return ok({ id: String((data as { id: string }).id) })
}

/** Add a library practice as an optional block under a phase (ADR-252: practices demoted to
 *  one block type). Pulls the practice's title for the step label; the player renders it like
 *  any leaf, and check-offs use the same journey_lesson_progress as every other block. */
export async function addPracticeBlockAction(
  slug: string,
  parentId: string | null,
  practiceId: string,
): Promise<ActionResult<{ id: string }>> {
  const a = await authorPlan(slug)
  if (!a) return fail('Only the author can edit this journey.')
  if (!practiceId) return fail('No practice given.')
  const admin = db()
  if (!(await parentInPlan(admin, a.planId, parentId))) return fail('That phase is not part of this Journey.')
  const practice = await loadUsablePractice(admin, a.planId, a.profileId, practiceId)
  if (!practice) return fail('That practice is not in the library.')
  const sort = await nextSortOrder(admin, a.planId, parentId)
  const { data, error } = await admin
    .from('journey_plan_items')
    .insert({
      plan_id: a.planId,
      block_type: 'practice',
      parent_id: parentId,
      practice_id: practiceId,
      domain_id: practice?.domain_id ?? null,
      title: practice?.title ?? 'Practice',
      sort_order: sort,
      required: true,
    })
    .select('id')
    .maybeSingle()
  if (error || !data) return fail('Could not add the practice.')
  done(slug)
  return ok({ id: String((data as { id: string }).id) })
}

/** Re-link a practice slot to a different library practice (build item §11.1, J4b "Replace"). The
 *  author taps Replace on an adopted practice block and picks another from the library; this swaps
 *  the block's `practice_id`, and pulls the new practice's `title` + `domain_id` (its Pillar) so the
 *  slot reads as the newly adopted practice. Owner-gated like every edit action. */
export async function setBlockPracticeAction(
  slug: string,
  itemId: string,
  practiceId: string,
): Promise<ActionResult> {
  const a = await authorPlan(slug)
  if (!a) return fail('Only the author can edit this journey.')
  if (!practiceId) return fail('No practice given.')
  const admin = db()
  const practice = await loadUsablePractice(admin, a.planId, a.profileId, practiceId)
  if (!practice) return fail('That practice is no longer in the library.')
  const { error } = await admin
    .from('journey_plan_items')
    .update({
      practice_id: practiceId,
      domain_id: practice.domain_id ?? null,
      title: practice.title ?? 'Practice',
    })
    .eq('id', itemId)
    .eq('plan_id', a.planId)
    .eq('block_type', 'practice')
  if (error) return fail('Could not swap the practice.')
  done(slug)
  return ok()
}

/**
 * Turn a "write your own" practice SLOT into a REAL practice (build item J4c). A composed / seeded
 * practice block carries a title + body + Pillar but NO `practice_id`, so in the player it is inert:
 * no timer, no Zaps, no Log button (the player only mounts PracticeActions for a block with a real
 * `practice_id`). This mints a real `practices` row from the slot (author-owned, stamped to the
 * Journey's Space, a private draft, out of the public library) and links the block to it, so the slot
 * becomes a working, timer-carrying practice the author can then refine in the practice editor.
 * Owner-gated like every edit action. No-op-safe: refuses a slot that is not a practice block or that
 * already has a practice.
 */
export async function mintPracticeForBlockAction(
  slug: string,
  itemId: string,
): Promise<ActionResult<{ practiceId: string }>> {
  const a = await authorPlan(slug)
  if (!a) return fail('Only the author can edit this journey.')
  const admin = db()

  const { data: itemRow } = await admin
    .from('journey_plan_items')
    .select('title, body, domain_id, practice_id, block_type')
    .eq('id', itemId)
    .eq('plan_id', a.planId)
    .maybeSingle()
  const item = itemRow as
    | { title: string | null; body: string | null; domain_id: string | null; practice_id: string | null; block_type: string | null }
    | null
  if (!item || item.block_type !== 'practice') return fail('That is not a practice slot.')
  if (item.practice_id) return fail('This slot already has a practice.')

  // Stamp the new practice to the Journey's owner + Space so it belongs where the Journey does.
  const { data: planRow } = await admin
    .from('journey_plans')
    .select('author_id, space_id')
    .eq('id', a.planId)
    .maybeSingle()
  const plan = planRow as { author_id: string | null; space_id: string | null } | null

  const title = (item.title ?? '').trim() || 'Untitled practice'
  const practice = await createPractice({
    title,
    description: item.body?.trim() || null,
    createdBy: plan?.author_id ?? a.profileId,
    // Space-scoped, private draft, not library-approved: usable inside the Journey, not in the public
    // library until the separate paid-Crew + review path.
    spaceId: plan?.space_id ?? null,
    isPublic: false,
    status: 'draft',
  })
  if (!practice) return fail('Could not create the practice.')

  // Carry the slot's Pillar onto the new practice so it reads under the right Focus.
  if (item.domain_id) {
    await admin.from('practices').update({ domain_id: item.domain_id }).eq('id', practice.id)
  }

  const { error } = await admin
    .from('journey_plan_items')
    .update({ practice_id: practice.id, title })
    .eq('id', itemId)
    .eq('plan_id', a.planId)
    .eq('block_type', 'practice')
  if (error) return fail('Could not link the new practice.')

  done(slug)
  return ok({ practiceId: practice.id })
}

/** Questions for the author about a slot. Never saves participant-facing prose or settings. */
export async function draftSlotCoachingAction(
  slug: string,
  itemId: string,
): Promise<ActionResult<{ questions: string[] }>> {
  const a = await authorPlan(slug)
  if (!a) return fail('Only the author can edit this journey.')
  const admin = db()
  const { data: row } = await admin
    .from('journey_plan_items')
    .select('title, block_type, domain_id')
    .eq('id', itemId)
    .eq('plan_id', a.planId)
    .maybeSingle()
  const slot = row as { title: string | null; block_type: string | null; domain_id: string | null } | null
  if (!slot) return fail('That step is no longer here.')

  // Pull the Journey name, the live season, and the slot's Pillar — the dynamic inputs Vera
  // grounds the prompt in.
  const [loaded, season] = await Promise.all([getPlan(slug), getCurrentSeason()])
  const pillars: string[] = []
  if (slot.domain_id) {
    const { data: pil } = await admin.from('pillars').select('name').eq('id', slot.domain_id).maybeSingle()
    const name = (pil as { name: string } | null)?.name
    if (name) pillars.push(name)
  }

  const prompt = await draftSlotCoaching({
    journeyTitle: loaded?.plan.title ?? '',
    practiceTitle: slot.title ?? 'this practice',
    pillars,
    season: season ? { name: season.name, theme: season.theme } : null,
    profileId: a.profileId,
  })
  return ok({ questions: prompt?.questions ?? [...WRITING_COACHING_FALLBACK] })
}

// ── Vera Journey composer (JOURNEYS.md §6) ──────────────────────────────────────────────
//
// Manual creation suggests one anchor plus optional supporting practices and expression.
// These are new rows only. Existing authored requirements, completion policy and rewards remain intact.

const SCAFFOLD_PHASE = 'Your first week'

/** Suggest a starting rhythm in an empty or newly created phase. The author can remove or
 *  replace any suggestion; choosing this action never rewrites an existing lesson. */
export async function scaffoldJourneyAction(slug: string): Promise<ActionResult<{ phaseId: string }>> {
  const a = await authorPlan(slug)
  if (!a) return fail('Only the author can edit this journey.')
  const admin = db()
  const pillarIds = await pillarIdsBySlug()
  const phaseId = await reuseOrCreatePhase(admin, a.planId, SCAFFOLD_PHASE)
  if (!phaseId) return fail('Could not start the journey shape.')

  const rows = personalJourneyRows(pillarIds)
  await insertChildren(admin, a.planId, phaseId, rows)
  done(slug)
  return ok({ phaseId })
}

/** Read-only planning advice. Manual scaffold creation is a separate explicit action. */
export async function composeJourneyAction(
  slug: string,
  description: string,
): Promise<ActionResult<{ aiUsed: boolean; questions: string[] }>> {
  const a = await authorPlan(slug)
  if (!a) return fail('Only the author can edit this journey.')
  const desc = description.trim().slice(0, 2000)
  if (!desc) return fail('Tell Vera what you want to build first.')

  const result = await composeIntoPhase({ admin: db(), planId: a.planId, phaseId: '', description: desc, profileId: a.profileId })
  return ok({ aiUsed: result.aiUsed, questions: result.questions })
}

/** Read-only questions about an empty week and the existing outline. */
export async function populateWeekAction(slug: string, phaseId: string): Promise<ActionResult<{ aiUsed: boolean; questions: string[] }>> {
  const a = await authorPlan(slug)
  if (!a) return fail('Only the author can edit this journey.')
  const admin = db()

  const { data: ph } = await admin
    .from('journey_plan_items')
    .select('id, title, body')
    .eq('id', phaseId)
    .eq('plan_id', a.planId)
    .eq('block_type', 'phase')
    .maybeSingle()
  const phase = ph as { id: string; title: string | null; body: string | null } | null
  if (!phase) return fail('Week not found.')
  const { count } = await admin.from('journey_plan_items').select('id', { count: 'exact', head: true }).eq('parent_id', phaseId)
  if (count) return fail('That week already has content. Clear it first to rebuild.')

  // Build the context for Vera: this week's focus + the author's uploaded OUTLINE (so she follows
  // the source and uses the practices it names for THIS week, instead of improvising) + the Journey
  // identity + the practices already used in earlier weeks (so she doesn't repeat them).
  const loaded = await getPlan(slug)
  const plan = loaded?.plan
  const { data: planRow } = await admin.from('journey_plans').select('source_overview').eq('id', a.planId).maybeSingle()
  const source = (planRow as { source_overview: string | null } | null)?.source_overview?.trim()
  const { data: priorRows } = await admin
    .from('journey_plan_items')
    .select('title')
    .eq('plan_id', a.planId)
    .eq('block_type', 'practice')
  const priorTitles = ((priorRows ?? []) as { title: string | null }[]).map((r) => r.title).filter((t): t is string => !!t).slice(0, 24)
  const description = [
    `Offer planning questions about this week's intention and an attainable next action. Supporting areas may overlap; no four-Pillar quota or public expression is required. The author chooses and writes the content.`,
    `This week's focus: ${phase.title ?? ''}${phase.body ? `: ${phase.body}` : ''}.`,
    plan?.title ? `Journey: ${plan.title}.` : '',
    plan?.summary ? `Promise: ${plan.summary}.` : '',
    priorTitles.length ? `Practices already used in earlier weeks (keep or vary them deliberately): ${priorTitles.join('; ')}.` : '',
    source ? `The author's own course outline follows. Follow it closely and use the practices it names for THIS week where it gives them:\n"""\n${source.slice(0, 4000)}\n"""` : '',
  ]
    .filter(Boolean)
    .join(' ')

  const { aiUsed, questions } = await composeIntoPhase({ admin, planId: a.planId, phaseId, description, profileId: a.profileId })
  return ok({ aiUsed, questions })
}

/** Compatibility action name: returns questions with zero edits and no content writes. */
export async function applyVeraChangeAction(
  slug: string,
  request: string,
): Promise<ActionResult<{ applied: number; failed: number[]; questions: string[] }>> {
  const a = await authorPlan(slug)
  if (!a) return fail('Only the author can edit this journey.')
  const req = request.trim().slice(0, 1000)
  if (!req) return fail('Tell Vera what to change first.')
  const loaded = await getPlan(slug)
  if (!loaded) return fail('Journey not found.')
  const plan = loaded.plan
  const items = loaded.items as Array<{ id: string; block_type: string | null; parent_id: string | null; title: string | null; body: string | null; domain_id: string | null; sort_order: number | null }>

  const pillars = await getPillars()
  const pillarSlugById = new Map(pillars.map((p) => [p.id, p.slug]))
  const phases = items
    .filter((b) => b.block_type === 'phase' && b.parent_id === null)
    .sort((x, y) => (x.sort_order ?? 0) - (y.sort_order ?? 0))

  const journey: JourneyForEdit = {
    title: plan.title ?? '',
    subtitle: plan.summary ?? '',
    intro: plan.intro ?? '',
    phases: phases.map((ph) => ({
      id: ph.id,
      title: ph.title ?? '',
      focus: ph.body ?? '',
      practices: items
        .filter((b) => b.parent_id === ph.id && b.block_type !== 'module')
        .map((pr) => ({
          id: pr.id,
          pillar: pr.domain_id ? pillarSlugById.get(pr.domain_id) ?? 'practice' : pr.block_type ?? 'practice',
          title: pr.title ?? '',
          body: pr.body ?? '',
        })),
    })),
  }

  const ops = await planJourneyEdits({ request: req, journey, profileId: a.profileId })
  return ok({ applied: 0, failed: [], questions: ops?.questions ?? [...WRITING_COACHING_FALLBACK] })
}

export async function updateBlockAction(
  slug: string,
  itemId: string,
  patch: {
    title?: string
    body?: string
    blockType?: string
    required?: boolean
    /** Knowledge-check config for `check` blocks (build item §11.1 #2); null clears it. */
    check?: { question: string; options: string[]; answer: number; explanation?: string | null; reasons?: (string | null)[] } | null
    /** Vera coaching line for a `practice` slot — stored on `settings.coaching_prompt`. The
     *  player shows it when the member reaches the step; '' clears it. */
    coachingPrompt?: string
    /** Bonus Zaps for an extra-credit block — stored on `settings.bonus_zaps` (keeps
     *  `extra_credit: true`). Clamped to a sane range. */
    bonusZaps?: number
  },
): Promise<ActionResult> {
  const a = await authorPlan(slug)
  if (!a) return fail('Only the author can edit this journey.')
  const update: BlockUpdate = {}
  if (patch.title !== undefined) update.title = patch.title.slice(0, 200)
  if (patch.body !== undefined) update.body = patch.body.slice(0, 20000)
  if (patch.required !== undefined) update.required = patch.required
  if (patch.blockType !== undefined && (LEAF_TYPES as readonly string[]).includes(patch.blockType)) update.block_type = patch.blockType
  if (patch.coachingPrompt !== undefined) {
    // The author sends only the coaching line. Read the target's own metadata so an edit
    // cannot erase its Anchor, prospective optionality or other server-stored settings.
    const { data: target, error: targetError } = await db()
      .from('journey_plan_items')
      .select('block_type, settings')
      .eq('id', itemId)
      .eq('plan_id', a.planId)
      .maybeSingle()
    const practice = target as { block_type: string | null; settings: Json } | null
    if (targetError || !practice || (practice.block_type ?? 'practice') !== 'practice') return fail('Could not save.')
    const previous = practice.settings && typeof practice.settings === 'object' && !Array.isArray(practice.settings)
      ? practice.settings : {}
    update.settings = { ...previous, coaching_prompt: patch.coachingPrompt.slice(0, 300) }
  }
  if (patch.bonusZaps !== undefined) {
    // An extra-credit block's `settings` carries only these two keys, so a whole-object write
    // is safe; clamp the Zaps so a bad client can't mint a fortune.
    const zaps = Math.min(500, Math.max(0, Math.floor(patch.bonusZaps)))
    update.settings = { extra_credit: true, bonus_zaps: zaps }
  }
  if (patch.check !== undefined) {
    // `settings` on a check block holds only the check, so a whole-object write is safe here.
    if (patch.check === null) update.settings = {}
    else {
      const options = patch.check.options.map((o) => String(o).slice(0, 300)).slice(0, 6)
      const answer = Math.min(Math.max(0, Math.floor(patch.check.answer)), Math.max(0, options.length - 1))
      update.settings = {
        check: {
          question: String(patch.check.question).slice(0, 500),
          options,
          answer,
          explanation: patch.check.explanation ? String(patch.check.explanation).slice(0, 500) : null,
          // One optional reason per option, kept aligned with the options (a wrong pick shows its own).
          reasons: options.map((_, i) => {
            const r = patch.check?.reasons?.[i]
            return r && String(r).trim() ? String(r).slice(0, 300) : null
          }),
        },
      }
    }
  }
  if (Object.keys(update).length === 0) return ok()
  const { error } = await db().from('journey_plan_items').update(update).eq('id', itemId).eq('plan_id', a.planId)
  if (error) return fail('Could not save.')
  done(slug)
  return ok()
}

/** Toggle a practice block's ANCHOR flag (ADR-307): the Journey's daily through-line. ONE anchor
 *  per Journey (turning one on clears the others). Stored on `settings.anchor`, MERGED so a coaching
 *  prompt on the same block is preserved. A strong recommendation, never required — the builder warns
 *  on save when none is set but never blocks. Keyed by planId (the editor's contract). */
export async function setLeafAnchorAction(
  planId: string,
  itemId: string,
  value: boolean,
): Promise<ActionResult> {
  const caller = await getCallerProfile()
  if (!caller) return fail('Only the author can edit this journey.')
  const admin = db()
  const { data: planRow } = await admin
    .from('journey_plans')
    .select('slug')
    .eq('id', planId)
    .maybeSingle()
  const plan = planRow as { slug: string | null } | null
  if (!plan) return fail('Journey not found.')
  // The same one gate as authorPlan and the editor page (LIVE-732).
  if (!(await canEditJourney(planId, caller.id))) return fail('Only the author can edit this journey.')

  const { data: row } = await admin
    .from('journey_plan_items')
    .select('settings, block_type')
    .eq('id', itemId)
    .eq('plan_id', planId)
    .maybeSingle()
  const r = row as { settings: Record<string, unknown> | null; block_type: string | null } | null
  if (!r) return fail('That step is no longer here.')
  if (r.block_type !== 'practice') return fail('Only a practice can be the anchor.')

  // One anchor per Journey: clear the flag on every OTHER practice block first (merge-safe).
  if (value) {
    const { data: others } = await admin
      .from('journey_plan_items')
      .select('id, settings')
      .eq('plan_id', planId)
      .eq('block_type', 'practice')
    for (const o of (others ?? []) as { id: string; settings: Record<string, unknown> | null }[]) {
      if (o.id === itemId || !o.settings?.anchor) continue
      const rest = { ...o.settings }
      delete rest.anchor
      await admin
        .from('journey_plan_items')
        .update({ settings: rest as unknown as BlockUpdate['settings'] })
        .eq('id', o.id)
        .eq('plan_id', planId)
    }
  }

  const next = { ...(r.settings ?? {}) }
  if (value) next.anchor = true
  else delete next.anchor
  const { error } = await admin
    .from('journey_plan_items')
    .update({ settings: next as unknown as BlockUpdate['settings'] })
    .eq('id', itemId)
    .eq('plan_id', planId)
  if (error) return fail('Could not save the anchor.')

  if (plan.slug) done(plan.slug)
  return ok()
}

/** Set (or clear) a practice block's per-step WARM-UP MESSAGE override (ADR-592, P5): shown in the
 *  timer pre-roll for THIS Journey step instead of the practice's own creator-authored message.
 *  Stored on `settings.warmup_message`, MERGED so the anchor + coaching prompt on the same block
 *  survive (never a blind whole-object write). An empty message clears it. */
export async function setLeafWarmupMessageAction(slug: string, itemId: string, message: string): Promise<ActionResult> {
  const a = await authorPlan(slug)
  if (!a) return fail('Only the author can edit this journey.')
  const admin = db()
  const { data: row } = await admin
    .from('journey_plan_items')
    .select('settings, block_type')
    .eq('id', itemId)
    .eq('plan_id', a.planId)
    .maybeSingle()
  const r = row as { settings: Record<string, unknown> | null; block_type: string | null } | null
  if (!r) return fail('That step is no longer here.')
  if (r.block_type !== 'practice') return fail('Only a practice step can carry a warm-up message.')
  const next = { ...(r.settings ?? {}) }
  const clean = message.trim().slice(0, WARMUP_MESSAGE_MAX)
  if (clean) next.warmup_message = clean
  else delete next.warmup_message
  const { error } = await admin
    .from('journey_plan_items')
    .update({ settings: next as unknown as BlockUpdate['settings'] })
    .eq('id', itemId)
    .eq('plan_id', a.planId)
  if (error) return fail('Could not save the warm-up message.')
  done(slug)
  return ok()
}

export async function removeBlockAction(slug: string, itemId: string): Promise<ActionResult> {
  const a = await authorPlan(slug)
  if (!a) return fail('Only the author can edit this journey.')
  const { error } = await db().from('journey_plan_items').delete().eq('id', itemId).eq('plan_id', a.planId)
  if (error) return fail('Could not delete.')
  done(slug)
  return ok()
}

// ── ONE ORDER FOR EVERY BLOCK (LIVE-689, ADR-1681) ─────────────────────────────────────────────
// A practice, a lesson, a check and a module are all rows of `journey_plan_items`, and sort_order
// orders them among their siblings whatever their kind. The arrows and the builder's drag both land
// here, on the same lane math (lib/journeys/block-order.ts), so a practice moves above a lesson the
// same way a lesson moves above a practice, and the member's player (lib/journeys/tree.ts) reads
// the result in exactly that order.

/** A block's lane of siblings, in stored order: the rows a move or a drag may reorder it among. */
async function loadLane(
  admin: ReturnType<typeof createAdminClient>,
  planId: string,
  parentId: string | null,
  blockType: string | null,
): Promise<SiblingRow[] | null> {
  let q = admin.from('journey_plan_items').select('id, sort_order, block_type').eq('plan_id', planId)
  q = parentId ? q.eq('parent_id', parentId) : q.is('parent_id', null)
  const { data, error } = await q.order('sort_order', { ascending: true })
  if (error) return null
  const lane = laneOf(parentId, blockType)
  return ((data ?? []) as SiblingRow[]).filter((r) => laneOf(parentId, r.block_type ?? blockType) === lane)
}

/** Write a lane's new slots one row at a time (there is no reorder RPC). When a write is refused,
 *  every row already moved is put back, last first, so a refusal never leaves two siblings on the
 *  same slot (scan2 L5-13). A failed put-back is logged loudly. */
async function writeLaneOrder(
  admin: ReturnType<typeof createAdminClient>,
  planId: string,
  writes: OrderWrite[],
): Promise<boolean> {
  const landed: OrderWrite[] = []
  for (const w of writes) {
    const { error } = await admin
      .from('journey_plan_items')
      .update({ sort_order: w.to })
      .eq('id', w.id)
      .eq('plan_id', planId)
    if (!error) {
      landed.push(w)
      continue
    }
    for (const back of [...landed].reverse()) {
      const { error: revertErr } = await admin
        .from('journey_plan_items')
        .update({ sort_order: back.from })
        .eq('id', back.id)
        .eq('plan_id', planId)
      if (revertErr) {
        log.error('journeys.move_revert_failed', {
          planId,
          itemId: back.id,
          refusedId: w.id,
          error: revertErr.message,
        })
      }
    }
    return false
  }
  return true
}

/** Move a block one place up or down within its lane (the builder's arrows). */
export async function moveBlockAction(slug: string, itemId: string, dir: 'up' | 'down'): Promise<ActionResult> {
  const a = await authorPlan(slug)
  if (!a) return fail('Only the author can edit this journey.')
  const admin = db()
  const { data: self } = await admin
    .from('journey_plan_items')
    .select('id, parent_id, sort_order, block_type')
    .eq('id', itemId)
    .eq('plan_id', a.planId)
    .maybeSingle()
  const s = self as { id: string; parent_id: string | null; block_type?: string | null } | null
  if (!s) return fail('Not found.')
  const lane = await loadLane(admin, a.planId, s.parent_id ?? null, s.block_type ?? null)
  if (!lane) return fail('Could not move that step.')
  const next = moveWithin(lane.map((r) => r.id), itemId, dir)
  if (!next) return ok() // already at the edge
  const writes = planSiblingOrder(lane, next)
  if (!writes) return fail('Could not move that step.')
  if (!(await writeLaneOrder(admin, a.planId, writes))) return fail('Could not move that step.')
  done(slug)
  return ok()
}

/** Save a whole lane's order at once (the builder's drag). `orderedIds` must be exactly the lane
 *  its first id sits in, under `parentId`: every sibling of that lane, once. A stale or forged list
 *  is refused and nothing is written. */
export async function reorderBlocksAction(
  slug: string,
  parentId: string | null,
  orderedIds: string[],
): Promise<ActionResult> {
  const a = await authorPlan(slug)
  if (!a) return fail('Only the author can edit this journey.')
  if (!Array.isArray(orderedIds) || orderedIds.length === 0 || orderedIds.length > 500) {
    return fail('Could not save that order.')
  }
  const admin = db()
  const { data: first } = await admin
    .from('journey_plan_items')
    .select('id, parent_id, block_type')
    .eq('id', orderedIds[0])
    .eq('plan_id', a.planId)
    .maybeSingle()
  const f = first as { id: string; parent_id: string | null; block_type?: string | null } | null
  if (!f || (f.parent_id ?? null) !== (parentId ?? null)) return fail('Could not save that order.')
  const lane = await loadLane(admin, a.planId, f.parent_id ?? null, f.block_type ?? null)
  if (!lane) return fail('Could not save that order.')
  const writes = planSiblingOrder(lane, orderedIds)
  if (!writes) return fail('This list changed while you were moving things. Refresh and try again.')
  if (writes.length === 0) return ok()
  if (!(await writeLaneOrder(admin, a.planId, writes))) return fail('Could not save that order.')
  done(slug)
  return ok()
}

/** Export a Journey as a versioned PortableJourney JSON (the federated contract, lib/journeys/
 *  portable.ts) so it can be re-imported into another Frequency Space or a Hook cohort community.
 *  Owner-only: reuses the same `authorPlan` guard + `getPlan` read every editor action uses, plus
 *  the pure `toPortable` serializer — no DB writes, no schema change. Returns the JSON string +
 *  a suggested filename; the client triggers the download (no extra read path or RLS surface). */
export async function exportJourneyAction(
  slug: string,
): Promise<ActionResult<{ filename: string; json: string; portable: PortableJourney }>> {
  const a = await authorPlan(slug)
  if (!a) return fail('Only the author can export this journey.')
  const loaded = await getPlan(slug)
  if (!loaded) return fail('Journey not found.')
  const portable = toPortable(loaded.plan, loaded.items)
  const safeSlug = (loaded.plan.slug || 'journey').replace(/[^a-z0-9-]+/gi, '-')
  return ok({
    filename: `${safeSlug}.journey.json`,
    json: JSON.stringify(portable, null, 2),
    portable,
  })
}
