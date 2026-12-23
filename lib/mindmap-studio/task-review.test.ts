import { beforeEach, describe, expect, it, vi } from 'vitest'
import { editIdea, parseNotes } from './model'
import { privateMaps, sharedMap, type Entry, type Head } from './private-maps'
import { heldTaskReceiver, proposeTask, resolveTaskSource, stubTaskReceiver, taskReceiver } from './task-handoff'
import { loadTaskReview, removeMessages, removeTaskProposal, sendMessages, sendTaskProposal } from './task-review'

// MOCKED: sign-in and the storage bucket are in-memory stand-ins, as in private-maps.test.ts.
// stubTaskReceiver() is a labelled SIMULATION of Path A's receiver. No task is created anywhere.
// The bucket answers in the shape @supabase/storage-js 2.120.0 declares: `{ data, error: null }`
// or `{ data: null, error }`, and remove() reports one FileObject per file really deleted.
const ids = ['11111111-eeee-4542-8800-000000000001', '22222222-aaaa-4791-babe-111111111112']
const fake = vi.hoisted(() => ({ user: '', files: new Map<string, Blob>(), listFails: false }))
vi.mock('@/lib/auth', () => ({
  getCachedUser: async () => fake.user ? { id: fake.user } : null,
  getMyProfileId: async () => 'member-' + fake.user,
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ storage: {
    getBucket: async () => ({ data: { public: false }, error: null }),
    from: () => ({
      list: async (prefix: string) => fake.listFails ? { data: null, error: { message: 'offline' } } : {
        data: [...fake.files.keys()].filter(k => k.startsWith(prefix + '/')).map(k => ({ id: 'ok', name: k.slice(prefix.length + 1) })),
        error: null,
      },
      download: async (path: string) => fake.files.has(path) ? { data: fake.files.get(path)!, error: null } : { data: null, error: { message: 'Object not found' } },
      upload: async (path: string, value: Uint8Array<ArrayBuffer>) => {
        if (fake.files.has(path)) return { data: null, error: { message: 'The resource already exists' } }
        fake.files.set(path, new Blob([value]))
        return { data: { id: 'ok', path, fullPath: 'library-files/' + path }, error: null }
      },
      remove: async (paths: string[]) => ({ data: paths.filter(path => fake.files.delete(path)).map(name => ({ name, id: 'ok' })), error: null }),
    }),
  } }),
}))

const me = () => 'member-' + fake.user
const map = editIdea(parseNotes('Launch plan', 'Team\n  Invite members\nVenue'), 'n1', { note: 'Private note', url: 'https://example.test/private' })
async function save(head: Head | null, doc = map): Promise<Entry> {
  const result = await privateMaps(me(), { type: 'save', head, map: doc })
  if (result.type !== 'save') throw Error('Save failed')
  return result.entry
}
const input = (entry: Entry, ideaId = 'n1', title = 'Call the team') => ({ slot: entry.slot, mapId: entry.mapId, ideaId, title })

beforeEach(() => {
  fake.user = ids[0]
  fake.listFails = false
  fake.files.clear()
})

