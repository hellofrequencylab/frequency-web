'use server'

import { privateMaps, saveTeamMap, type Head, type Request, type Reply } from '@/lib/mindmap-studio/private-maps'
import type { Mindmap } from '@/lib/mindmap-studio/model'
import { removeTaskProposal, sendTaskProposal, type RemoveReply, type SendReply } from '@/lib/mindmap-studio/task-review'

// authz-ok: privateMaps verifies the authenticated user and current profile on every call.
export async function mapAction(profileId: string, request: Request): Promise<Reply> {
  return privateMaps(profileId, request)
}

// authz-ok: saveTeamMap reads the caller's own Team seat on the Space (getCurrentTeamAccess) before anything else and again just before the write, and takes the owner and the edit permission from the stored share, never from the browser.
/** Save a map someone else owns, where they let this Space's team edit it. */
export async function saveTeamMapAction(spaceId: string, mapId: string, head: Head, map: Mindmap): Promise<Reply> {
  return saveTeamMap(spaceId, mapId, head, map)
}

// authz-ok: sendTaskProposal reaches saved maps only through privateMaps, which verifies the authenticated user and current profile on every call.
export async function sendToDoAction(profileId: string, input: unknown): Promise<SendReply> {
  // The receiver is never taken from the browser: sendTaskProposal uses the one bound in task-handoff.ts.
  // The Space id in `input` is only a choice: Calendar's receiver re-reads the caller's Team seat on it.
  return sendTaskProposal(profileId, input)
}

// authz-ok: removeTaskProposal works the to-do out from the caller's own saved map (privateMaps verifies the authenticated user and current profile), and Calendar's removeSentTask re-reads the caller's Team seat on the stored Space before anything is removed.
export async function removeToDoAction(profileId: string, input: unknown): Promise<RemoveReply> {
  return removeTaskProposal(profileId, input)
}
