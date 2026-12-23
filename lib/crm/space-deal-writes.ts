// A SPACE DEAL'S OWN WRITES (SCAN-1407). The deal page at /spaces/<slug>/crm/deals/<id> edits a deal,
// logs its activity and to-dos, and starts its client Plan through these. They are the Space twins of
// the Console's staff actions (app/(main)/admin/crm/actions.ts and client-plan-actions.ts) and share
// the Space pipeline's gate (resolveStageManagerAccess in lib/crm/stages.ts): the caller may MANAGE
// the Space and use its `crm` function, the same check moveSpaceDeal and createSpaceDeal run.
//
// BOUND TO THE SPACE, end to end. Every write first reads the deal with id AND space_id, so a deal id
// from another Space is refused before anything happens, and every UPDATE / DELETE filters space_id
// too. Activity and to-do rows are stamped with the Space id (an unstamped crm_activities row would
// default to the root Space and vanish from this page). Holders must be on this Space's team.
//
// No 'use server' here, so the helpers and types can be exported. The thin wrappers the client calls
// live in app/(main)/spaces/[slug]/crm/deal-actions.ts.

import { revalidatePath } from 'next/cache'
import type { Database } from '@/lib/database.types'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCallerProfile } from '@/lib/auth'
import { listSpaceTeam } from '@/lib/spaces/membership'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { resolveStageManagerAccess } from '@/lib/crm/stages'
import { createCalendarEntryForDealMeeting } from '@/lib/crm/deal-meeting'
import { getClientPlanForDeal, type ClientPlanRef } from '@/lib/crm/client-plan'
import { saveFrameworkRoleHolders, startFrameworkForDeal, getWonFramework } from '@/lib/crm/frameworks'
import { clientPlanFramework, cleanRoleHolders, type ClientPlanState } from '@/lib/crm/client-plan-template'
import { recordPlanActivity } from '@/lib/calendar/plan-activity-store'
import type { RoleHolders } from '@/lib/calendar/playbooks'

const MAX_TITLE = 120
const MAX_BODY = 4000
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const KINDS = ['note', 'call', 'email', 'meeting', 'task'] as const
type ActivityKind = (typeof KINDS)[number]

/** Where a Space deal lives (SCAN-1407). */
export function spaceDealPath(slug: string, dealId: string): string {
  return `/spaces/${slug}/crm/deals/${dealId}`
}

function db() {
  return createAdminClient()
}

/** The gate plus the deal check: the caller manages this Space, and the deal is this Space's. */
async function gateDeal(slug: string, dealId: string): Promise<{ spaceId: string; slug: string; me: string | null; revision: string } | null> {
  const auth = await resolveStageManagerAccess(slug)
  if (!auth || typeof dealId !== 'string' || !dealId) return null
  const { data } = await db().from('crm_deals').select('id, updated_at').eq('id', dealId).eq('space_id', auth.spaceId).maybeSingle()
  if (!data) return null
  const caller = await getCallerProfile()
  return { ...auth, revision: data.updated_at, me: caller?.id ?? null }
}

const DENIED = 'You do not have permission to edit this deal.'

function revalidateDeal(slug: string, dealId: string): void {
  revalidatePath(spaceDealPath(slug, dealId))
  revalidatePath(`/spaces/${slug}/crm`)
}

async function onTeam(spaceId: string, profileId: string): Promise<boolean> {
  return (await listSpaceTeam(spaceId)).some((p) => p.profileId === profileId)
}

