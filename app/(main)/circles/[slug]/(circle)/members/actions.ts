'use server'

// Setting a member's circle role (ADR-1014) — the ONE write path for the ladder in
// lib/core/circle-roles.ts. There is no second one: the picker on the Members tab calls
// this, and this is the only place in the app that writes `memberships.volunteer_role`
// after a circle is created.
//
// THE GATE IS THE CAPABILITY, NOT THE UI. `circle.manageRoles` is resolved server-side
// from the live circle on every call, so hiding the picker is an affordance and this is the
// law. An Admin (`volunteer_role='guide'`) holds every other circle management capability
// and provably not this one, so an Admin cannot re-rank anybody, including themselves.
//
// THE LAST-OWNER GUARD. Ownership is `circles.host_id` and nothing else. This action never
// writes that column and refuses outright to touch the owner's membership row, so no
// sequence of calls can leave a circle with zero owners, and no other member can demote the
// owner. Passing the circle on is a transfer, a different act with a different action, and
// it is deliberately not reachable from here.

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getMyProfileId } from '@/lib/auth'
import { getCircleCapabilities } from '@/lib/core/load-capabilities'
import { logAdminAction } from '@/lib/admin/audit'
import { ok, fail, type ActionResult } from '@/lib/action-result'
import { CIRCLE_ROLE_STORED_VALUE, circleRoleFromStoredValue, isAssignableCircleRole } from '@/lib/core/circle-roles'
import { readmitCircleMemberRow, removeCircleMemberRow } from '@/lib/circles/removal'
import { promoteFromWaitlist } from '@/lib/events/capacity'
import { notifyPromotedSeat } from '@/lib/events/waitlist-notify'

/**
 * Set one member's role in one circle. Returns the plain-language outcome; the picker
 * renders it inline rather than throwing, because "you cannot change the Host's role" is an
 * answer, not a crash.
 */
export async function setCircleMemberRole(
  circleId: string,
  targetProfileId: string,
  role: string,
): Promise<ActionResult> {
  const myProfileId = await getMyProfileId()
  if (!myProfileId) return fail('Sign in to change roles.')
  if (!circleId || !targetProfileId) return fail('Missing the circle or the member.')

  // Fail closed on anything that is not one of the three assignable rungs. 'host' is not on
  // that list on purpose, so a client asking to mint an owner is rejected here.
  if (!isAssignableCircleRole(role)) return fail("That's not a role you can set.")

  const admin = createAdminClient()
  const { data: circle } = await admin
    .from('circles')
    .select('id, slug, host_id')
    .eq('id', circleId)
    .maybeSingle()
  if (!circle) return fail('Circle not found.')

  // Re-resolved per request against the live circle, never trusted from the client.
  const caps = await getCircleCapabilities(circle.id)
  if (!caps.has('circle.manageRoles')) return fail('Only the Host sets roles in this circle.')

  // THE LAST-OWNER GUARD. The owner's standing lives on circles.host_id, so a role change
  // could not actually remove it, but letting the control fire would print a demotion the
  // circle does not honour. Refuse, and say why.
  if (circle.host_id && targetProfileId === circle.host_id) {
    return fail('The Host holds the circle. Pass the circle on to change who that is.')
  }

  // TENANCY: the target must be an active member of THIS circle. Without this an id from
  // another circle would be written into this one's roster.
  const { data: membership } = await admin
    .from('memberships')
    .select('id, status')
    .eq('circle_id', circle.id)
    .eq('profile_id', targetProfileId)
    .maybeSingle()
  if (!membership || membership.status !== 'active') {
    return fail('That person is not in this circle.')
  }

  const { error } = await admin
    .from('memberships')
    .update({ volunteer_role: CIRCLE_ROLE_STORED_VALUE[role] })
    .eq('id', membership.id)
  if (error) return fail("Couldn't save that role. Try again.")

  await logAdminAction({
    actorId: myProfileId,
    action: 'circle.role.set',
    targetType: 'membership',
    targetId: membership.id,
    detail: { circleId: circle.id, profileId: targetProfileId, role },
  })

  revalidatePath(`/circles/${circle.slug}/members`)
  revalidatePath(`/circles/${circle.slug}`)
  return ok()
}

