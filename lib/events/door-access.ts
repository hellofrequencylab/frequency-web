import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { isEventCohost } from '@/lib/events/cohosts'
import { getCurrentTeamAccess } from '@/lib/spaces/team-access'
import { resolveHostingSpaceIdFromRow } from './host-space'

// WHO MAY RUN AN EVENT'S DOOR. Three people and nobody else: the event's own host, an accepted
// cohost of this event, and Space staff who hold the Events feature on the event's own Space.
//
// The door does not ask for `event.editSettings`. For a Space event that capability says yes to
// anyone who may edit the Space profile (an editor or above, lib/core/load-capabilities.ts), whatever
// the Space set for Events, and it reads a membership that can be cached for the request. Admitting a
// person is checked against the Events feature, read fresh on every call.
//
// Deliberately not admitted here: platform staff, a Network's central admin, and a Circle leader who
// is neither host nor cohost. Each can be invited as a cohost. Deny is the default: a missing event,
// a missing Space, a failed read and an unknown role all answer null.

// WHY THE SERVICE-ROLE CLIENT (check:admin-client). doorAccess reads two columns of one event,
// host_id and space_id, on the service role, the same read lib/events/host-gate.ts already makes.
// A session read cannot serve this gate: events carries restrictive select policies
// (events_space_visible, events_module_enabled), so the row's visibility depends on the Space's own
// settings, and an accepted cohost need not be someone those policies show the event to. A gate that
// read through them would turn "may not see" into "no such event" and could not tell a cohost from a
// stranger. Nothing from the row leaves this file: the answer is a role name or null, the caller's
// profile id is resolved on the server, and nothing is written. Denial for the wrong actor is proven
// in app/(main)/scan/door/[slug]/door-gate.test.ts (plain editor, invited, declined and removed
// cohost, cohost of another event, staff without Events, a role revoked mid-scan, a second Space).

type DoorRole = 'host' | 'cohost' | 'events_staff'

// Only a current seat in the actual hosting Space can delegate scanning.
async function holdsEventsOnSpace(spaceId: string, profileId: string): Promise<boolean> {
  if (!spaceId || !profileId) return false
  try {
    const access = await getCurrentTeamAccess(spaceId, 'events')
    return access?.actor === profileId && access.space.id === spaceId
  } catch {
    return false
  }
}

/** The door role this person holds on this event now, or null. Never cached: call it again right
 *  before a write. Pass the caller's own profile id, resolved on the server. */
export async function doorAccess(eventId: string, profileId: string | null | undefined): Promise<DoorRole | null> {
  if (!eventId || !profileId) return null
  try {
    // space_id is newer than the generated types, so the row is read untyped.
    const { data } = await createAdminClient().from('events').select('host_id, space_id, host_space_id').eq('id', eventId).maybeSingle()
    const ev = data as { host_id: string | null; space_id: string | null; host_space_id: string | null } | null
    if (!ev) return null
    if (ev.host_id && ev.host_id === profileId) return 'host'
    // A pending or declined invite is not a cohost, and a removed one has no row.
    if (await isEventCohost(eventId, profileId)) return 'cohost'
    const spaceId = await resolveHostingSpaceIdFromRow(ev)
    if (spaceId && (await holdsEventsOnSpace(spaceId, profileId))) return 'events_staff'
    return null
  } catch {
    return null
  }
}
