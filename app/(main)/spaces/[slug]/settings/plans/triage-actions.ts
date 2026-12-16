'use server'

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { recordPlanActivity } from '@/lib/calendar/plan-activity-store'
import { notifyPlanMoment } from '@/lib/calendar/plan-notify'
import { isInTriage, parsePlanInput } from '@/lib/calendar/plans'
import { archiveSpacePlanRows, getSpacePlan, insertSpacePlan, updateSpacePlan } from '@/lib/calendar/plans-store'
import { getSpaceTeam } from '@/lib/spaces/content-data'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { mayTriage } from '@/lib/calendar/triage'

// TRIAGE (Projects redesign build brief 2026-12-15, step 5; owner ruling: "New Feature requests wait in
// Triage, out of every other view, until accepted"). A Feature request is a project of type `feature`
// with no accepted_at. Admins and Editors file and answer them; a Collaborator does neither (owner
// ruling: "Collaborators cannot file requests"). Every write runs on the caller's own session, so the
// project's row policy is the lock, and each answer is written to the project's record.

const DENIED = 'You do not have access to this Space.'
const GONE = 'That request is no longer waiting.'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function resolveTriager(slug: string) {
  if (typeof slug !== 'string') return null
  const caller = await getCallerProfile()
  if (!caller?.id) return null
  const space = await getVisibleSpaceBySlug(slug, caller.id)
  if (!space) return null
  const caps = await getSpaceCapabilities(space, caller.id)
  if (!caps.canEditProfile || !mayTriage(caps.role, caps.isAdmin) || !spaceFunctionAccess(space, 'events', caps.role)) return null
  return { space, profileId: caller.id }
}

/** The request, only while it is still waiting in this Space. */
async function waitingRequest(spaceId: string, planId: string) {
  if (typeof planId !== 'string' || !UUID_RE.test(planId)) return null
  const plan = await getSpacePlan(spaceId, planId)
  return plan && !plan.archivedAt && isInTriage(plan) ? plan : null
}

function revalidate(slug: string) {
  revalidatePath(`/spaces/${slug}/settings/plans`)
}

/** File a request. It is born waiting in Triage: a Feature request with no accepted_at. */
export async function fileRequest(slug: string, rawTitle: unknown, rawNotes: unknown): Promise<ActionResult<{ id: string }>> {
  const who = await resolveTriager(slug)
  if (!who) return fail(DENIED)
  const parsed = parsePlanInput({ title: typeof rawTitle === 'string' ? rawTitle : '', notes: typeof rawNotes === 'string' ? rawNotes : '', stage: 'plan', targetKind: 'feature', links: [], files: [] })
  if ('error' in parsed) return fail(parsed.error === 'Give the Plan a title.' ? 'Say what you are asking for.' : parsed.error)
  const res = await insertSpacePlan(who.space.id, parsed.data, who.profileId)
  if ('error' in res) return fail('The request could not be filed.')
  await recordPlanActivity({ planId: res.data.id, actorProfileId: who.profileId, actorSpaceId: who.space.id, kind: 'field', summary: `Filed the request "${parsed.data.title}".` })
  revalidate(slug)
  return ok({ id: res.data.id })
}

/** Accept a request: it gets an owner, becomes Active and leaves Triage. The new owner hears at once. */
export async function acceptRequest(slug: string, planId: string, rawOwnerId: unknown): Promise<ActionResult<void>> {
  const who = await resolveTriager(slug)
  if (!who) return fail(DENIED)
  const plan = await waitingRequest(who.space.id, planId)
  if (!plan) return fail(GONE)
  const team = await getSpaceTeam(who.space.id)
  const owner = team.find((m) => m.profileId === rawOwnerId)
  if (!owner) return fail('Pick who owns it from your team.')
  const res = await updateSpacePlan(who.space.id, planId, { accepted_at: new Date().toISOString(), status: 'active', owner_profile_id: owner.profileId })
  if ('error' in res) return fail(GONE)
  await recordPlanActivity({ planId, actorProfileId: who.profileId, actorSpaceId: who.space.id, kind: 'field', summary: `Accepted the request. ${owner.name} owns it.` })
  if (owner.profileId !== who.profileId) {
    await notifyPlanMoment({ event: 'plan.owner', planId, planTitle: plan.title, hostSpaceId: who.space.id, actorProfileId: who.profileId, ownerProfileId: owner.profileId })
  }
  revalidate(slug)
  return ok()
}

/** Not now: the request is answered and put away as Deferred, where Projects still lists it. */
export async function deferRequest(slug: string, planId: string): Promise<ActionResult<void>> {
  const who = await resolveTriager(slug)
  if (!who) return fail(DENIED)
  if (!(await waitingRequest(who.space.id, planId))) return fail(GONE)
  const res = await updateSpacePlan(who.space.id, planId, { accepted_at: new Date().toISOString(), status: 'deferred' })
  if ('error' in res) return fail(GONE)
  await recordPlanActivity({ planId, actorProfileId: who.profileId, actorSpaceId: who.space.id, kind: 'field', summary: 'Answered the request: not now. It is Deferred.' })
  revalidate(slug)
  return ok()
}

/** Won't do: the request is archived. `restoreRequest` is the Undo. */
export async function declineRequest(slug: string, planId: string): Promise<ActionResult<void>> {
  const who = await resolveTriager(slug)
  if (!who) return fail(DENIED)
  if (!(await waitingRequest(who.space.id, planId))) return fail(GONE)
  const res = await archiveSpacePlanRows(who.space.id, planId)
  if ('error' in res) return fail(res.error)
  await recordPlanActivity({ planId, actorProfileId: who.profileId, actorSpaceId: who.space.id, kind: 'field', summary: "Answered the request: won't do. It is archived." })
  revalidate(slug)
  return ok()
}

/** Undo a Won't do: the request comes back to Triage, still unanswered. */
export async function restoreRequest(slug: string, planId: string): Promise<ActionResult<void>> {
  const who = await resolveTriager(slug)
  if (!who) return fail(DENIED)
  if (typeof planId !== 'string' || !UUID_RE.test(planId)) return fail(GONE)
  const plan = await getSpacePlan(who.space.id, planId)
  if (!plan || !plan.archivedAt || !isInTriage(plan)) return fail('That request cannot be brought back.')
  const res = await updateSpacePlan(who.space.id, planId, { archived_at: null })
  if ('error' in res) return fail('That request cannot be brought back.')
  await recordPlanActivity({ planId, actorProfileId: who.profileId, actorSpaceId: who.space.id, kind: 'field', summary: 'Brought the request back to Triage.' })
  revalidate(slug)
  return ok()
}