/** Edit a Space deal's fields. Who holds it must be on the Space team. */
export async function updateSpaceDeal(
  slug: string,
  dealId: string,
  patch: {
    expectedUpdatedAt?: string
    title?: string
    contactName?: string | null
    value?: number
    expectedCloseDate?: string | null
    ownerId?: string | null
  },
): Promise<ActionResult> {
  const g = await gateDeal(slug, dealId)
  if (!g) return fail(DENIED)
  const p = patch && typeof patch === 'object' ? patch : {}
  const conflict = 'Someone else changed this deal. Refresh and review it before saving.'
  if (!g.revision || (p.expectedUpdatedAt !== undefined && p.expectedUpdatedAt !== g.revision)) return fail(conflict)
  // A new revision must differ even if two saves land in one millisecond.
  const changed = new Date(Math.max(Date.now(), Date.parse(g.revision) + 1)).toISOString()
  const row: Record<string, unknown> = { updated_at: changed }
  if (p.title !== undefined) {
    const title = typeof p.title === 'string' ? p.title.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE) : ''
    if (!title) return fail('A deal needs a title.')
    row.title = title
  }
  if (p.contactName !== undefined) row.contact_name = typeof p.contactName === 'string' ? p.contactName.trim().slice(0, MAX_TITLE) || null : null
  if (p.value !== undefined) row.value = typeof p.value === 'number' && Number.isFinite(p.value) && p.value > 0 ? p.value : 0
  if (p.expectedCloseDate !== undefined)
    row.expected_close_date = typeof p.expectedCloseDate === 'string' && DAY_RE.test(p.expectedCloseDate) ? p.expectedCloseDate : null
  if (p.ownerId !== undefined) {
    const owner = typeof p.ownerId === 'string' ? p.ownerId.trim() || null : null
    if (owner && !(await onTeam(g.spaceId, owner))) return fail('Pick someone on the team.')
    row.owner_id = owner
  }
  const { data, error } = await db()
    .from('crm_deals')
    .update(row as Database['public']['Tables']['crm_deals']['Update'])
    .eq('id', dealId)
    .eq('space_id', g.spaceId)
    .eq('updated_at', g.revision)
    .select('id')
    .maybeSingle()
  if (error) return fail('Could not save the deal. Try again.')
  if (!data) return fail(conflict)
  revalidateDeal(g.slug, dealId)
  return ok()
}

/** Delete a Space deal and its timeline. */
export async function deleteSpaceDeal(slug: string, dealId: string): Promise<ActionResult> {
  const g = await gateDeal(slug, dealId)
  if (!g) return fail(DENIED)
  const { error } = await db().from('crm_deals').delete().eq('id', dealId).eq('space_id', g.spaceId)
  if (error) return fail('Could not delete the deal. Try again.')
  revalidatePath(`/spaces/${g.slug}/crm`)
  return ok()
}

/** Log a note, call, email or meeting on a Space deal, or add a to-do to it. */
export async function addSpaceDealActivity(
  slug: string,
  input: { dealId: string; kind: ActivityKind; body: string; dueAt?: string | null; assigneeProfileId?: string | null },
): Promise<ActionResult> {
  const dealId = input?.dealId
  const g = await gateDeal(slug, dealId)
  if (!g) return fail(DENIED)
  const kind = (KINDS as readonly string[]).includes(input.kind) ? input.kind : null
  if (!kind) return fail('Pick what to log.')
  const body = typeof input.body === 'string' ? input.body.trim().slice(0, MAX_BODY) : ''
  if (!body && kind !== 'task') return fail('Write something first.')
  const dueAt = typeof input.dueAt === 'string' && !Number.isNaN(Date.parse(input.dueAt)) ? new Date(input.dueAt).toISOString() : null

  if (kind === 'task') {
    // A deal's to-do is a crm_tasks row (HYG-251) on this Space, so it shows on Today and the calendar.
    const assignee = typeof input.assigneeProfileId === 'string' ? input.assigneeProfileId.trim() || null : null
    if (assignee && !(await onTeam(g.spaceId, assignee))) return fail('Pick someone on the team.')
    const { error } = await db().from('crm_tasks').insert({
      deal_id: dealId,
      space_id: g.spaceId,
      assignee_profile_id: assignee,
      title: body || 'To-do',
      status: 'open',
      due_at: dueAt,
      created_by: g.me,
    })
    if (error) return fail('Could not add the to-do. Try again.')
    revalidateDeal(g.slug, dealId)
    return ok()
  }

  const { error } = await db().from('crm_activities').insert({
    deal_id: dealId,
    space_id: g.spaceId,
    kind,
    body,
    due_at: null,
    created_by: g.me,
  })
  if (error) return fail('Could not save that. Try again.')
  // A meeting with a time also lands on the Space calendar (SCAN-1384), the same as on the Console.
  if (kind === 'meeting' && dueAt && g.me) {
    const onCalendar = await createCalendarEntryForDealMeeting({ dealId, startsAt: dueAt, body, createdBy: g.me })
    if (!onCalendar) {
      revalidateDeal(g.slug, dealId)
      return fail('The meeting note is saved, but it could not be added to the calendar. Add it on the calendar by hand.')
    }
  }
  revalidateDeal(g.slug, dealId)
  return ok()
}