// ── Removing someone from a circle (Path B Circles) ─────────────────────────────────────────────
//
// THE GATE is `circle.moderate`, the same principals who already moderate the circle's posts. An
// Admin or a Moderator is removed only by someone who can also re-rank them (`circle.manageRoles`),
// so a Moderator cannot remove the person who appointed them. The Host is never removable here: a
// circle changes hands through a transfer. Removing yourself is Leave, not this.
//
// THE WRITE is one database call (remove_circle_member, migration 20270402040000): it locks the
// circle, deletes the membership, remembers the removal, switches off the invite links the person
// made and gives up their seats at the circle's coming members-only gatherings. Asking twice is safe
// and says so. Every way back in (a saved invite link, a QR code, Join, a paid tier's grant) is
// refused by the database until someone lets them back in.

/** Remove one person from one circle. */
export async function removeCircleMember(
  circleId: string,
  targetProfileId: string,
): Promise<ActionResult<{ alreadyRemoved: boolean }>> {
  const myProfileId = await getMyProfileId()
  if (!myProfileId) return fail('Sign in to manage this circle.')
  if (!circleId || !targetProfileId) return fail('Missing the circle or the member.')
  if (targetProfileId === myProfileId) return fail('To step out yourself, use Leave circle.')

  const admin = createAdminClient()
  const { data: circle } = await admin
    .from('circles')
    .select('id, slug, host_id')
    .eq('id', circleId)
    .maybeSingle()
  if (!circle) return fail('Circle not found.')

  const caps = await getCircleCapabilities(circle.id)
  if (!caps.has('circle.moderate')) return fail('Only the people who run this circle can remove someone.')
  if (circle.host_id && targetProfileId === circle.host_id) {
    return fail('The Host holds the circle. Pass the circle on to change who that is.')
  }

  const { data: membership } = await admin
    .from('memberships')
    .select('id, volunteer_role')
    .eq('circle_id', circle.id)
    .eq('profile_id', targetProfileId)
    .maybeSingle()
  const rung = circleRoleFromStoredValue((membership as { volunteer_role?: string | null } | null)?.volunteer_role ?? null)
  if (rung !== 'member' && !caps.has('circle.manageRoles')) {
    return fail('Only the Host removes an Admin or a Moderator.')
  }

  let result: Awaited<ReturnType<typeof removeCircleMemberRow>>
  try {
    result = await removeCircleMemberRow(admin, circle.id, targetProfileId, myProfileId)
  } catch (e) {
    console.error('[circles] remove member failed', e)
    return fail("Couldn't remove them. Try again.")
  }
  if (result.outcome === 'is_host') return fail('The Host holds the circle. Pass the circle on to change who that is.')
  if (result.outcome === 'no_circle') return fail('Circle not found.')
  if (result.outcome === 'not_member') return fail('That person is not in this circle.')

  if (result.outcome === 'removed') {
    // A confirmed seat they gave up goes to the next person waiting, who is told (the same pair a
    // member's own withdrawal runs). Best-effort: the removal already stands.
    for (const eventId of result.freedEventIds) {
      const promoted = await promoteFromWaitlist(eventId).catch((e) => { console.error('[circles] waitlist', e); return null })
      if (promoted) await notifyPromotedSeat(promoted, eventId).catch((e) => console.error('[circles] waitlist notify', e))
    }
    await logAdminAction({
      actorId: myProfileId,
      action: 'circle.member.removed',
      targetType: 'circle',
      targetId: circle.id,
      detail: { profileId: targetProfileId, freedEventIds: result.freedEventIds },
    })
  }

  revalidatePath(`/circles/${circle.slug}/members`)
  revalidatePath(`/circles/${circle.slug}`, 'layout')
  return ok({ alreadyRemoved: result.outcome === 'already_removed' })
}

/** Let a removed person join again. Adds nobody: they come back through a door like anyone else. */
export async function readmitCircleMember(circleId: string, targetProfileId: string): Promise<ActionResult> {
  const myProfileId = await getMyProfileId()
  if (!myProfileId) return fail('Sign in to manage this circle.')
  if (!circleId || !targetProfileId) return fail('Missing the circle or the person.')

  const admin = createAdminClient()
  const { data: circle } = await admin.from('circles').select('id, slug').eq('id', circleId).maybeSingle()
  if (!circle) return fail('Circle not found.')
  const caps = await getCircleCapabilities(circle.id)
  if (!caps.has('circle.moderate')) return fail('Only the people who run this circle can do that.')

  try {
    await readmitCircleMemberRow(admin, circle.id, targetProfileId)
  } catch (e) {
    console.error('[circles] readmit failed', e)
    return fail("Couldn't save that. Try again.")
  }
  await logAdminAction({
    actorId: myProfileId,
    action: 'circle.member.readmitted',
    targetType: 'circle',
    targetId: circle.id,
    detail: { profileId: targetProfileId },
  })
  revalidatePath(`/circles/${circle.slug}/members`)
  return ok()
}
