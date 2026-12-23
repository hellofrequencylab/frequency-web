import 'server-only'
import { getMyProfileId } from '@/lib/auth'
import { getMindmapHandoff, receiveMindmapTaskRow, removeMindmapTaskRow } from '@/lib/crm/tasks'
import { listSeatedSpaces } from '@/lib/spaces/operated'
import { getCurrentTeamAccess } from '@/lib/spaces/team-access'
import type { TaskProposal, TaskReceipt } from '@/lib/mindmap-studio/task-handoff'

// CALENDAR'S SIDE OF "SEND A BRANCH AS A TO-DO" (the receiver lib/mindmap-studio/task-handoff.ts asked for).
//
// A to-do lands in ONE Space's Calendar, and the member says which. Nothing here guesses a Space: the
// screen offers the Spaces from listTaskSpaces, the member picks and confirms, and the id comes back with
// the request. A member with one eligible Space sees it already selected and still confirms.
//
// AUTHORITY IS RE-READ AT THE WRITE. The Space id is a request value, so every call asks
// getCurrentTeamAccess(spaceId, 'events') again: the signed-in person must hold a direct Team seat (or
// own the Space), the seat must reach Calendar ('events' is Calendar's function key), and the Space must
// be active. A suspended or archived Space, a paused or removed seat, or a role below the Space's Calendar
// setting is refused. The list a screen was drawn from grants nothing by itself.
//
// ONE TO-DO PER BRANCH. The proposal's key is the same every time the same branch is sent, and
// receive_mindmap_task (migration 20270403030000) holds one to-do per key under a lock. A retry, a second
// tab or a second Space choice gets the first to-do back.
//
// No meter is counted here: to-dos have no allowance row today. If one is added, the count belongs at
// this write through spaceAllowanceVerdict, like every other counted write.

/** Calendar's key in the Space function registry (lib/spaces/functions.ts). */
const CALENDAR_FUNCTION = 'events' as const
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const REFUSED: TaskReceipt = { status: 'refused', reason: 'space' }

type TaskSpace = { id: string; name: string }

/**
 * The Spaces whose Calendar the signed-in member may add a to-do to right now, by name. Each one is
 * checked with the same call the write makes, so the list and the write cannot disagree about a role.
 * FAIL-SAFE to an empty list, which the screen shows as "no Space to send to".
 */
export async function listTaskSpaces(): Promise<TaskSpace[]> {
  try {
    const profileId = await getMyProfileId()
    if (!profileId) return []
    const out: TaskSpace[] = []
    for (const space of await listSeatedSpaces(profileId)) {
      const access = await getCurrentTeamAccess(space.id, CALENDAR_FUNCTION)
      if (access && access.actor === profileId) out.push({ id: space.id, name: space.name })
    }
    return out
  } catch {
    return []
  }
}

/**
 * THE RECEIVER. Creates at most one to-do per proposal key, in the Space the member chose.
 *   created / duplicate  a to-do exists, and this is its id
 *   refused              no Space was chosen, or the member may not add to that Space's Calendar now
 *   held                 the hand-off table is not installed here, so nothing was created
 * Any other failure throws, and the caller answers "could not send, nothing was sent twice".
 */
export async function calendarTaskReceiver(proposal: TaskProposal, destination?: { spaceId?: string | null }): Promise<TaskReceipt> {
  const spaceId = typeof destination?.spaceId === 'string' ? destination.spaceId.trim().toLowerCase() : ''
  if (!UUID.test(spaceId)) return REFUSED
  const access = await getCurrentTeamAccess(spaceId, CALENDAR_FUNCTION)
  if (!access || access.space.id !== spaceId) return REFUSED
  const made = await receiveMindmapTaskRow({
    key: proposal.key, profileId: access.actor, spaceId: access.space.id, title: proposal.title, sourceRef: proposal.source.ref,
  })
  if (made.status === 'created' || made.status === 'duplicate') return made
  if (made.status === 'absent') return { status: 'held' }
  if (made.status === 'refused') return REFUSED
  throw new Error('mindmap task hand-off failed')
}

export type TaskRemoval = 'removed' | 'kept' | 'missing' | 'refused'

/**
 * UNDO. The sender takes back a to-do they sent, by its hand-off key.
 *   removed  the to-do is gone, and the branch can be sent again
 *   kept     the team has already finished or snoozed it, so it stays (they can remove it in Calendar)
 *   missing  there is no such to-do of theirs (never sent, already removed, or someone else's)
 *   refused  they no longer hold Calendar access on that Space
 * Authority is re-read here too: the Space comes from the stored receipt, never from the request.
 */
export async function removeSentTask(key: string): Promise<TaskRemoval> {
  if (!/^[a-f0-9]{64}$/.test(key)) return 'missing'
  const profileId = await getMyProfileId()
  if (!profileId) return 'refused'
  const receipt = await getMindmapHandoff(key)
  if (receipt === 'failed') throw new Error('mindmap task hand-off could not be read')
  if (!receipt || receipt.profileId !== profileId) return 'missing'
  const access = await getCurrentTeamAccess(receipt.spaceId, CALENDAR_FUNCTION)
  if (!access || access.actor !== profileId) return 'refused'
  const result = await removeMindmapTaskRow(key, profileId)
  if (result === 'failed') throw new Error('mindmap task hand-off could not be removed')
  return result
}