/** Tick a Space deal's to-do done, or open it again. */
export async function toggleSpaceDealTask(slug: string, taskId: string, dealId: string, done: boolean): Promise<ActionResult> {
  const g = await gateDeal(slug, dealId)
  if (!g) return fail(DENIED)
  const now = new Date().toISOString()
  const { error } = await db()
    .from('crm_tasks')
    .update({ status: done ? 'done' : 'open', completed_at: done ? now : null, updated_at: now })
    .eq('id', taskId)
    .eq('deal_id', dealId)
    .eq('space_id', g.spaceId)
  if (error) return fail('Could not update the to-do. Try again.')
  revalidateDeal(g.slug, dealId)
  return ok()
}

/** Remove one item from a Space deal's timeline: an activity, or a to-do that belongs to no Plan. */
export async function deleteSpaceDealActivity(slug: string, activityId: string, dealId: string): Promise<ActionResult> {
  const g = await gateDeal(slug, dealId)
  if (!g) return fail(DENIED)
  const [{ error }, { error: taskError }] = await Promise.all([
    db().from('crm_activities').delete().eq('id', activityId).eq('deal_id', dealId).eq('space_id', g.spaceId),
    db().from('crm_tasks').delete().eq('id', activityId).eq('deal_id', dealId).eq('space_id', g.spaceId).is('plan_id', null),
  ])
  if (error || taskError) return fail('Could not remove that. Try again.')
  revalidateDeal(g.slug, dealId)
  return ok()
}

// ── The client Plan card (SCAN-1388, SCAN-1389) on a Space deal ───────────────────────────────────

/** What the client Plan card shows: the deal's Plan (if any) and the template its Space runs. */
export async function loadSpaceClientPlan(slug: string, dealId: string): Promise<ActionResult<ClientPlanState>> {
  const g = await gateDeal(slug, dealId)
  if (!g || !g.me) return fail(DENIED)
  const [plan, framework] = await Promise.all([
    getClientPlanForDeal(dealId),
    clientPlanFramework(g.spaceId, { id: g.me, name: 'You' }),
  ])
  return ok({ plan, template: framework })
}

/** Open this deal's client Plan, starting it when it has none. Pressing twice lands on the same Plan. */
export async function openSpaceClientPlan(
  slug: string,
  dealId: string,
): Promise<ActionResult<ClientPlanRef & { created: boolean; framework: string | null; todosAdded: number }>> {
  const g = await gateDeal(slug, dealId)
  if (!g || !g.me) return fail(DENIED)
  const res = await startFrameworkForDeal({ dealId, actorProfileId: g.me })
  if ('error' in res) return fail(res.error)
  const { spaceId, ...plan } = res.data
  if (plan.created) {
    // Best effort: the Plan's own record says where it came from. Never fails the open.
    await recordPlanActivity({
      planId: plan.planId,
      actorProfileId: g.me,
      actorSpaceId: spaceId,
      kind: 'field',
      summary:
        plan.framework && plan.todosAdded > 0
          ? `Started "${plan.title}" from its deal with the ${plan.framework} template (${plan.todosAdded} to-dos).`
          : `Started "${plan.title}" from its deal.`,
    })
    revalidateDeal(g.slug, dealId)
  }
  return ok(plan)
}

/** Say who sits in each role of the template this Space runs for a won deal. */
export async function saveSpaceClientPlanRoles(slug: string, dealId: string, roleHolders: unknown): Promise<ActionResult<RoleHolders>> {
  const g = await gateDeal(slug, dealId)
  if (!g || !g.me) return fail(DENIED)
  const framework = await getWonFramework(g.spaceId, g.me)
  if (!framework) return fail('This Space has no template for a won deal yet.')
  const clean = await cleanRoleHolders(g.spaceId, g.me, roleHolders)
  const res = await saveFrameworkRoleHolders({ frameworkId: framework.id, spaceId: g.spaceId, roleHolders: clean })
  if ('error' in res) return fail(res.error)
  return ok(res.data)
}
