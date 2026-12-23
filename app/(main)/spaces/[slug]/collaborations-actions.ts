'use server'

// Collaborator spaces (ADR-799 §B) — the WRITES: request / accept / decline / revoke. Mirrors
// app/(main)/events/placement-actions.ts (request -> steward-approve), extended to the space<->space
// symmetric case: EITHER side initiates, the OTHER side's owner/admin approves; revoke is either side.
//
// AUTHZ (the table is service-role only, so these gates ARE the authority): every action re-derives the
// caller (getMyProfileId) and checks membership of the approver set (listSpaceCollaborationApprovers =
// owner + active admins) for the correct side. Fail-closed: an empty approver set (a read error) denies.

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getMyProfileId } from '@/lib/auth'
import { getSpaceById, getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import {
  loadCollaboration,
  listSpaceCollaborationApprovers,
  approverSideForRequest,
} from '@/lib/spaces/collaborations'
import { scheduleCollaboratorNotice } from '@/lib/collective/notices'
import { cancelOpenHoldsBetween } from '@/lib/spaces/venue-holds'
import { spaceCanHostCollaborators } from '@/lib/spaces/function-access'
import { collaboratorHostRefusal } from '@/lib/spaces/collaborator-host-gate'
import { checkHostedCollaboratorMeter } from '@/lib/spaces/counted-meters'

// The upgrade line shown when a lower-plan space tries to host collaborators (ADR-810).
// The wall word comes from featureWallLabel (LIVE-430). Collective is not a plan
// label (LIVE-228). The collaborator pays for their own space.

/** True when the signed-in caller is an owner/admin of `spaceId`. Fail-closed (false on no session /
 *  read error, since the approver set is empty then). */
async function viewerApprovesSpace(spaceId: string): Promise<boolean> {
  const profileId = await getMyProfileId()
  if (!profileId) return false
  const approvers = await listSpaceCollaborationApprovers(spaceId)
  return approvers.includes(profileId)
}

/** The typed admin handle for the writes (space_collaborations is in the generated types; ADR-246
 *  closed). The builder is chainable + awaitable, so an update can chain extra `.eq`/`.in` guards
 *  and the status transition stays atomic at the DB (the row updates only if it is still in the
 *  expected state), closing the read-then-write race. */
function collabTable() {
  return createAdminClient().from('space_collaborations')
}

async function revalidateSpaces(...spaceIds: string[]): Promise<void> {
  for (const id of spaceIds) {
    const space = await getSpaceById(id)
    if (space) {
      revalidatePath(`/spaces/${space.slug}`, 'layout')
      revalidatePath(`/spaces/${space.slug}/settings/collaborators`)
    }
  }
}

/**
 * Open a collaboration: `initiatingSpaceId` asks `partnerSpaceId` to collaborate, with `hostSide` saying
 * which of the two is the HOST (the venue/event) vs the collaborator (the guest business). Caller must be
 * an owner/admin of the INITIATING space. Both spaces must be `active`, and the HOST side must be on a
 * paid Business/Non Profit plan (ADR-810 — the guest pays for its own space, so hosting is free per guest
 * but needs a Business plan). If the caller ALSO approves the partner (one operator owns both), it
 * auto-accepts. A duplicate active row (unique index) is a no-op success. Fail-closed.
 *
 * INTERNAL (not exported): the only wired entry is requestCollaborationBySlug below, so this stays a
 * same-file helper rather than a public server-action endpoint (an unused export would still be
 * directly POSTable).
 */
async function requestCollaboration(
  initiatingSpaceId: string,
  partnerSpaceId: string,
  hostSide: 'initiator' | 'partner',
): Promise<ActionResult> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to manage collaborators.')
  if (hostSide !== 'initiator' && hostSide !== 'partner') return fail('Choose the host space.')
  if (initiatingSpaceId === partnerSpaceId) return fail('A space cannot collaborate with itself.')
  if (!(await viewerApprovesSpace(initiatingSpaceId))) return fail('You do not manage this space.')

  const [initiating, partner] = await Promise.all([getSpaceById(initiatingSpaceId), getSpaceById(partnerSpaceId)])
  if (!initiating || !partner) return fail('One of the spaces could not be found.')
  // Both sides must be an ACTIVE space (the collaborators function is universal; a suspended/archived
  // space cannot host or be hosted). Type is not restricted — a venue of any kind can host collaborators.
  for (const s of [initiating, partner]) {
    if (s.status !== 'active') return fail('Both spaces must be active to collaborate.')
  }

  const hostSpaceId = hostSide === 'initiator' ? initiatingSpaceId : partnerSpaceId
  const collaboratorSpaceId = hostSide === 'initiator' ? partnerSpaceId : initiatingSpaceId
  // FUNNEL GATE (ADR-810): the HOST (venue) side must be on a paid Business/Non Profit plan to host
  // collaborators. The collaborator (guest) just needs an active space. Enforced here so the wall holds
  // even if the actions are driven directly. While billing is OFF this grants (today's free behavior).
  const hostSpace = hostSide === 'initiator' ? initiating : partner
  if (!(await spaceCanHostCollaborators(hostSpace))) return fail(await collaboratorHostRefusal('space'))
  // THE COUNT (space_collaborators, LIVE-749): Business hosts 3, Collective unlimited. A pending
  // request holds its place.
  const meter = await checkHostedCollaboratorMeter(hostSpaceId)
  if (!meter.ok) return fail(meter.error)
  // One operator owning both sides can skip the approval round-trip.
  const autoAccept = await viewerApprovesSpace(partnerSpaceId)
  if (!(await viewerApprovesSpace(initiatingSpaceId))) return fail('You do not manage this space.')

  const { error } = await collabTable()
    .insert([
      {
        host_space_id: hostSpaceId,
        collaborator_space_id: collaboratorSpaceId,
        invited_by_space_id: initiatingSpaceId,
        requested_by: profileId,
        status: autoAccept ? 'accepted' : 'pending',
        ...(autoAccept ? { responded_at: new Date().toISOString(), responded_by: profileId } : {}),
      },
    ])
    .select('id')
    .maybeSingle()
  // 23505 = an active (pending/accepted) row already exists for this pair -> treat as success (idempotent).
  if (error && error.code !== '23505') return fail('Could not send the collaboration request. Try again.')

  if (!error && !autoAccept) scheduleCollaboratorNotice({ toId: partnerSpaceId, fromId: initiatingSpaceId, actorId: profileId, answer: 'request', was: 'none', asked: false })
  await revalidateSpaces(initiatingSpaceId, partnerSpaceId)
  return ok()
}

