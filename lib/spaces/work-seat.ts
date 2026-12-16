// THE TWO SEATS THAT DO WORK IN A SPACE (Projects redesign build brief 2026-12-15, step 6). The team
// (Admins and Editors) runs every project. A Collaborator holds the `viewer` seat: they work on the
// projects they are on and nothing else, add to-dos there, and tick only their own. Pure, so the page,
// the actions and the tests all ask the same two questions.

import type { SpaceRole } from './membership-core'

export type WorkSeat = 'team' | 'collaborator'

export function workSeat(caps: { canEditProfile: boolean; role: SpaceRole | null }): WorkSeat | null {
  if (caps.canEditProfile) return 'team'
  return caps.role === 'viewer' ? 'collaborator' : null
}

/** May this person tick or move this to-do? The team may move any; a Collaborator only their own. */
export function mayChangeTodo(seat: WorkSeat | null, viewerId: string | null, assigneeId: string | null): boolean {
  if (seat === 'team') return true
  return seat === 'collaborator' && !!viewerId && viewerId === assigneeId
}
