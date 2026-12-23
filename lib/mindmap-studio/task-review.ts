import 'server-only'
import { z } from 'zod'
import { MAX_SLOTS } from './capacity'
import { layout } from './model'
import { privateMaps, signInAgain } from './private-maps'
import { proposeTask, taskReceiver, withdrawTask, type TaskReceiver, type TaskRemover } from './task-handoff'

/**
 * The server side of the to-do review screen (/apps/mindmap-studio/to-dos): what the screen is
 * given to show, and what one press of "Send to-do" does.
 *
 * The screen never receives notes, links, the account id or a revision token. It gets branch
 * labels to word a title from. Sending goes through proposeTask, so the only thing that leaves
 * Mindmap Studio is the TaskProposal described in task-handoff.ts.
 */
type ReviewMap = { slot: number; title: string; savedAt: string }
export type ReviewBranch = { id: string; label: string; depth: number; under: string }
export type Review =
  /** No map chosen yet. An empty list is the "save a map first" state. */
  | { state: 'choose'; maps: ReviewMap[] }
  | { state: 'ready'; map: ReviewMap & { mapId: string; revision: number }; branches: ReviewBranch[] }
  /** Saved before maps had an identity. Saving it once more makes it usable here. */
  | { state: 'resave'; map: ReviewMap }
  /** Not there for this account: removed, never saved, or someone else's. All look the same. */
  | { state: 'missing' }
  /** The signed-in account is not the one this page was opened for. */
  | { state: 'denied' }
  /** Saved maps could not be read. Nothing is known, so nothing is shown. */
  | { state: 'unavailable' }

export async function loadTaskReview(profileId: string, slot: number | null): Promise<Review> {
  try {
    const listed = await privateMaps(profileId, { type: 'list' })
    if (listed.type !== 'list') return { state: listed.type === 'error' && listed.message === signInAgain ? 'denied' : 'unavailable' }
    if (slot === null) return { state: 'choose', maps: listed.items.map(({ slot, title, savedAt }) => ({ slot, title, savedAt })) }
    const item = listed.items.find(v => v.slot === slot)
    if (!item) return { state: 'missing' }
    const read = await privateMaps(profileId, { type: 'read', slot: item.slot, revision: item.revision })
    if (read.type !== 'read') return { state: read.type === 'error' && read.message === signInAgain ? 'denied' : 'unavailable' }
    const { entry } = read
    const map = { slot: entry.slot, title: entry.map.ideas[0].label, savedAt: entry.savedAt }
    if (!entry.mapId) return { state: 'resave', map }
    // Folding is how the owner left the map looking. Every branch can still become a to-do.
    const open = { ...entry.map, ideas: entry.map.ideas.map(n => ({ ...n, folded: false })) }
    const label = new Map(open.ideas.map(n => [n.id, n.label]))
    const branches = layout(open).filter(n => n.parent !== null)
      .map(n => ({ id: n.id, label: n.label, depth: n.depth, under: label.get(n.parent!) ?? '' }))
    return { state: 'ready', map: { ...map, mapId: entry.mapId, revision: entry.revision }, branches }
  } catch {
    return { state: 'unavailable' }
  }
}

const sendSchema = z.object({
  slot: z.number().int().min(1).max(MAX_SLOTS), mapId: z.string().uuid(),
  ideaId: z.string().regex(/^[a-z0-9_-]{1,48}$/i), title: z.string().max(2000),
  // The Space whose Calendar gets the to-do. The member chooses it; the receiver checks it again.
  spaceId: z.string().uuid().optional(),
}).strict()
const receiptSchema = z.object({ status: z.enum(['created', 'duplicate', 'held', 'refused']) })
export type SendReply =
  | { type: 'sent'; status: 'created' | 'duplicate' | 'held' }
  | { type: 'error'; reason: 'denied' | 'changed' | 'title' | 'space' | 'unavailable'; message: string }
export const sendMessages = {
  denied: signInAgain,
  changed: 'This map has changed since you opened this page. Nothing was sent. Reload to see its branches as they are now.',
  title: 'Give the to-do a title of up to 100 characters.',
  space: 'You cannot add to-dos to that Space\'s Calendar right now. Nothing was sent. Choose a Space where you are on the Team, then send again.',
  unavailable: 'Could not send this to-do. Nothing was sent twice and your map has not changed. Try again.',
} as const
const refuse = (reason: keyof typeof sendMessages): SendReply => ({ type: 'error', reason, message: sendMessages[reason] })

/** One press of "Send to-do". Safe to repeat: the same branch always carries the same key, so a
 * second press, a second tab or a retry after a failure cannot make a second to-do. The reply
 * says what happened and nothing else. */
export async function sendTaskProposal(profileId: string, input: unknown, receiver: TaskReceiver = taskReceiver): Promise<SendReply> {
  try {
    const parsed = sendSchema.safeParse(input)
    if (!parsed.success) return refuse('changed')
    const reply = await proposeTask(profileId, parsed.data, receiver)
    if (reply.type === 'error') return refuse(reply.reason ?? 'unavailable')
    const { status } = receiptSchema.parse(reply.receipt)
    return status === 'refused' ? refuse('space') : { type: 'sent', status }
  } catch {
    return refuse('unavailable')
  }
}

const removeSchema = sendSchema.omit({ title: true, spaceId: true }).strict()
export type RemoveReply =
  | { type: 'removed' }
  /** The to-do is still there: the team already finished or snoozed it. */
  | { type: 'kept'; message: string }
  | { type: 'error'; reason: 'denied' | 'changed' | 'space' | 'missing' | 'unavailable'; message: string }
export const removeMessages = {
  kept: 'The team has already picked this to-do up, so it stays. Ask them to remove it in Calendar.',
  space: 'You no longer have Calendar access in that Space, so this to-do stays. Ask its team to remove it.',
  missing: 'There is no to-do from this branch to remove. Nothing changed.',
  unavailable: 'Could not remove this to-do. Nothing else changed. Try again.',
} as const

/** One press of "Undo". Safe to repeat: a second press finds nothing to remove and says so. */
export async function removeTaskProposal(profileId: string, input: unknown, remover?: TaskRemover): Promise<RemoveReply> {
  const error = (reason: 'denied' | 'changed' | 'space' | 'missing' | 'unavailable'): RemoveReply => ({
    type: 'error', reason,
    message: reason === 'denied' ? sendMessages.denied : reason === 'changed' ? sendMessages.changed : removeMessages[reason],
  })
  try {
    const parsed = removeSchema.safeParse(input)
    if (!parsed.success) return error('changed')
    const reply = await withdrawTask(profileId, parsed.data, remover)
    if (reply.type === 'error') return error(reply.reason === 'denied' || reply.reason === 'changed' ? reply.reason : 'unavailable')
    if (reply.result === 'removed') return { type: 'removed' }
    if (reply.result === 'kept') return { type: 'kept', message: removeMessages.kept }
    return error(reply.result === 'refused' ? 'space' : 'missing')
  } catch {
    return error('unavailable')
  }
}