/** Invite a collaborator by their space URL or slug (the management surface's invite form). Resolves the
 *  slug to a space, then delegates to requestCollaboration. `hostSide` says whether THIS space is the host
 *  (default) or the guest business. Accepts a bare slug or a full /spaces/<slug> URL. */
export async function requestCollaborationBySlug(
  initiatingSpaceId: string,
  partnerSlug: string,
  hostSide: 'initiator' | 'partner' = 'initiator',
): Promise<ActionResult> {
  const clean = (partnerSlug ?? '').trim().replace(/^.*\/spaces\//, '').replace(/[/?#].*$/, '')
  if (!clean) return fail('Enter the space to invite.')
  const profileId = await getMyProfileId()
  const partner = await getVisibleSpaceBySlug(clean, profileId)
  if (!partner) return fail('Could not find that space. Check the link.')
  return requestCollaboration(initiatingSpaceId, partner.id, hostSide)
}

/** Approve a pending request. Caller must be owner/admin of the side that did NOT initiate it. */
export async function acceptCollaboration(collaborationId: string): Promise<ActionResult> {
  return respondToRequest(collaborationId, 'accepted')
}

/** Decline a pending request. Caller must be owner/admin of the non-initiating side. */
export async function declineCollaboration(collaborationId: string): Promise<ActionResult> {
  return respondToRequest(collaborationId, 'declined')
}

async function respondToRequest(collaborationId: string, next: 'accepted' | 'declined'): Promise<ActionResult> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to manage collaborators.')
  const row = await loadCollaboration(collaborationId)
  if (!row) return fail('Collaboration request not found.')
  if (row.status !== 'pending') return fail('This request has already been handled.')
  // Only the side that did NOT initiate may approve/decline.
  if (!(await viewerApprovesSpace(approverSideForRequest(row)))) return fail('You cannot respond to this request.')

  // FUNNEL GATE (ADR-810): re-check the HOST plan at ACCEPT time (a plan can lapse between request and
  // approval). Declining is never gated. While billing is OFF this grants (today's free behavior).
  if (next === 'accepted') {
    const [hostSpace, guest] = await Promise.all([
      getSpaceById(row.host_space_id), getSpaceById(row.collaborator_space_id),
    ])
    if (hostSpace?.status !== 'active' || guest?.status !== 'active') return fail('Both spaces must be active to collaborate.')
    if (!(await spaceCanHostCollaborators(hostSpace))) return fail(await collaboratorHostRefusal('space'))
    // The pending row being accepted already holds its place in the count.
    const meter = await checkHostedCollaboratorMeter(row.host_space_id, { alreadyCounted: true })
    if (!meter.ok) return fail(meter.error)
    if (!(await viewerApprovesSpace(approverSideForRequest(row)))) return fail('You cannot respond to this request.')
  }

  // Guard the status in the WHERE too: the row updates only if it is STILL pending, so a concurrent
  // decline/accept (or a revoke) cannot be overwritten by a stale read (atomic transition).
  const { data, error } = await collabTable()
    .update({ status: next, responded_at: new Date().toISOString(), responded_by: profileId })
    .eq('id', collaborationId)
    .eq('host_space_id', row.host_space_id)
    .eq('collaborator_space_id', row.collaborator_space_id)
    .eq('invited_by_space_id', row.invited_by_space_id)
    .eq('status', 'pending')
    .select('id').maybeSingle()
  if (error) return fail('Could not update the request. Try again.')
  if (!data) return fail('This request changed. Refresh and try again.')
  scheduleCollaboratorNotice({ toId: row.invited_by_space_id, fromId: approverSideForRequest(row), actorId: profileId, answer: next, was: 'pending', asked: true })

  await revalidateSpaces(row.host_space_id, row.collaborator_space_id)
  return ok()
}