describe('What the to-do review screen is given', () => {
  it('starts empty, then lists saved maps to choose from, newest first, with nothing private', async () => {
    expect(await loadTaskReview(me(), null)).toEqual({ state: 'choose', maps: [] })
    const one = await save(null)
    const two = await save(null, editIdea(map, 'root', { label: 'Second plan' }))
    const chosen = await loadTaskReview(me(), null)
    expect(chosen.state).toBe('choose')
    if (chosen.state !== 'choose') return
    expect(chosen.maps.map(m => m.slot).sort()).toEqual([one.slot, two.slot])
    expect(chosen.maps.map(m => m.title).sort()).toEqual(['Launch plan', 'Second plan'])
    expect(JSON.stringify(chosen)).not.toContain('Private note')
    expect(JSON.stringify(chosen)).not.toContain(ids[0])
  })
  it('gives each branch of the chosen map in outline order, without notes, links or the account id', async () => {
    const head = await save(null)
    const review = await loadTaskReview(me(), head.slot)
    expect(review).toMatchObject({ state: 'ready', map: { slot: 1, title: 'Launch plan', mapId: head.mapId, revision: 1 } })
    if (review.state !== 'ready') return
    expect(review.branches).toEqual([
      { id: 'n1', label: 'Team', depth: 1, under: 'Launch plan' },
      { id: 'n2', label: 'Invite members', depth: 2, under: 'Team' },
      { id: 'n3', label: 'Venue', depth: 1, under: 'Launch plan' },
    ])
    const sent = JSON.stringify(review)
    for (const leak of ['Private note', 'example.test', ids[0], head.token]) expect(sent).not.toContain(leak)
    // Folded branches are still listed: folding is how the map looks, not what it holds.
    const folded = await save(head, editIdea(map, 'n1', { folded: true }))
    expect(await loadTaskReview(me(), folded.slot)).toMatchObject({ branches: [{ id: 'n1' }, { id: 'n2' }, { id: 'n3' }] })
  })
  it('says a map is empty, missing, needs saving again, or unavailable, each as its own state', async () => {
    const bare = await save(null, parseNotes('Only a title', ''))
    expect(await loadTaskReview(me(), bare.slot)).toMatchObject({ state: 'ready', branches: [] })
    for (const slot of [2, 12, 0, 13, 1.5, Number.NaN]) expect(await loadTaskReview(me(), slot)).toEqual({ state: 'missing' })
    // A revision saved before maps had an identity cannot be the source of a to-do yet.
    fake.files.set('mindmap-studio/' + ids[0] + '/3-1.txt', new Blob([JSON.stringify({ token: bare.token, savedAt: bare.savedAt, map })]))
    expect(await loadTaskReview(me(), 3)).toEqual({ state: 'resave', map: { slot: 3, title: 'Launch plan', savedAt: bare.savedAt } })
    fake.listFails = true
    expect(await loadTaskReview(me(), bare.slot)).toEqual({ state: 'unavailable' })
    expect(await loadTaskReview(me(), null)).toEqual({ state: 'unavailable' })
  })
  it('refuses another account: its own maps only, and a stale profile is denied', async () => {
    const head = await save(null)
    const owner = me()
    fake.user = ids[1]
    expect(await loadTaskReview(me(), head.slot)).toEqual({ state: 'missing' })
    expect(await loadTaskReview(me(), null)).toEqual({ state: 'choose', maps: [] })
    expect(await loadTaskReview(owner, head.slot)).toEqual({ state: 'denied' })
    expect(await loadTaskReview(owner, null)).toEqual({ state: 'denied' })
    fake.user = ''
    expect(await loadTaskReview(owner, head.slot)).toEqual({ state: 'denied' })
  })
})

