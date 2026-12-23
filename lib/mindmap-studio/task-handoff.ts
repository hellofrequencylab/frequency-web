import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { calendarTaskReceiver, removeSentTask, type TaskRemoval } from '@/lib/calendar/mindmap-tasks'
import { privateMaps, signInAgain } from './private-maps'

/**
 * Mindmap Studio's side of "propose a task from one branch". Path A owns task creation.
 *
 * What crosses the boundary is exactly this object and nothing else: the title the owner approved,
 * a reference that only the owner can resolve, and a key that is the same every time the same
 * branch is handed off. The map, its notes, links and other ideas never travel.
 *
 * REQUEST FOR PATH A (producer: Mindmap Studio, consumer: Calendar tasks)
 *   Accept a TaskProposal for the signed-in member and create at most one task per `key`.
 *   A repeat with the same key returns the first task and changes nothing.
 *   Show the source by calling resolveTaskSource(profileId, source.ref) for the current viewer.
 *   Never store or display anything about the source beyond what that call returns.
 *   Contract test to pass: "a repeated handoff makes one task" in private-maps.test.ts, run
 *   against the real receiver in place of stubTaskReceiver().
 *
 * ANSWERED: Calendar's receiver is lib/calendar/mindmap-tasks.ts (calendarTaskReceiver), bound below.
 * The proposal is unchanged. The one thing added beside it is the DESTINATION: the Space whose
 * Calendar gets the to-do. The member picks it on the review screen; it is never guessed, and the
 * receiver re-reads the member's Calendar access on that Space at the moment it writes.
 */
const refPattern = /^mindmap-studio:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):([a-z0-9_-]{1,48})$/i
export const taskProposalSchema = z.object({
  version: z.literal(1),
  key: z.string().regex(/^[a-f0-9]{64}$/),
  title: z.string().trim().min(1).max(100),
  source: z.object({ app: z.literal('mindmap-studio'), ref: z.string().regex(refPattern) }).strict(),
}).strict()
export type TaskProposal = z.infer<typeof taskProposalSchema>
export type TaskReceipt =
  | { status: 'created' | 'duplicate'; taskId: string }
  | { status: 'held' }
  /** No Space was chosen, or the member may not add to that Space's Calendar right now. Nothing was created. */
  | { status: 'refused'; reason: 'space' }
/** Where the to-do should land. Chosen by the member, checked again by the receiver. */
type TaskDestination = { spaceId?: string | null }
export type TaskReceiver = (proposal: TaskProposal, destination?: TaskDestination) => Promise<TaskReceipt>
type HandoffReply =
  | { type: 'proposed'; proposal: TaskProposal; receipt: TaskReceipt }
  /** `reason` lets a screen pick the right recovery: sign in again, reload the map, or fix the title. */
  | { type: 'error'; message: string; reason?: 'denied' | 'changed' | 'title' }

/** A closed door: nothing is created and nothing is stored. Kept for a surface that must stay off,
 * and so a screen can tell whether sending is connected (taskReceiver !== heldTaskReceiver). */
export const heldTaskReceiver: TaskReceiver = async () => ({ status: 'held' })

/**
 * PATH A BOUNDARY. This one binding is the whole connection between Mindmap Studio and task
 * creation. Everything on the Mindmap side (the review screen at /apps/mindmap-studio/to-dos, its
 * action and sendTaskProposal) already calls it. It is Calendar's receiver now; binding
 * heldTaskReceiver here again switches sending off and changes nothing else.
 */
export const taskReceiver: TaskReceiver = calendarTaskReceiver

/** SIMULATION of Path A's receiver, for tests only. One task per key, kept in memory. */
export function stubTaskReceiver() {
  const tasks = new Map<string, { taskId: string; proposal: TaskProposal }>()
  const receive: TaskReceiver = async input => {
    const proposal = taskProposalSchema.parse(input)
    const known = tasks.get(proposal.key)
    if (known) return { status: 'duplicate', taskId: known.taskId }
    const taskId = 'stub-task-' + (tasks.size + 1)
    tasks.set(proposal.key, { taskId, proposal })
    return { status: 'created', taskId }
  }
  return { receive, tasks }
}

const fail = (message: string, reason?: 'denied' | 'changed' | 'title'): HandoffReply => ({ type: 'error', message, ...(reason ? { reason } : {}) })
const missing = 'Save this map, then propose the to-do from the saved branch.'

/** Find one idea in the caller's own saved maps. privateMaps authenticates on every call and
 * can only see the caller's folder, so another account's map is simply not found. */