/**
 * End a live (accepted) collaboration, or cancel a pending one. Caller must be an owner/admin of EITHER
 * party. status -> 'revoked' (a terminal state that frees a future re-request via the partial index).
 */
export async function revokeCollaboration(collaborationId: string): Promise<ActionResult> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to manage collaborators.')
  const row = await loadCollaboration(collaborationId)
  if (!row) return fail('Collaboration not found.')
  if (row.status !== 'pending' && row.status !== 'accepted') return fail('This collaboration is already ended.')
  const [managesHost, managesCollab] = await Promise.all([
    viewerApprovesSpace(row.host_space_id),
    viewerApprovesSpace(row.collaborator_space_id),
  ])
  if (!managesHost && !managesCollab) return fail('You cannot end this collaboration.')

  // Guard the status in the WHERE: only a still-live (pending/accepted) row is revoked, so a concurrent
  // decline/accept cannot be clobbered by a stale read.
  const { data, error } = await collabTable()
    .update({ status: 'revoked', responded_at: new Date().toISOString(), responded_by: profileId })
    .eq('id', collaborationId)
    .eq('host_space_id', row.host_space_id)
    .eq('collaborator_space_id', row.collaborator_space_id)
    .eq('status', row.status)
    .select('id').maybeSingle()
  if (error) return fail('Could not end the collaboration. Try again.')
  if (!data) return fail('This collaboration changed. Refresh and try again.')
  const [fromId, toId] = managesHost ? [row.host_space_id, row.collaborator_space_id] : [row.collaborator_space_id, row.host_space_id]
  scheduleCollaboratorNotice({ toId, fromId, actorId: profileId, answer: 'revoked', was: row.status, asked: fromId !== row.invited_by_space_id })

  // Cascade: cancel any open venue holds between the pair so an accepted hold never outlives the
  // relationship that authorized it (spacesHaveAcceptedCollaboration blocks NEW holds, but existing
  // ones would otherwise keep rendering with a live Cancel). Fail-safe inside, so it never blocks.
  await cancelOpenHoldsBetween(row.host_space_id, row.collaborator_space_id, profileId)

  await revalidateSpaces(row.host_space_id, row.collaborator_space_id)
  return ok()
}