describe('Sending one reviewed to-do', () => {
  it('sends once however often it is pressed, from two clients, and after the title changes', async () => {
    const head = await save(null)
    const { receive, tasks } = stubTaskReceiver()
    expect(await sendTaskProposal(me(), input(head), receive)).toEqual({ type: 'sent', status: 'created' })
    expect(await sendTaskProposal(me(), input(head), receive)).toEqual({ type: 'sent', status: 'duplicate' })
    const pair = await Promise.all([0, 1].map(() => sendTaskProposal(me(), input(head, 'n1', 'Call the team today'), receive)))
    expect(pair).toEqual([{ type: 'sent', status: 'duplicate' }, { type: 'sent', status: 'duplicate' }])
    expect(tasks.size).toBe(1)
    // Two clients send a branch nobody has sent yet at the same moment: still one to-do.
    const fresh = await Promise.all([0, 1].map(() => sendTaskProposal(me(), input(head, 'n3', 'Book the venue'), receive)))
    expect(fresh.map(r => r.type === 'sent' && r.status).sort()).toEqual(['created', 'duplicate'])
    expect(tasks.size).toBe(2)
    // What reached the receiver: the approved title, the key and the reference. Nothing else.
    for (const { proposal } of tasks.values()) {
      expect(Object.keys(proposal).sort()).toEqual(['key', 'source', 'title', 'version'])
      for (const leak of ['Private note', 'example.test', 'Invite members', ids[0]]) expect(JSON.stringify(proposal)).not.toContain(leak)
    }
    // The reply to the browser carries a status and nothing about the map or the receiver.
    expect(Object.keys(pair[0])).toEqual(['type', 'status'])
  })
  it('refuses a map that was replaced in the same place since the screen opened, and sends nothing', async () => {
    const first = await save(null)
    const { receive, tasks } = stubTaskReceiver()
    await privateMaps(me(), { type: 'remove', head: first })
    const second = await save(null, parseNotes('Different map', 'Payroll\nContracts'))
    expect(second.slot).toBe(first.slot)
    // The idea id n1 exists in both maps. Without the map check this would send "Payroll" work under the old screen.
    expect(await sendTaskProposal(me(), input(first), receive)).toMatchObject({ type: 'error', reason: 'changed' })
    expect(await proposeTask(me(), { slot: first.slot, mapId: first.mapId!, ideaId: 'n1', title: 'Call the team' }, receive)).toMatchObject({ type: 'error', reason: 'changed' })
    expect(tasks.size).toBe(0)
    expect(await sendTaskProposal(me(), input(second), receive)).toEqual({ type: 'sent', status: 'created' })
    // A later revision of the same map is still the same map.
    const later = await save(second, parseNotes('Different map', 'Payroll\nContracts\nInsurance'))
    expect(await sendTaskProposal(me(), input(second), receive)).toEqual({ type: 'sent', status: 'duplicate' })
    expect(await sendTaskProposal(me(), input(later, 'n3', 'Renew insurance'), receive)).toEqual({ type: 'sent', status: 'created' })
    // A branch removed since the screen opened is refused too.
    const pruned = await save(later, parseNotes('Different map', 'Payroll'))
    expect(await sendTaskProposal(me(), input(pruned, 'n3', 'Renew insurance'), receive)).toMatchObject({ type: 'error', reason: 'changed' })
    expect(tasks.size).toBe(2)
  })
  it('refuses another account, a signed-out caller and a second account naming the first one', async () => {
    const head = await save(null)
    const owner = me()
    const { receive, tasks } = stubTaskReceiver()
    fake.user = ids[1]
    expect(await sendTaskProposal(owner, input(head), receive)).toMatchObject({ type: 'error', reason: 'denied' })
    expect(await sendTaskProposal(me(), input(head), receive)).toMatchObject({ type: 'error', reason: 'changed' })
    fake.user = ''
    expect(await sendTaskProposal(owner, input(head), receive)).toMatchObject({ type: 'error', reason: 'denied' })
    expect(tasks.size).toBe(0)
    // The second account's own map in the same place is its own to-do, with its own key.
    fake.user = ids[1]
    const theirs = await save(null)
    expect(await sendTaskProposal(me(), input(theirs), receive)).toEqual({ type: 'sent', status: 'created' })
    fake.user = ids[0]
    expect(await sendTaskProposal(me(), input(head), receive)).toEqual({ type: 'sent', status: 'created' })
    expect(tasks.size).toBe(2)
  })
  it('refuses bad input with a reason the screen can show, and never passes it on', async () => {
    const head = await save(null)
    const { receive, tasks } = stubTaskReceiver()
    for (const title of ['', '   ', 'x'.repeat(101)]) {
      expect(await sendTaskProposal(me(), input(head, 'n1', title), receive)).toMatchObject({ type: 'error', reason: 'title' })
    }
    for (const bad of [null, 'x', {}, { ...input(head), slot: 99 }, { ...input(head), mapId: 'nope' }, { ...input(head), ideaId: '../x' },
      { ...input(head), mapId: undefined }, { ...input(head), extra: map }]) {
      expect(await sendTaskProposal(me(), bad, receive)).toMatchObject({ type: 'error', reason: 'changed' })
    }
    expect(tasks.size).toBe(0)
  })
  it('recovers: storage trouble and a receiver that fails both say so, send nothing twice, and work on the next try', async () => {
    const head = await save(null)
    const { receive, tasks } = stubTaskReceiver()
    fake.listFails = true
    expect(await sendTaskProposal(me(), input(head), receive)).toMatchObject({ type: 'error', reason: 'unavailable' })
    fake.listFails = false
    let down = true
    const flaky = async (proposal: Parameters<typeof receive>[0]) => {
      if (down) throw Error('receiver offline: ' + ids[0])
      return receive(proposal)
    }
    const failed = await sendTaskProposal(me(), input(head), flaky)
    expect(failed).toMatchObject({ type: 'error', reason: 'unavailable' })
    expect(JSON.stringify(failed)).not.toContain(ids[0])
    expect(tasks.size).toBe(0)
    down = false
    expect(await sendTaskProposal(me(), input(head), flaky)).toEqual({ type: 'sent', status: 'created' })
    expect(await sendTaskProposal(me(), input(head), flaky)).toEqual({ type: 'sent', status: 'duplicate' })
    // A receiver that answers with something unexpected is treated as a failure, not as sent.
    expect(await sendTaskProposal(me(), input(head), (async () => ({ status: 'done' })) as never)).toMatchObject({ type: 'error', reason: 'unavailable' })
  })
  it('a view link gives no way onto the to-do path, and turning it off changes nothing for the owner', async () => {
    const head = await save(null)
    const owner = me()
    const made = await privateMaps(owner, { type: 'share', head })
    if (made.type !== 'share') throw Error('No link')
    const { receive, tasks } = stubTaskReceiver()
    const sent = await proposeTask(owner, { slot: head.slot, mapId: head.mapId!, ideaId: 'n1', title: 'Call the team' }, receive)
    if (sent.type !== 'proposed') throw Error('No proposal')
    const ref = sent.proposal.source.ref
    // What crossed the boundary says nothing about the link.
    expect(JSON.stringify(sent.proposal)).not.toContain(made.link)
    // The viewer can open the map through the link, and that is all the link does.
    fake.user = ids[1]
    expect(await sharedMap(made.link)).not.toBeNull()
    expect(await loadTaskReview(me(), head.slot)).toEqual({ state: 'missing' })
    expect(await loadTaskReview(owner, head.slot)).toEqual({ state: 'denied' })
    expect(await sendTaskProposal(me(), input(head, 'n3', 'Book the venue'), receive)).toMatchObject({ type: 'error', reason: 'changed' })
    expect(await sendTaskProposal(owner, input(head, 'n3', 'Book the venue'), receive)).toMatchObject({ type: 'error', reason: 'denied' })
    expect(await resolveTaskSource(me(), ref)).toEqual({ status: 'unavailable' })
    expect(await resolveTaskSource(owner, ref)).toEqual({ status: 'unavailable' })
    expect(tasks.size).toBe(1)
    // The owner turns the link off. The viewer is shut out everywhere, at once.
    fake.user = ids[0]
    expect(await privateMaps(owner, { type: 'unshare', slot: head.slot })).toEqual({ type: 'unshare', slot: head.slot })
    fake.user = ids[1]
    expect(await sharedMap(made.link)).toBeNull()
    expect(await sendTaskProposal(me(), input(head, 'n3', 'Book the venue'), receive)).toMatchObject({ type: 'error', reason: 'changed' })
    expect(await resolveTaskSource(me(), ref)).toEqual({ status: 'unavailable' })
    expect(tasks.size).toBe(1)
    // For the owner nothing moved: the source still resolves, a retry is still the same to-do,
    // and the screen still lists the branches. Replacing the link later changes none of it either.
    fake.user = ids[0]
    expect(await resolveTaskSource(owner, ref)).toEqual({ status: 'ok', label: 'Team', href: '/apps/mindmap-studio' })
    expect(await sendTaskProposal(owner, input(head), receive)).toEqual({ type: 'sent', status: 'duplicate' })
    expect(await privateMaps(owner, { type: 'rotate', head })).toHaveProperty('type', 'share')
    expect(await sendTaskProposal(owner, input(head), receive)).toEqual({ type: 'sent', status: 'duplicate' })
    expect(await loadTaskReview(owner, head.slot)).toMatchObject({ state: 'ready', branches: [{ id: 'n1' }, { id: 'n2' }, { id: 'n3' }] })
    expect(tasks.size).toBe(1)
  })
  it('a stale screen after a newer save: the reviewed branch still sends once, and a removed map sends nothing', async () => {
    const opened = await save(null)
    const { receive, tasks } = stubTaskReceiver()
    // Another tab saves twice and renames the branch after this screen was opened.
    const two = await save(opened, editIdea(map, 'n1', { label: 'Crew' }))
    const three = await save(two, editIdea(map, 'n1', { label: 'Crew, renamed again' }))
    expect(await sendTaskProposal(me(), input(opened), receive)).toEqual({ type: 'sent', status: 'created' })
    // The title the member reviewed is what was sent, not a label read from the newer revision.
    expect([...tasks.values()][0].proposal.title).toBe('Call the team')
    expect(await sendTaskProposal(me(), input(three), receive)).toEqual({ type: 'sent', status: 'duplicate' })
    // The owner's own stale save is refused by storage and leaves the to-do's source as it was.
    const lost = await privateMaps(me(), { type: 'save', head: opened, map })
    expect(lost).toMatchObject({ type: 'error', conflict: { latest: { revision: 3 } } })
    expect(await resolveTaskSource(me(), [...tasks.values()][0].proposal.source.ref)).toEqual({ status: 'ok', label: 'Crew, renamed again', href: '/apps/mindmap-studio' })
    // The map is removed while the screen is still open: nothing is sent and the source is gone.
    expect(await privateMaps(me(), { type: 'remove', head: three })).toEqual({ type: 'remove' })
    expect(await sendTaskProposal(me(), input(opened, 'n3', 'Book the venue'), receive)).toMatchObject({ type: 'error', reason: 'changed' })
    expect(await resolveTaskSource(me(), [...tasks.values()][0].proposal.source.ref)).toEqual({ status: 'unavailable' })
    expect(tasks.size).toBe(1)
  })
  it('is bound to Calendar\'s receiver, which creates nothing until the member has chosen a Space', async () => {
    const head = await save(null)
    expect(taskReceiver).not.toBe(heldTaskReceiver)
    expect(await sendTaskProposal(me(), input(head))).toEqual({ type: 'error', reason: 'space', message: sendMessages.space })
    // The closed door still answers held and creates nothing, for a surface that must stay off.
    expect(await sendTaskProposal(me(), input(head), heldTaskReceiver)).toEqual({ type: 'sent', status: 'held' })
    expect(await sendTaskProposal(me(), input(head), heldTaskReceiver)).toEqual({ type: 'sent', status: 'held' })
  })
})

