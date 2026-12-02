'use server'

import { revalidatePath } from 'next/cache'
import type { Database } from '@/lib/database.types'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCallerProfile } from '@/lib/auth'
import { authorizeAction } from '@/lib/admin/guard'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { listSpaceTeam } from '@/lib/spaces/membership'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { markDealWon } from '@/lib/crm/deal-won'
import { createCalendarEntryForDealMeeting } from '@/lib/crm/deal-meeting'
import { getDeal, getStages, getVeraHolder } from '@/lib/crm/pipeline'
import { listInteractionsForPerson } from '@/lib/crm/interactions'
import { buildTimeline } from '@/lib/crm/timeline'
import { draftHeldLeadNextTouch } from '@/lib/ai/vera/today'

// The CRM suite is a steward tool — hosts and up. Every action gates here, and
// writes go through the untyped admin client (crm_* tables aren't in the generated
// types yet — same cast as lib/crm/pipeline.ts).
async function requireCrm(): Promise<string> {
  // The platform CRM is a STAFF tool: gate on the staff axis (web_role admin or janitor, ADR-208),
  // matching the Pipeline pages, which admit Site Admins too (SCAN-1381, owner ruling 2026-11-28:
  // Feargal works the Frequency pipeline from the Console board). The old
  // `atLeastRole(community_role, 'host')` gate was the wrong axis both ways: it locked out
  // Executive Admins (web_role=janitor, community_role=member) from every write, and admitted
  // non-staff community hosts to these RLS-bypassing crm_* writes.
  const caller = await getCallerProfile()
  return (await authorizeAction(caller, 'admin')).id
}

function db() {
  return createAdminClient()
}

// The first stage of the ROOT space's pipeline. This global CRM (root-scoped) seeds root-owned deals,
// so the default stage MUST come from the root Space: every Space seeds its own stages at sort_order=0,
// so an unscoped `order(sort_order).limit(1)` could return a FOREIGN Space's stage, giving the deal a
// stage_id that is invisible on the root board yet still counted in metrics. Scope to the root space id.
async function firstStageId(): Promise<string | null> {
  const rootId = await loadRootSpaceId()
  if (!rootId) return null
  const { data } = await db()
    .from('crm_stages')
    .select('id')
    .eq('space_id', rootId)
    .order('sort_order')
    .limit(1)
    .maybeSingle()
  return (data as { id: string } | null)?.id ?? null
}

async function stageKind(stageId: string): Promise<'open' | 'won' | 'lost'> {
  const { data } = await db().from('crm_stages').select('kind').eq('id', stageId).maybeSingle()
  return ((data as { kind?: string } | null)?.kind as 'open' | 'won' | 'lost') ?? 'open'
}

// ── Deals ─────────────────────────────────────────────────────────────────────

export async function createDeal(input: {
  title: string
  contactName?: string
  value?: number
  stageId?: string
  expectedCloseDate?: string | null
  source?: string
}): Promise<ActionResult<{ id: string }>> {
  const me = await requireCrm()
  const title = input.title?.trim()
  if (!title) return fail('A deal needs a title.')

  const stageId = input.stageId || (await firstStageId())
  const kind = stageId ? await stageKind(stageId) : 'open'

  const { data, error } = await db()
    .from('crm_deals')
    .insert({
      title,
      contact_name: input.contactName?.trim() || null,
      value: Number.isFinite(input.value) ? input.value : 0,
      stage_id: stageId,
      status: kind,
      closed_at: kind === 'open' ? null : new Date().toISOString(),
      expected_close_date: input.expectedCloseDate || null,
      source: input.source?.trim() || null,
      owner_id: me,
      created_by: me,
    })
    .select('id')
    .maybeSingle()

  if (error) return fail(error.message)
  revalidatePath('/admin/growth')
  return ok({ id: (data as { id: string }).id })
}