async function ownIdea(profileId: string, mapId: string, ideaId: string) {
  const listed = await privateMaps(profileId, { type: 'list' })
  if (listed.type !== 'list') return null
  for (const item of listed.items) {
    const read = await privateMaps(profileId, { type: 'read', slot: item.slot, revision: item.revision })
    if (read.type !== 'read' || read.entry.mapId !== mapId) continue
    const idea = read.entry.map.ideas.find(n => n.id === ideaId)
    return idea ? { slot: item.slot, label: idea.label } : null
  }
  return null
}

type BranchInput = { slot: number; ideaId: string; mapId?: string }

/** The reference and key of one branch in the caller's own saved map, or why there is none. The
 * key is the same for the same branch whatever the title or the revision. */
async function ownBranch(profileId: string, input: BranchInput): Promise<{ ref: string; key: string } | HandoffReply> {
  const listed = await privateMaps(profileId, { type: 'list' })
  if (listed.type !== 'list') return listed.type === 'error' ? fail(listed.message, listed.message === signInAgain ? 'denied' : undefined) : fail(missing)
  const item = listed.items.find(v => v.slot === input.slot)
  const read = item && await privateMaps(profileId, { type: 'read', slot: item.slot, revision: item.revision })
  if (!item) return fail(missing, 'changed')
  if (!read || read.type !== 'read') return fail(missing)
  if (!read.entry.mapId) return fail(missing, 'changed')
  // A place can be emptied and reused, and idea ids repeat between maps. When the caller says
  // which map it reviewed, a different map now saved in that place is refused.
  if (input.mapId !== undefined && input.mapId.toLowerCase() !== read.entry.mapId) return fail(missing, 'changed')
  if (!read.entry.map.ideas.some(n => n.id === input.ideaId)) return fail(missing, 'changed')
  const ref = 'mindmap-studio:' + read.entry.mapId + ':' + input.ideaId
  // Same branch, same key, whatever the title or the revision. A replay cannot make a second task.
  return { ref, key: createHash('sha256').update('mindmap-studio/task/v1/' + ref).digest('hex') }
}

/** Build the proposal for one saved branch and pass it to the receiver, with the Space the
 * member chose. The Space travels beside the proposal, never inside it. */
export async function proposeTask(
  profileId: string, input: BranchInput & { title: string; spaceId?: string }, receiver: TaskReceiver = taskReceiver,
): Promise<HandoffReply> {
  try {
    const title = z.string().trim().min(1).max(100).safeParse(input.title)
    if (!title.success) return fail('Give the to-do a title of up to 100 characters.', 'title')
    const branch = await ownBranch(profileId, input)
    if ('type' in branch) return branch
    const proposal = taskProposalSchema.parse({ version: 1, key: branch.key, title: title.data, source: { app: 'mindmap-studio', ref: branch.ref } })
    return { type: 'proposed', proposal, receipt: await receiver(proposal, { spaceId: input.spaceId ?? null }) }
  } catch {
    return fail('Could not prepare this to-do. Your map has not changed.')
  }
}

type WithdrawReply = { type: 'withdrawn'; result: TaskRemoval } | Extract<HandoffReply, { type: 'error' }>
export type TaskRemover = (key: string) => Promise<TaskRemoval>

/** UNDO: take back the to-do sent from one saved branch. The key is worked out again from the
 * caller's own map, so nobody can name a to-do that did not come from a branch they own. */
export async function withdrawTask(profileId: string, input: BranchInput, remover: TaskRemover = removeSentTask): Promise<WithdrawReply> {
  try {
    const branch = await ownBranch(profileId, input)
    if ('type' in branch) return branch as Extract<HandoffReply, { type: 'error' }>
    return { type: 'withdrawn', result: await remover(branch.key) }
  } catch {
    return fail('Could not remove this to-do. Nothing else changed.') as Extract<HandoffReply, { type: 'error' }>
  }
}

/** What a task may show about where it came from, decided for the current viewer each time. */
export async function resolveTaskSource(profileId: string, ref: string): Promise<
  { status: 'ok'; label: string; href: string } | { status: 'unavailable' }
> {
  try {
    const parts = refPattern.exec(ref)
    const found = parts && await ownIdea(profileId, parts[1].toLowerCase(), parts[2])
    return found ? { status: 'ok', label: found.label, href: '/apps/mindmap-studio' } : { status: 'unavailable' }
  } catch {
    return { status: 'unavailable' }
  }
}