describe('Choosing the Space and taking a to-do back', () => {
  const SPACE = '55555555-5555-4555-8555-555555555555'
  it('passes the chosen Space beside the proposal, never inside it', async () => {
    const head = await save(null)
    const seen: unknown[] = []
    const receiver = async (proposal: unknown, destination?: unknown) => { seen.push([proposal, destination]); return { status: 'created' as const, taskId: 't1' } }
    expect(await sendTaskProposal(me(), { ...input(head), spaceId: SPACE }, receiver)).toEqual({ type: 'sent', status: 'created' })
    const [proposal, destination] = seen[0] as [Record<string, unknown>, unknown]
    expect(destination).toEqual({ spaceId: SPACE })
    expect(Object.keys(proposal).sort()).toEqual(['key', 'source', 'title', 'version'])
    expect(JSON.stringify(proposal)).not.toContain(SPACE)
    // A Space id that is not an id is refused before any map is read or receiver called.
    expect(await sendTaskProposal(me(), { ...input(head), spaceId: 'sample-studio' }, receiver)).toMatchObject({ type: 'error', reason: 'changed' })
    expect(seen).toHaveLength(1)
  })
  it('says so when Calendar refuses the Space, and reports nothing as sent', async () => {
    const head = await save(null)
    const refusing = async () => ({ status: 'refused' as const, reason: 'space' as const })
    const reply = await sendTaskProposal(me(), { ...input(head), spaceId: SPACE }, refusing)
    expect(reply).toEqual({ type: 'error', reason: 'space', message: sendMessages.space })
    expect(sendMessages.space).not.toMatch(/—/)
  })
  it('undo names the to-do by the caller\'s own branch, and each answer reads plainly', async () => {
    const head = await save(null)
    const { receive } = stubTaskReceiver()
    const sent = await proposeTask(me(), { slot: head.slot, ideaId: 'n1', title: 'Call the team' }, receive)
    const key = sent.type === 'proposed' ? sent.proposal.key : ''
    expect(key).toMatch(/^[a-f0-9]{64}$/)
    const asked: string[] = []
    let answer: 'removed' | 'kept' | 'missing' | 'refused' = 'removed'
    const remover = async (k: string) => { asked.push(k); return answer }
    const branch = { slot: head.slot, mapId: head.mapId, ideaId: 'n1' }
    expect(await removeTaskProposal(me(), branch, remover)).toEqual({ type: 'removed' })
    expect(asked).toEqual([key])
    answer = 'kept'
    expect(await removeTaskProposal(me(), branch, remover)).toEqual({ type: 'kept', message: removeMessages.kept })
    answer = 'missing'
    expect(await removeTaskProposal(me(), branch, remover)).toEqual({ type: 'error', reason: 'missing', message: removeMessages.missing })
    answer = 'refused'
    expect(await removeTaskProposal(me(), branch, remover)).toEqual({ type: 'error', reason: 'space', message: removeMessages.space })
    // A branch that is not in the caller's map, another account, and a failing remover never reach a to-do.
    asked.length = 0
    expect(await removeTaskProposal(me(), { ...branch, ideaId: 'n99' }, remover)).toMatchObject({ type: 'error', reason: 'changed' })
    expect(await removeTaskProposal(me(), { ...branch, title: 'extra' }, remover)).toMatchObject({ type: 'error', reason: 'changed' })
    fake.user = ids[1]
    expect(await removeTaskProposal('member-' + ids[0], branch, remover)).toMatchObject({ type: 'error', reason: 'denied' })
    expect(await removeTaskProposal(me(), branch, remover)).toMatchObject({ type: 'error', reason: 'changed' })
    expect(asked).toEqual([])
    fake.user = ids[0]
    expect(await removeTaskProposal(me(), branch, async () => { throw new Error('offline') })).toEqual({ type: 'error', reason: 'unavailable', message: removeMessages.unavailable })
  })
})