export async function moveDeal(dealId: string, stageId: string): Promise<ActionResult> {
  const me = await requireCrm()
  const kind = await stageKind(stageId)
  // Won goes through the one place a deal is won (SCAN-1387), the same path a payment takes, so
  // whatever follows a won deal runs for a click too. False means it was already won (a move between
  // two won stages), which falls through to the plain move below.
  if (kind === 'won' && (await markDealWon(dealId, { stageId, by: me }))) {
    revalidatePath('/admin/growth')
    revalidatePath(`/admin/crm/pipeline/${dealId}`)
    return ok()
  }
  const { error } = await db()
    .from('crm_deals')
    .update({
      stage_id: stageId,
      status: kind,
      closed_at: kind === 'open' ? null : new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', dealId)
  if (error) return fail(error.message)
  revalidatePath('/admin/growth')
  revalidatePath(`/admin/crm/pipeline/${dealId}`)
  return ok()
}

/** The host's Held or No-show on a creator deal (LIVE-2720): moves the stage and leaves the next to-do. */
export async function markCreatorCall(dealId: string, outcome: 'held' | 'no_show'): Promise<ActionResult> {
  const me = await requireCrm()
  if (outcome !== 'held' && outcome !== 'no_show') return fail('Pick Held or No-show.')
  const { recordCreatorCallOutcome } = await import('@/lib/crm/creator-deal')
  if (!(await recordCreatorCallOutcome(dealId, outcome, me))) return fail('That deal could not be updated. Try again.')
  revalidatePath('/admin/crm/pipeline')
  revalidatePath(`/admin/crm/pipeline/${dealId}`)
  return ok()
}

export async function updateDeal(
  dealId: string,
  patch: {
    title?: string
    contactName?: string | null
    value?: number
    expectedCloseDate?: string | null
    source?: string | null
    /** Who holds the deal (SCAN-1385): someone on the deal's Space team. Null clears it. */
    ownerId?: string | null
  },
): Promise<ActionResult> {
  await requireCrm()
  const row: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (patch.ownerId !== undefined) {
    // The id arrives from a browser, so it is checked against the deal's own Space team, the same
    // people a follow-up can be handed to (SCAN-1379). Never trusted.
    const owner = (patch.ownerId ?? '').trim() || null
    if (owner) {
      const { data: deal } = await db().from('crm_deals').select('space_id').eq('id', dealId).maybeSingle()
      const spaceId = (deal as { space_id?: string | null } | null)?.space_id ?? null
      const team = spaceId ? await listSpaceTeam(spaceId) : []
      // Vera, the system account, can hold a lead too (SCAN-1391). She drafts; a person approves.
      const onTeam = team.some((p) => p.profileId === owner) || (await getVeraHolder())?.profileId === owner
      if (!onTeam) return fail('Pick someone on the team.')
    }
    row.owner_id = owner
  }
  if (patch.title !== undefined) {
    if (!patch.title.trim()) return fail('A deal needs a title.')
    row.title = patch.title.trim()
  }
  if (patch.contactName !== undefined) row.contact_name = patch.contactName?.trim() || null
  if (patch.value !== undefined) row.value = Number.isFinite(patch.value) ? patch.value : 0
  if (patch.expectedCloseDate !== undefined) row.expected_close_date = patch.expectedCloseDate || null
  if (patch.source !== undefined) row.source = patch.source?.trim() || null

  const { error } = await db().from('crm_deals').update(row as Database['public']['Tables']['crm_deals']['Update']).eq('id', dealId)
  if (error) return fail(error.message)
  revalidatePath('/admin/growth')
  revalidatePath(`/admin/crm/pipeline/${dealId}`)
  return ok()
}

export async function deleteDeal(dealId: string): Promise<ActionResult> {
  await requireCrm()
  const { error } = await db().from('crm_deals').delete().eq('id', dealId)
  if (error) return fail(error.message)
  revalidatePath('/admin/growth')
  return ok()
}

/**
 * Vera drafts the next touch for a lead she holds (SCAN-1391, owner ruling 2026-11-28). Returns the
 * text for a person to edit and save as a follow-up. It writes nothing and sends nothing.
 */
export async function draftNextTouch(dealId: string): Promise<ActionResult<{ draft: string }>> {
  await requireCrm()
  const rootId = (await loadRootSpaceId()) ?? undefined
  const deal = await getDeal(dealId, rootId)
  if (!deal) return fail('That card is not on this pipeline.')
  if (!deal.veraHolds) return fail('Hand this lead to Vera first.')
  const [stages, interactions] = await Promise.all([
    getStages(rootId),
    listInteractionsForPerson([deal.contact_id, deal.profile_id], 50),
  ])
  // Frequency's own and platform-level touches only, the same slice the card shows.
  const timeline = buildTimeline({ interactions: interactions.filter((i) => !i.spaceId || i.spaceId === rootId) }, 5)
  const newest = timeline[0]?.at ? new Date(timeline[0].at).getTime() : NaN
  const who = (deal.member?.display_name ?? deal.contact_name ?? deal.title).trim()
  const draft = await draftHeldLeadNextTouch({
    name: who.split(/\s+/)[0] || who,
    stage: stages.find((x) => x.id === deal.stage_id)?.name ?? 'Open',
    recent: timeline.map((e) => (e.direction === 'inbound' ? `From them: ${e.title}` : `To them: ${e.title}`)),
    daysSinceTouch: Number.isFinite(newest) ? Math.max(0, Math.floor((Date.now() - newest) / 86_400_000)) : null,
  })
  return ok({ draft })
}

// ── Activities & tasks ──────────────────────────────────────────────────────

export async function addActivity(input: {
  dealId: string
  kind: 'note' | 'call' | 'email' | 'meeting' | 'task'
  body: string
  dueAt?: string | null
  /** Who does the follow-up (SCAN-1379): someone on the deal's Space team, or null for nobody yet. */
  assigneeProfileId?: string | null
}): Promise<ActionResult> {
  const me = await requireCrm()
  const body = input.body?.trim()
  if (!body && input.kind !== 'task') return fail('Write something first.')
  if (input.kind === 'task') {
    // A task goes in crm_tasks, the one task table (HYG-251), on the deal's own Space.
    const { data: deal } = await db().from('crm_deals').select('space_id').eq('id', input.dealId).maybeSingle()
    const spaceId = (deal as { space_id?: string | null } | null)?.space_id ?? null
    // The holder must be on the deal's Space team, the same people the calendar and Inbox serve. The
    // id arrives from a browser, so it is checked here, never trusted.
    const assignee = (input.assigneeProfileId ?? '').trim() || null
    if (assignee) {
      const team = spaceId ? await listSpaceTeam(spaceId) : []
      if (!team.some((p) => p.profileId === assignee)) return fail('Pick someone on the team.')
    }
    const { error } = await db().from('crm_tasks').insert({
      deal_id: input.dealId,
      space_id: spaceId,
      assignee_profile_id: assignee,
      title: body || 'Task',
      status: 'open',
      due_at: input.dueAt || null,
      created_by: me,
    })
    if (error) return fail(error.message)
    revalidatePath(`/admin/crm/pipeline/${input.dealId}`)
    revalidatePath('/admin/growth')
    return ok()
  }
  const { error } = await db().from('crm_activities').insert({
    deal_id: input.dealId,
    kind: input.kind,
    body: body || '',
    due_at: null,
    created_by: me,
  })
  if (error) return fail(error.message)
  // A meeting with a time also lands on the team calendar (SCAN-1384), so the call holds its slot.
  // The note is already saved; if the calendar write fails the person is told, not left guessing.
  if (input.kind === 'meeting' && input.dueAt) {
    const onCalendar = await createCalendarEntryForDealMeeting({ dealId: input.dealId, startsAt: input.dueAt, body: body || '', createdBy: me })
    if (!onCalendar) {
      revalidatePath(`/admin/crm/pipeline/${input.dealId}`)
      return fail('The meeting note is saved, but it could not be added to the calendar. Add it on the calendar by hand.')
    }
  }
  revalidatePath(`/admin/crm/pipeline/${input.dealId}`)
  revalidatePath('/admin/growth')
  return ok()
}

export async function toggleTask(activityId: string, dealId: string, done: boolean): Promise<ActionResult> {
  await requireCrm()
  const now = new Date().toISOString()
  const { error } = await db()
    .from('crm_tasks')
    .update({ status: done ? 'done' : 'open', completed_at: done ? now : null, updated_at: now })
    .eq('id', activityId)
  if (error) return fail(error.message)
  revalidatePath(`/admin/crm/pipeline/${dealId}`)
  revalidatePath('/admin/growth')
  return ok()
}

export async function deleteActivity(activityId: string, dealId: string): Promise<ActionResult> {
  await requireCrm()
  // The id is a timeline item: an activity, or a task now kept in crm_tasks (HYG-251).
  const [{ error }, { error: taskError }] = await Promise.all([
    db().from('crm_activities').delete().eq('id', activityId),
    db().from('crm_tasks').delete().eq('id', activityId).is('plan_id', null),
  ])
  if (error || taskError) return fail((error ?? taskError)!.message)
  revalidatePath(`/admin/crm/pipeline/${dealId}`)
  return ok()
}
