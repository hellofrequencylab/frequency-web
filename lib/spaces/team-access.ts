import 'server-only'
import { getMyProfileId } from '@/lib/auth'
import { spaceCapabilitiesFor } from './entitlements'
import { spaceFunctionAccess, type SpaceFunctionKey } from './functions'
import { readSpaceMembershipFresh } from './membership'
import { getSpaceById } from './store'

/** Current direct seat only. Never pass an actor or a role from a browser. Call again after
 * long operations, before writing or returning private data. The caller still enforces any
 * resource, subscription, consent or shift restrictions specific to the action. */
export async function getCurrentTeamAccess(spaceId: string, feature?: SpaceFunctionKey) {
  if (!spaceId) return null
  const actor = await getMyProfileId()
  if (!actor) return null
  return teamAccessFor(spaceId, actor, feature)
}

/**
 * The same rule for a NAMED person: the Space is active, and they own it or hold an active direct
 * seat. getCurrentTeamAccess is this with the signed-in person, and is what a request should call.
 *
 * Use this form only where there is no session to ask and the profile id comes from the server's own
 * records: a scheduled job, or a reader that is handed the member it is reading for (the Journey
 * Library). NEVER pass it an id that arrived in a request. It grants nothing by itself: the caller
 * still enforces what the action needs.
 */
export async function teamAccessFor(spaceId: string, actor: string, feature?: SpaceFunctionKey) {
  if (!spaceId || !actor) return null
  const space = await getSpaceById(spaceId)
  if (!space || space.id !== spaceId || space.status !== 'active') return null
  const owner = space.ownerProfileId === actor
  const seat = owner ? null : await readSpaceMembershipFresh(spaceId, actor)
  if (!owner && seat?.status !== 'active') return null
  const caps = spaceCapabilitiesFor(owner, seat?.role ?? null)
  if (feature === 'program') {
    const { spaceFunctionAccessLive } = await import('./function-access')
    if (!await spaceFunctionAccessLive(space, feature, caps.role)) return null
  } else if (feature !== undefined && !spaceFunctionAccess(space, feature, caps.role)) return null
  return { actor, space, ...caps }
}
