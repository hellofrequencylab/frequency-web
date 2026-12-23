import { beforeEach, describe, expect, it, vi } from 'vitest'
import { eraseExternalCopies, type ErasureAdmin } from '@/lib/account-erasure'
import { parseNotes, editIdea } from './model'
import type { createAdminClient } from '@/lib/supabase/admin'
import { eraseMapLinks } from './link-index'
import { privateMaps, saveTeamMap, sharedMap, teamMaps, TEAM_LIMIT, type Head, type Reply } from './private-maps'
import { heldTaskReceiver, proposeTask, resolveTaskSource, stubTaskReceiver, taskProposalSchema } from './task-handoff'

const ids = ['11111111-eeee-4542-8800-000000000001', '22222222-aaaa-4791-babe-111111111112']
const fake = vi.hoisted(() => ({
  user: '', files: new Map<string, Blob>(), public: false, removeFails: false, writeFails: false, listFails: false,
  pointerWriteFails: false, indexWriteFails: false, pointerRemoveFails: false, expanded: false as boolean | 'broken',
}))
// MOCKED: the storage bucket. Each call answers in the shape @supabase/storage-js 2.120.0 declares
// (dist/index.d.cts): `{ data, error: null }` on success and `{ data: null, error }` on failure.
// remove() answers with one FileObject per file that was really deleted, and nothing for a name
// that was not there. download() of a missing file is an error, not empty data.
const refused = (message: string) => ({ data: null, error: { name: 'StorageApiError', message } })
// FAKED DECISION: Path A's `mindmap_expanded` answer. The numbers themselves are the real ones.
vi.mock('./capacity', async original => {
  const real = await original<typeof import('./capacity')>()
  return { ...real, mapCapacity: (id: string) => real.mapCapacity(id, async () => {
    if (fake.expanded === 'broken') throw Error('entitlements offline')
    return fake.expanded
  }) }
})
// MOCKED: the Space and seat tables. The rule that reads them (lib/spaces/team-access.ts) is the real one.
const world = vi.hoisted(() => ({
  spaces: {} as Record<string, { id: string; name: string; brandName: string | null; status: string; ownerProfileId: string }>,
  seats: {} as Record<string, { role: string; status: string }>, seatReads: 0, dropSeatAfter: 0,
}))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => world.spaces[id] ?? null }))
vi.mock('@/lib/spaces/membership', async () => ({
  ...await vi.importActual<typeof import('@/lib/spaces/membership-core')>('@/lib/spaces/membership-core'),
  readSpaceMembershipFresh: async (space: string, profile: string) => {
    world.seatReads++
    return world.dropSeatAfter && world.seatReads > world.dropSeatAfter ? null : world.seats[space + ':' + profile] ?? null
  },
}))
vi.mock('@/lib/spaces/operated', () => ({
  listSeatedSpaces: async (profile: string) => Object.values(world.spaces)
    .filter(s => s.status === 'active' && (s.ownerProfileId === profile || world.seats[s.id + ':' + profile]?.status === 'active'))
    .map(s => ({ id: s.id, slug: s.name, name: s.brandName ?? s.name, timeZone: null, team: true })),
}))
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }))
vi.mock('@/lib/auth', () => ({
  getCachedUser: async () => fake.user ? { id: fake.user } : null,
  getMyProfileId: async () => 'member-' + fake.user,
}))
const from = vi.hoisted(() => vi.fn(() => ({
  list: async (prefix: string, opts?: { limit?: number; offset?: number }) => fake.listFails ? refused('offline') : {
    data: [...fake.files.keys()].filter(k => k.startsWith(prefix + '/')).slice(opts?.offset ?? 0, (opts?.offset ?? 0) + (opts?.limit ?? 100))
      .map(k => ({ id: 'ok', name: k.slice(prefix.length + 1), updated_at: null, created_at: null, last_accessed_at: null, metadata: null })),
    error: null,
  },
  download: async (path: string) => fake.files.has(path) ? { data: fake.files.get(path)!, error: null } : refused('Object not found'),
  upload: async (path: string, value: Uint8Array<ArrayBuffer>, opts: { upsert: boolean }) => {
    if (opts.upsert || fake.writeFails || fake.files.has(path)) return refused('The resource already exists')
    if (fake.pointerWriteFails && path.startsWith('mindmap-studio-links/')) return refused('Unavailable')
    if (fake.indexWriteFails && /\/link-[a-f0-9]{64}\.txt$/.test(path)) return refused('Unavailable')
    fake.files.set(path, new Blob([value]))
    return { data: { id: 'ok', path, fullPath: 'library-files/' + path }, error: null }
  },
  remove: async (paths: string[]) => {
    if (fake.removeFails || (fake.pointerRemoveFails && paths.some(p => p.startsWith('mindmap-studio-links/')))) return refused('Unavailable')
    // Like the real bucket, report only the files that were there to delete.
    return { data: paths.filter(path => fake.files.delete(path)).map(name => ({ name, id: 'ok', bucket_id: 'library-files' })), error: null }
  },
})))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ storage: {
    from, getBucket: async () => ({ data: { public: fake.public }, error: null }),
  } }),
}))

const me = () => 'member-' + fake.user
const map = parseNotes('Project', 'Team\n  Invite members')
async function save(head: Head | null, title = 'Project') {
  const result = await privateMaps(me(), { type: 'save', head, map: editIdea(map, 'root', { label: title }) })
  if (result.type !== 'save') throw Error('Save failed')
  return result.entry
}

beforeEach(() => {
  fake.user = ids[0]
  fake.public = fake.removeFails = fake.writeFails = fake.listFails = fake.pointerWriteFails = false
  fake.indexWriteFails = fake.pointerRemoveFails = fake.expanded = false
  fake.files.clear()
  from.mockClear()
})

describe('Owner-only account revisions', () => {
  it('refuses stale account sessions, absent users, unsafe paths and public buckets', async () => {
    const profile = me()
    fake.user = ids[1]
    expect(await privateMaps(profile, { type: 'list' })).toHaveProperty('type', 'error')
    for (const bad of ['', '../../another', '   ']) {
      fake.user = bad
      expect(await privateMaps(me(), { type: 'list' })).toHaveProperty('type', 'error')
    }
    fake.user = ids[0]
    fake.public = true
    expect(await privateMaps(me(), { type: 'save', head: null, map })).toHaveProperty('type', 'error')
    expect(from).not.toHaveBeenCalled()
  })
  it('keeps two accounts separate even with identical slot and version numbers', async () => {
    const one = await save(null)
    expect([...fake.files.keys()]).toEqual(['mindmap-studio/' + ids[0] + '/1-1.txt'])
    expect(from).toHaveBeenCalledWith('library-files')
    fake.user = ids[1]
    expect(await privateMaps(me(), { type: 'list' })).toMatchObject({ items: [] })
    expect(await privateMaps(me(), { type: 'read', slot: 1, revision: 1 })).toHaveProperty('type', 'error')
    await save(null, 'Other map')
    expect(await privateMaps(me(), { type: 'remove', head: one })).toHaveProperty('type', 'error')
    expect(await privateMaps(me(), { type: 'save', head: one, map })).toHaveProperty('type', 'error')
    expect(fake.files.size).toBe(2)
    fake.user = ids[0]
    expect(await privateMaps(me(), { type: 'list' })).toMatchObject({ items: [{ title: 'Project' }] })
    expect(await privateMaps(me(), { type: 'remove', head: one })).toHaveProperty('type', 'remove')
    expect(fake.files.size).toBe(1)
  })
  it('restores without deleting newer revisions and rejects stale writes, deletes and reused slots', async () => {
    const one = await save(null)
    const two = await save(one, 'Changed')
    const old = await privateMaps(me(), { type: 'read', slot: 1, revision: 1 })
    if (old.type !== 'read') throw Error('Missing revision')
    expect(await privateMaps(me(), { type: 'save', head: one, map })).toHaveProperty('type', 'error')
    expect(await privateMaps(me(), { type: 'remove', head: one })).toHaveProperty('type', 'error')
    const restored = await privateMaps(me(), { type: 'save', head: two, map: old.entry.map })
    expect(restored).toMatchObject({ type: 'save', entry: { revision: 3, map } })
    expect(await privateMaps(me(), { type: 'list' })).toMatchObject({ items: [{ title: 'Project', revisions: [3, 2, 1] }] })
    if (restored.type !== 'save') throw Error('No restore')
    await privateMaps(me(), { type: 'remove', head: restored.entry })
    await save(null, 'Reused slot')
    expect(await privateMaps(me(), { type: 'remove', head: one })).toHaveProperty('type', 'error')
  })
  it('caps map and revision counts and blocks unbounded writes when cleanup fails', async () => {
    let head = await save(null)
    for (let r = 2; r <= 10; r++) head = await save(head)
    expect(fake.files.size).toBe(8)
    fake.removeFails = true
    const saved = await privateMaps(me(), { type: 'save', head, map })
    expect(saved).toMatchObject({ trimFailed: true })
    if (saved.type !== 'save') throw Error('No new version')
    expect(await privateMaps(me(), { type: 'save', head: saved.entry, map })).toHaveProperty('type', 'error')
    expect(fake.files.size).toBe(9)
    fake.removeFails = false
    await save(saved.entry)
    expect(fake.files.size).toBe(8)
    for (let i = 1; i < 12; i++) await save(null)
    expect(await privateMaps(me(), { type: 'save', head: null, map })).toHaveProperty('type', 'error')
  })
  it('never reports success when reading, uploading or removing fails', async () => {
    const head = await save(null)
    fake.removeFails = fake.writeFails = true
    expect(await privateMaps(me(), { type: 'remove', head })).toHaveProperty('type', 'error')
    expect(await privateMaps(me(), { type: 'save', head, map })).toHaveProperty('type', 'error')
    fake.listFails = true
    expect(await privateMaps(me(), { type: 'list' })).toHaveProperty('type', 'error')
    expect(fake.files.size).toBe(1)
  })
  it('erases only map documents belonging to the deleted account within the shared bucket', async () => {
    await save(null)
    fake.user = ids[1]
    await save(null)
    fake.files.set('team-files/' + ids[0] + '/resume.pdf', new Blob())
    const admin = {
      storage: { from: (name: string) => name === 'library-files' ? from() : { list: async () => ({ data: [], error: null }) } },
    } as unknown as ErasureAdmin
    const res = await eraseExternalCopies({ profileId: 'p', authUserId: ids[0], stripeCustomerId: null }, { admin, stripe: null })
    expect(res.removed['library-files']).toBe(1)
    expect([...fake.files.keys()]).toEqual(['mindmap-studio/' + ids[1] + '/1-1.txt', 'team-files/' + ids[0] + '/resume.pdf'])
  })
})

const folder = 'mindmap-studio/' + ids[0] + '/'
const inFolder = () => [...fake.files.keys()].filter(k => k.startsWith(folder)).map(k => k.slice(folder.length)).sort()
/** Saved revisions and link files. The index entries beside them are counted by indexed(). */
const names = () => inFolder().filter(n => !n.startsWith('link-'))
/** The owner's index of lookup names: one `link-<digest>.txt` per live link. */
const indexed = () => inFolder().filter(n => n.startsWith('link-')).map(n => 'mindmap-studio-links/' + n.slice(5))
/** The lookup files for view links live outside every owner's folder. */
const pointers = () => [...fake.files.keys()].filter(k => k.startsWith('mindmap-studio-links/'))
const everything = async () => (await Promise.all([...fake.files].map(async ([k, v]) => k + '\n' + await v.text()))).join('\n')
const as = <T,>(user: string, work: () => Promise<T>) => { fake.user = user; return work() }
async function share(head: Head) {
  const made = await privateMaps(me(), { type: 'share', head })
  if (made.type !== 'share') throw Error('No link: ' + JSON.stringify(made))
  return made.link
}

describe('Direct calls from another account', () => {
  it('cannot list, read, overwrite, remove, share or unshare a map by naming its owner or its head', async () => {
    const head = await save(null, 'Private plan')
    const owner = me()
    const before = [...fake.files.entries()]
    fake.user = ids[1]
    const calls = [
      { type: 'list' }, { type: 'read', slot: head.slot, revision: head.revision }, { type: 'save', head, map },
      { type: 'save', head: null, map }, { type: 'remove', head }, { type: 'share', head }, { type: 'unshare', slot: head.slot },
    ] as const
    // Claiming the owner's profile is refused before storage is touched.
    from.mockClear()
    for (const call of calls) expect(await privateMaps(owner, call)).toHaveProperty('type', 'error')
    expect(from).not.toHaveBeenCalled()
    // With its own profile the second account only ever reaches its own folder.
    expect(await privateMaps(me(), calls[0])).toEqual({ type: 'list', items: [], capacity: { maps: 12, versions: 8 }, spaces: [] })
    expect(await privateMaps(me(), calls[1])).toHaveProperty('type', 'error')
    expect(await privateMaps(me(), calls[2])).toMatchObject({ type: 'error', conflict: { latest: null } })
    expect(await privateMaps(me(), calls[4])).toEqual({ type: 'error', message: expect.any(String) })
    expect(await privateMaps(me(), calls[5])).toEqual({ type: 'error', message: expect.any(String) })
    expect(await privateMaps(me(), calls[6])).toEqual({ type: 'unshare', slot: 1 })
    expect([...fake.files.entries()]).toEqual(before)
    expect(JSON.stringify(await privateMaps(me(), calls[0]))).not.toContain('Private plan')
  })
})

describe('Two clients at once', () => {
  it('lets one of two saves from the same revision win and hands the other the winning copy', async () => {
    const one = await save(null)
    const mine = editIdea(map, 'root', { label: 'Tab one' }), theirs = editIdea(map, 'root', { label: 'Tab two' })
    const both = await Promise.all([
      privateMaps(me(), { type: 'save', head: one, map: mine }), privateMaps(me(), { type: 'save', head: one, map: theirs }),
    ])
    expect(both.map(r => r.type).sort()).toEqual(['error', 'save'])
    const won = both.find(r => r.type === 'save') as Extract<Reply, { type: 'save' }>
    const lost = both.find(r => r.type === 'error') as Extract<Reply, { type: 'error' }>
    expect(lost.conflict).toEqual({ latest: won.entry })
    expect(names()).toEqual(['1-1.txt', '1-2.txt'])
  })
  it('holds 12 maps and 8 revisions when both clients push at the limit', async () => {
    let head = await save(null)
    for (let r = 2; r <= 8; r++) head = await save(head)
    for (let round = 0; round < 3; round++) {
      const pair = await Promise.all([0, 1].map(() => privateMaps(me(), { type: 'save', head, map })))
      expect(pair.map(r => r.type).sort()).toEqual(['error', 'save'])
      head = (pair.find(r => r.type === 'save') as Extract<Reply, { type: 'save' }>).entry
      expect(fake.files.size).toBe(8)
    }
    expect(names().filter(n => n.startsWith('1-'))).toHaveLength(8)
    for (let i = 2; i <= 11; i++) await save(null)
    const last = await Promise.all([0, 1, 2].map(() => privateMaps(me(), { type: 'save', head: null, map })))
    expect(last.map(r => r.type).sort()).toEqual(['error', 'error', 'save'])
    const slots = () => new Set(names().map(n => n.split('-')[0]))
    expect(slots().size).toBe(12)
    expect((await Promise.all([0, 1].map(() => privateMaps(me(), { type: 'save', head: null, map })))).map(r => r.type)).toEqual(['error', 'error'])
    expect(slots().size).toBe(12)
    expect(fake.files.size).toBe(8 + 11)
  })
})

describe('Recovering a conflicting save', () => {
  it('keeps both copies: the later save becomes the next revision and the earlier one stays in history', async () => {
    const one = await save(null)
    const theirs = await save(one, 'Saved in the other tab')
    const mine = editIdea(map, 'n1', { note: 'Typed in this tab' })
    const clash = await privateMaps(me(), { type: 'save', head: one, map: mine })
    expect(clash).toMatchObject({ type: 'error', conflict: { latest: { revision: 2, token: theirs.token, map: theirs.map } } })
    expect(names()).toEqual(['1-1.txt', '1-2.txt'])
    if (clash.type !== 'error' || !clash.conflict?.latest) throw Error('No conflict')
    const kept = await privateMaps(me(), { type: 'save', head: clash.conflict.latest, map: mine })
    expect(kept).toMatchObject({ type: 'save', entry: { revision: 3, map: mine, mapId: one.mapId } })
    expect(await privateMaps(me(), { type: 'read', slot: 1, revision: 2 })).toMatchObject({ entry: { map: theirs.map } })
    expect(await privateMaps(me(), { type: 'list' })).toMatchObject({ items: [{ revisions: [3, 2, 1] }] })
    // The same stale save again changes nothing more.
    expect(await privateMaps(me(), { type: 'save', head: one, map: mine })).toMatchObject({ type: 'error', conflict: { latest: { revision: 3 } } })
    expect(names()).toHaveLength(3)
  })
  it('keeps the other copy even when history is full, and offers a new map when the map was removed', async () => {
    let head = await save(null)
    for (let r = 2; r <= 8; r++) head = await save(head)
    const theirs = await save(head, 'Other device')
    const clash = await privateMaps(me(), { type: 'save', head, map })
    if (clash.type !== 'error' || !clash.conflict?.latest) throw Error('No conflict')
    await privateMaps(me(), { type: 'save', head: clash.conflict.latest, map })
    expect(await privateMaps(me(), { type: 'read', slot: 1, revision: theirs.revision })).toMatchObject({ entry: { map: theirs.map } })
    const tip = await privateMaps(me(), { type: 'list' })
    if (tip.type !== 'list') throw Error('No list')
    await privateMaps(me(), { type: 'remove', head: tip.items[0] })
    expect(await privateMaps(me(), { type: 'save', head: tip.items[0], map })).toMatchObject({ type: 'error', conflict: { latest: null } })
    expect(fake.files.size).toBe(0)
    expect(await privateMaps(me(), { type: 'save', head: null, map })).toMatchObject({ type: 'save', entry: { slot: 1, revision: 1 } })
  })
})

describe('Revocable view links', () => {
  it('opens the latest revision for a signed-in viewer and stops the moment the owner turns it off', async () => {
    const head = await save(null, 'Shared plan')
    const link = await share(head)
    // The link is one opaque token: no account id, no place number, nothing to take apart.
    expect(link).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(link).not.toContain(ids[0])
    // Only a digest of the token is stored, so reading the bucket does not reveal a working link.
    expect(await everything()).not.toContain(link)
    expect(await privateMaps(me(), { type: 'list' })).toMatchObject({ items: [{ shared: true, revisions: [1] }] })
    expect(await as(ids[1], () => sharedMap(link))).toMatchObject({ title: 'Shared plan', map: head.map })
    expect(await as('', () => sharedMap(link))).toBeNull()
    fake.user = ids[1]
    for (const bad of [link.slice(0, -1) + (link.endsWith('A') ? 'B' : 'A'), link.slice(1), link + 'A', '', 'x', link + '/..', '../' + link]) {
      expect(await sharedMap(bad)).toBeNull()
    }
    // The viewer holds a link, not a role: none of the owner's actions open up.
    expect(await privateMaps(me(), { type: 'unshare', slot: 1 })).toEqual({ type: 'unshare', slot: 1 })
    expect(await privateMaps(me(), { type: 'save', head, map })).toMatchObject({ type: 'error', conflict: { latest: null } })
    expect(await sharedMap(link)).not.toBeNull()
    await as(ids[0], () => save(head, 'Shared plan, edited'))
    expect(await as(ids[1], () => sharedMap(link))).toMatchObject({ title: 'Shared plan, edited' })
    expect(await as(ids[0], () => privateMaps(me(), { type: 'unshare', slot: 1 }))).toEqual({ type: 'unshare', slot: 1 })
    expect(await as(ids[1], () => sharedMap(link))).toBeNull()
    expect(await as(ids[0], () => sharedMap(link))).toBeNull()
    // Turning it off twice is safe, and a new link does not revive the old one.
    fake.user = ids[0]
    expect(await privateMaps(me(), { type: 'unshare', slot: 1 })).toEqual({ type: 'unshare', slot: 1 })
    const tip = await privateMaps(me(), { type: 'list' })
    if (tip.type !== 'list') throw Error('No list')
    expect(tip.items[0].shared).toBe(false)
    const next = await share(tip.items[0])
    expect(await sharedMap(link)).toBeNull()
    expect(await sharedMap(next)).not.toBeNull()
  })
  it('gives one link per map, refuses a stale or unsaved head, and never reports a link it could not turn off', async () => {
    const head = await save(null)
    const pair = await Promise.all([0, 1].map(() => privateMaps(me(), { type: 'share', head })))
    expect(pair.map(r => r.type).sort()).toEqual(['error', 'share'])
    expect(names()).toEqual(['1-1.txt', 'share-1.txt'])
    expect(pointers()).toHaveLength(1)
    expect(await privateMaps(me(), { type: 'share', head })).toMatchObject({ type: 'error', message: expect.stringContaining('already has a link') })
    const two = await save(head)
    expect(await privateMaps(me(), { type: 'share', head })).toHaveProperty('type', 'error')
    fake.removeFails = true
    expect(await privateMaps(me(), { type: 'unshare', slot: 1 })).toHaveProperty('type', 'error')
    expect(await sharedMap((pair.find(r => r.type === 'share') as Extract<Reply, { type: 'share' }>).link)).not.toBeNull()
    fake.removeFails = false
    // A revision saved before maps had an identity cannot be shared until it is saved again.
    const path = 'mindmap-studio/' + ids[0] + '/2-1.txt'
    fake.files.set(path, new Blob([JSON.stringify({ token: two.token, savedAt: two.savedAt, map })]))
    const legacy = { slot: 2, revision: 1, token: two.token }
    expect(await privateMaps(me(), { type: 'share', head: legacy })).toMatchObject({ message: expect.stringContaining('Save this map once more') })
    const resaved = await privateMaps(me(), { type: 'save', head: legacy, map })
    if (resaved.type !== 'save') throw Error('No save')
    expect(await sharedMap(await share(resaved.entry))).not.toBeNull()
    fake.public = true
    expect(await privateMaps(me(), { type: 'share', head: two })).toHaveProperty('type', 'error')
  })
  it('dies with the map: removal, a new map in the same place, and account erasure all close the link', async () => {
    const head = await save(null, 'First')
    const link = await share(head)
    const left = fake.files.get('mindmap-studio/' + ids[0] + '/share-1.txt')!
    expect(await privateMaps(me(), { type: 'remove', head })).toEqual({ type: 'remove' })
    expect(fake.files.size).toBe(0)
    expect(pointers()).toEqual([])
    expect(await sharedMap(link)).toBeNull()
    // Even if the old link file survived a half-finished removal, it cannot reach a different map.
    const second = await save(null, 'Second')
    fake.files.set('mindmap-studio/' + ids[0] + '/share-1.txt', left)
    expect(await sharedMap(link)).toBeNull()
    await privateMaps(me(), { type: 'remove', head: second })
    fake.files.set('mindmap-studio/' + ids[0] + '/share-1.txt', left)
    const third = await save(null, 'Third')
    expect(names()).toEqual(['1-1.txt'])
    const fresh = await share(third)
    const admin = { storage: { from: (name: string) => name === 'library-files' ? from() : { list: async () => ({ data: [], error: null }) } } } as unknown as ErasureAdmin
    const erased = await eraseExternalCopies({ profileId: 'p', authUserId: ids[0], stripeCustomerId: null }, { admin, stripe: null })
    // The saved revision, the link file and the link's index entry.
    expect(erased.removed['library-files']).toBe(3)
    expect(erased.removed['mindmap-studio-links']).toBe(1)
    expect(erased.failures).toEqual([])
    expect(await sharedMap(fresh)).toBeNull()
    // The lookup file goes too, so nothing of the member's is left in the bucket.
    expect(pointers()).toEqual([])
    expect(fake.files.size).toBe(0)
    expect(await everything()).not.toContain(ids[0])
  })
  it('never puts the owner account id in the link, the reply, or the lookup file', async () => {
    const head = await save(null, 'Opaque')
    const made = await privateMaps(me(), { type: 'share', head })
    expect(JSON.stringify(made)).not.toContain(ids[0])
    const link = (made as Extract<Reply, { type: 'share' }>).link
    expect(Buffer.from(link, 'base64url')).toHaveLength(32)
    expect(pointers()).toHaveLength(1)
    // The lookup file is named by a digest and its content is sealed with the link itself.
    expect(pointers()[0]).toMatch(/^mindmap-studio-links\/[a-f0-9]{64}\.txt$/)
    expect(await fake.files.get(pointers()[0])!.text()).not.toContain(ids[0])
    // What a viewer receives says nothing about who owns the map.
    const seen = await as(ids[1], () => sharedMap(link))
    expect(Object.keys(seen!).sort()).toEqual(['map', 'savedAt', 'title'])
    expect(JSON.stringify(seen)).not.toContain(ids[0])
    // Two links never share a lookup name, and a second map gets its own.
    const other = await as(ids[0], () => save(null, 'Second'))
    expect(await share(other)).not.toBe(link)
    expect(new Set(pointers()).size).toBe(2)
  })
  it('stops opening links in the old address format, with the same answer as a link that never existed', async () => {
    const head = await save(null, 'Old style')
    // A link file written before this change: account id, place and secret travelled in the address.
    const secret = 'A'.repeat(43)
    const { createHash } = await import('node:crypto')
    fake.files.set(folder + 'share-1.txt', new Blob([JSON.stringify({
      mapId: head.mapId, digest: createHash('sha256').update(secret).digest('hex'), createdAt: head.savedAt })]))
    fake.user = ids[1]
    const old = ids[0] + '.1.' + secret
    expect(await sharedMap(old)).toBeNull()
    expect(await sharedMap(secret)).toBeNull()
    // Naming an account with no maps, a wrong place, or nonsense is answered the same way, and
    // none of them makes the server look inside any folder.
    from.mockClear()
    for (const probe of [old, ids[1] + '.1.' + secret, ids[0] + '.9.' + secret, ids[0], 'nonsense']) {
      expect(await sharedMap(probe)).toBeNull()
    }
    expect(from).not.toHaveBeenCalled()
    // The owner still sees that a link exists, can turn it off, and can make a new one that works.
    fake.user = ids[0]
    expect(await privateMaps(me(), { type: 'list' })).toMatchObject({ items: [{ shared: true }] })
    expect(await privateMaps(me(), { type: 'unshare', slot: 1 })).toEqual({ type: 'unshare', slot: 1 })
    expect(await as(ids[1], async () => sharedMap(await as(ids[0], () => share(head))))).not.toBeNull()
  })
  it('replaces a link in one step: the new one opens and the old one is closed for good', async () => {
    const head = await save(null, 'Rotating')
    const first = await share(head)
    const turned = await privateMaps(me(), { type: 'rotate', head })
    if (turned.type !== 'share') throw Error('No new link: ' + JSON.stringify(turned))
    expect(turned.link).not.toBe(first)
    expect(turned.link).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(await as(ids[1], () => sharedMap(first))).toBeNull()
    expect(await sharedMap(turned.link)).toMatchObject({ title: 'Rotating' })
    expect(pointers()).toHaveLength(1)
    // Replacing needs the current head and the owner. A map with no link gets its first one.
    expect(await privateMaps(me(), { type: 'rotate', head })).toHaveProperty('type', 'error')
    expect(await sharedMap(turned.link)).not.toBeNull()
    fake.user = ids[0]
    const two = await save(head)
    expect(await privateMaps(me(), { type: 'rotate', head })).toHaveProperty('type', 'error')
    expect(await sharedMap(turned.link)).not.toBeNull()
    await privateMaps(me(), { type: 'unshare', slot: 1 })
    expect(await privateMaps(me(), { type: 'rotate', head: two })).toHaveProperty('type', 'share')
    // Two tabs replace at once: exactly one new link is left working.
    const pair = await Promise.all([0, 1].map(() => privateMaps(me(), { type: 'rotate', head: two })))
    const live = (await Promise.all(pair.map(r => r.type === 'share' ? sharedMap(r.link) : null))).filter(Boolean)
    expect(live.length).toBeLessThanOrEqual(1)
    expect(names().filter(n => n.startsWith('share-'))).toHaveLength(live.length)
    // If the old link cannot be closed, no new one is issued and the old one is reported as it is.
    const tip = await privateMaps(me(), { type: 'list' })
    if (tip.type !== 'list') throw Error('No list')
    if (!tip.items[0].shared) await share(tip.items[0])
    fake.removeFails = true
    expect(await privateMaps(me(), { type: 'rotate', head: two })).toHaveProperty('type', 'error')
  })
  it('fails closed when either half of a link is missing, and a revoked link leaves nothing to look up', async () => {
    const head = await save(null, 'Closed')
    const link = await share(head)
    const [pointer] = pointers()
    const sealed = fake.files.get(pointer)!
    const shareFile = fake.files.get(folder + 'share-1.txt')!
    // The lookup file alone, with the owner's link file gone, opens nothing.
    fake.files.delete(folder + 'share-1.txt')
    expect(await as(ids[1], () => sharedMap(link))).toBeNull()
    // The owner's link file alone, with the lookup file gone, opens nothing.
    fake.files.set(folder + 'share-1.txt', shareFile); fake.files.delete(pointer)
    expect(await sharedMap(link)).toBeNull()
    fake.files.set(pointer, sealed)
    expect(await sharedMap(link)).not.toBeNull()
    // A tampered or unreadable lookup file opens nothing.
    fake.files.set(pointer, new Blob([(await sealed.text()).replace(/"data":"(.)/, (_, c) => '"data":"' + (c === 'A' ? 'B' : 'A'))]))
    expect(await sharedMap(link)).toBeNull()
    fake.files.set(pointer, new Blob(['{']))
    expect(await sharedMap(link)).toBeNull()
    fake.files.set(pointer, sealed)
    // Turning the link off removes both halves.
    expect(await as(ids[0], () => privateMaps(me(), { type: 'unshare', slot: 1 }))).toEqual({ type: 'unshare', slot: 1 })
    expect(pointers()).toEqual([])
    expect(names()).toEqual(['1-1.txt'])
    // A lookup file put back by hand after revocation still opens nothing.
    fake.files.set(pointer, sealed)
    expect(await as(ids[1], () => sharedMap(link))).toBeNull()
    // If the lookup file cannot be written, no half-made link is left behind or reported.
    fake.files.delete(pointer)
    fake.user = ids[0]
    fake.pointerWriteFails = true
    expect(await privateMaps(me(), { type: 'share', head })).toHaveProperty('type', 'error')
    expect(names()).toEqual(['1-1.txt'])
    expect(await privateMaps(me(), { type: 'list' })).toMatchObject({ items: [{ shared: false }] })
  })
})

describe('Task handoff from one branch', () => {
  it('sends only the approved title, a key and an owner-only reference, and a repeated handoff makes one task', async () => {
    const secret = editIdea(editIdea(map, 'n1', { note: 'Private note', url: 'https://example.test/private' }), 'n2', { label: 'Secret sibling' })
    const head = await save(null)
    const saved = await privateMaps(me(), { type: 'save', head, map: secret })
    if (saved.type !== 'save') throw Error('No save')
    const { receive, tasks } = stubTaskReceiver()
    const first = await proposeTask(me(), { slot: 1, ideaId: 'n1', title: '  Call the team  ' }, receive)
    if (first.type !== 'proposed') throw Error('No proposal')
    expect(first.receipt).toEqual({ status: 'created', taskId: 'stub-task-1' })
    expect(Object.keys(first.proposal).sort()).toEqual(['key', 'source', 'title', 'version'])
    expect(first.proposal).toMatchObject({ title: 'Call the team', source: { app: 'mindmap-studio', ref: 'mindmap-studio:' + saved.entry.mapId + ':n1' } })
    const sent = JSON.stringify(first.proposal)
    for (const leak of ['Private note', 'example.test', 'Secret sibling', 'Invite members', 'ideas', ids[0], saved.entry.token]) expect(sent).not.toContain(leak)
    // Replays: the same click twice, a retry after another save, and a retitled retry.
    const again = await proposeTask(me(), { slot: 1, ideaId: 'n1', title: 'Call the team' }, receive)
    await save(saved.entry, 'Renamed map')
    const later = await proposeTask(me(), { slot: 1, ideaId: 'n1', title: 'Call the team today' }, receive)
    const pair = await Promise.all([0, 1].map(() => proposeTask(me(), { slot: 1, ideaId: 'n1', title: 'Call the team' }, receive)))
    for (const reply of [again, later, ...pair]) {
      expect(reply).toMatchObject({ type: 'proposed', proposal: { key: first.proposal.key }, receipt: { status: 'duplicate', taskId: 'stub-task-1' } })
    }
    expect(tasks.size).toBe(1)
    // A different branch is a different task.
    expect(await proposeTask(me(), { slot: 1, ideaId: 'n2', title: 'Other' }, receive)).toMatchObject({ receipt: { status: 'created', taskId: 'stub-task-2' } })
    expect(() => taskProposalSchema.parse({ ...first.proposal, map: secret })).toThrow()
    expect(() => taskProposalSchema.parse({ ...first.proposal, source: { ...first.proposal.source, note: 'x' } })).toThrow()
    await expect(receive({ ...first.proposal, map: secret } as never)).rejects.toThrow()
  })
  it('refuses unsaved, unknown and other accounts’ branches, and resolves the source for its owner only', async () => {
    const { receive, tasks } = stubTaskReceiver()
    expect(await proposeTask(me(), { slot: 1, ideaId: 'n1', title: 'Too early' }, receive)).toHaveProperty('type', 'error')
    const head = await save(null)
    for (const bad of [{ slot: 1, ideaId: 'nope', title: 'x' }, { slot: 2, ideaId: 'n1', title: 'x' }, { slot: 1, ideaId: 'n1', title: '  ' }, { slot: 1, ideaId: 'n1', title: 'x'.repeat(101) }]) {
      expect(await proposeTask(me(), bad, receive)).toHaveProperty('type', 'error')
    }
    const owner = me()
    expect(await as(ids[1], () => proposeTask(owner, { slot: 1, ideaId: 'n1', title: 'Theirs' }, receive))).toHaveProperty('type', 'error')
    expect(await as(ids[1], () => proposeTask(me(), { slot: 1, ideaId: 'n1', title: 'Theirs' }, receive))).toHaveProperty('type', 'error')
    expect(tasks.size).toBe(0)
    fake.user = ids[0]
    const sent = await proposeTask(me(), { slot: 1, ideaId: 'n1', title: 'Mine' }, receive)
    if (sent.type !== 'proposed') throw Error('No proposal')
    const ref = sent.proposal.source.ref
    expect(await resolveTaskSource(me(), ref)).toEqual({ status: 'ok', label: 'Team', href: '/apps/mindmap-studio' })
    expect(await as(ids[1], () => resolveTaskSource(me(), ref))).toEqual({ status: 'unavailable' })
    expect(await as(ids[1], () => resolveTaskSource(owner, ref))).toEqual({ status: 'unavailable' })
    fake.user = ids[0]
    expect(await resolveTaskSource(me(), ref.replace(':n1', ':n9'))).toEqual({ status: 'unavailable' })
    expect(await resolveTaskSource(me(), 'mindmap-studio:../../x:n1')).toEqual({ status: 'unavailable' })
    await privateMaps(me(), { type: 'remove', head })
    expect(await resolveTaskSource(me(), ref)).toEqual({ status: 'unavailable' })
    // Calendar's receiver is the default now. With no Space chosen it creates nothing and says why,
    // and the closed door (heldTaskReceiver) still answers held for a surface that must stay off.
    const again = await save(null)
    expect(await proposeTask(me(), { slot: again.slot, ideaId: 'n1', title: 'No Space' })).toMatchObject({ type: 'proposed', receipt: { status: 'refused', reason: 'space' } })
    expect(await proposeTask(me(), { slot: again.slot, ideaId: 'n1', title: 'Held' }, heldTaskReceiver)).toMatchObject({ type: 'proposed', receipt: { status: 'held' } })
    expect(await heldTaskReceiver(sent.proposal)).toEqual({ status: 'held' })
  })
})

// Checked by the type checker, never run: the installed storage client and Path A's own
// ErasureAdmin bucket are both accepted by eraseMapLinks exactly as they are.
export const acceptedBuckets = (real: ReturnType<ReturnType<typeof createAdminClient>['storage']['from']>, erasure: ReturnType<ErasureAdmin['storage']['from']>) =>
  [eraseMapLinks(real, ids[0]), eraseMapLinks(erasure, ids[0])]

describe('Erasing an account’s view links', () => {
  const admin = () => ({ storage: { from: (name: string) => name === 'library-files' ? from() : { list: async () => ({ data: [], error: null }) } } }) as unknown as ErasureAdmin
  it('keeps an index of lookup names in the owner’s folder, in step with every link made, replaced and turned off', async () => {
    const one = await save(null, 'One')
    const two = await save(null, 'Two')
    expect(indexed()).toEqual([])
    const first = await share(one)
    expect(indexed()).toEqual(pointers())
    await share(two)
    expect(indexed().sort()).toEqual(pointers().sort())
    expect(indexed()).toHaveLength(2)
    // The index holds names only: no working link and nothing the folder did not already say.
    expect(await everything()).not.toContain(first)
    const turned = await privateMaps(me(), { type: 'rotate', head: one })
    expect(turned).toHaveProperty('type', 'share')
    expect(indexed().sort()).toEqual(pointers().sort())
    expect(indexed()).toHaveLength(2)
    await privateMaps(me(), { type: 'unshare', slot: one.slot })
    expect(indexed()).toEqual(pointers())
    expect(indexed()).toHaveLength(1)
    expect(await privateMaps(me(), { type: 'remove', head: two })).toEqual({ type: 'remove' })
    expect(indexed()).toEqual([])
    expect(pointers()).toEqual([])
    expect(inFolder()).toEqual(['1-1.txt'])
    // The owner's own screens are unaffected by the extra files.
    expect(await privateMaps(me(), { type: 'list' })).toMatchObject({ items: [{ title: 'One', shared: false }] })
  })
  it('never leaves a lookup file the index does not name', async () => {
    const head = await save(null)
    // The index entry is written before the lookup file. If it cannot be written, no link is made.
    fake.indexWriteFails = true
    expect(await privateMaps(me(), { type: 'share', head })).toHaveProperty('type', 'error')
    expect(inFolder()).toEqual(['1-1.txt'])
    expect(pointers()).toEqual([])
    fake.indexWriteFails = false
    // If the lookup file cannot be written, the link file and the index entry are taken away again.
    fake.pointerWriteFails = true
    expect(await privateMaps(me(), { type: 'share', head })).toHaveProperty('type', 'error')
    expect(inFolder()).toEqual(['1-1.txt'])
    fake.pointerWriteFails = false
    const link = await share(head)
    // Turning a link off when its lookup file cannot be removed: the link is off, and the index
    // entry stays so that the leftover lookup file can still be found and removed later.
    fake.pointerRemoveFails = true
    expect(await privateMaps(me(), { type: 'unshare', slot: 1 })).toEqual({ type: 'unshare', slot: 1 })
    expect(await sharedMap(link)).toBeNull()
    expect(pointers()).toHaveLength(1)
    expect(indexed()).toEqual(pointers())
    fake.pointerRemoveFails = false
    expect(await eraseMapLinks(from(), ids[0])).toEqual({ links: 1, failures: [] })
    expect(pointers()).toEqual([])
  })
  it('removes every lookup file of one account in one call, and only that account’s', async () => {
    const mine = [await save(null, 'A'), await save(null, 'B'), await save(null, 'C')]
    for (const head of mine) await share(head)
    const theirs = await as(ids[1], async () => share(await save(null, 'Theirs')))
    expect(pointers()).toHaveLength(4)
    from.mockClear()
    const bucket = from()
    const listed = vi.spyOn(bucket, 'list'), removed = vi.spyOn(bucket, 'remove')
    expect(await eraseMapLinks(bucket, ids[0])).toEqual({ links: 3, failures: [] })
    // It read the member's own folder and nothing else, and removed the lookups in a single call.
    expect(listed.mock.calls.map(c => c[0])).toEqual(['mindmap-studio/' + ids[0]])
    expect(removed).toHaveBeenCalledTimes(1)
    expect(removed.mock.calls[0][0].every((p: string) => /^mindmap-studio-links\/[a-f0-9]{64}\.txt$/.test(p))).toBe(true)
    expect(pointers()).toHaveLength(1)
    expect(await as(ids[1], () => sharedMap(theirs))).not.toBeNull()
    // The member's maps are untouched: removing them is still account erasure's own step.
    expect(names().filter(n => /^\d+-\d+\.txt$/.test(n))).toHaveLength(3)
    // Repeating it is safe.
    expect(await eraseMapLinks(bucket, ids[0])).toEqual({ links: 3, failures: [] })
    expect(pointers()).toHaveLength(1)
  })
  it('with the cleanup run first, account erasure leaves nothing of the member behind', async () => {
    const head = await save(null, 'Leaving')
    const link = await share(head)
    const other = await as(ids[1], async () => share(await save(null, 'Staying')))
    const bucket = admin().storage.from('library-files')
    // THE ONE LINE FOR PATH A, as it would run inside eraseExternalCopies before the folder is listed:
    expect(await eraseMapLinks(bucket, ids[0])).toEqual({ links: 1, failures: [] })
    const erased = await eraseExternalCopies({ profileId: 'p', authUserId: ids[0], stripeCustomerId: null }, { admin: admin(), stripe: null })
    expect(erased.failures).toEqual([])
    expect(inFolder()).toEqual([])
    expect(pointers()).toHaveLength(1)
    expect(await sharedMap(link)).toBeNull()
    expect(await as(ids[1], () => sharedMap(other))).not.toBeNull()
    // Run after the folder is gone there is no index left to read: zero, and no failure.
    expect(await eraseMapLinks(bucket, ids[0])).toEqual({ links: 0, failures: [] })
  })
  it('finds a link made before the index existed from the owner’s link file, when the bucket can read', async () => {
    const head = await save(null, 'Earlier link')
    const link = await share(head)
    for (const key of [...fake.files.keys()]) if (/\/link-[a-f0-9]{64}\.txt$/.test(key)) fake.files.delete(key)
    expect(indexed()).toEqual([])
    // Listing and removing alone cannot see it.
    const { list, remove } = from()
    expect(await eraseMapLinks({ list, remove }, ids[0])).toEqual({ links: 0, failures: [] })
    expect(pointers()).toHaveLength(1)
    expect(await eraseMapLinks(from(), ids[0])).toEqual({ links: 1, failures: [] })
    expect(pointers()).toEqual([])
    expect(await sharedMap(link)).toBeNull()
  })
  it('refuses a missing or malformed account id, reports storage trouble in words, and never throws', async () => {
    const head = await save(null)
    await share(head)
    from.mockClear()
    for (const bad of ['', '   ', '../' + ids[0], ids[0] + '/..', 'mindmap-studio', undefined as never, null as never]) {
      expect(await eraseMapLinks(from(), bad)).toEqual({ links: 0, failures: ['mindmap links: auth user id is not a uuid'] })
    }
    expect(pointers()).toHaveLength(1)
    fake.listFails = true
    expect(await eraseMapLinks(from(), ids[0])).toEqual({ links: 0, failures: ['mindmap links: offline'] })
    fake.listFails = false
    fake.removeFails = true
    expect(await eraseMapLinks(from(), ids[0])).toEqual({ links: 0, failures: ['mindmap links: Unavailable'] })
    const broken = { list: async () => { throw Error('socket closed') }, remove: async () => ({ error: null }) }
    expect(await eraseMapLinks(broken, ids[0])).toEqual({ links: 0, failures: ['mindmap links: socket closed'] })
    expect(pointers()).toHaveLength(1)
  })
})

describe('Saved-map and revision capacity (Path A’s `mindmap_expanded`, decision faked)', () => {
  const full = (n: number) => 'You have ' + n + ' saved maps. Export a copy before removing a map to make room.'
  const mapFiles = () => new Set(names().filter(n => /^\d+-\d+\.txt$/.test(n)).map(n => n.split('-')[0])).size
  it('answers the base numbers today, and for anything but a plain yes', async () => {
    const real = await vi.importActual<typeof import('./capacity')>('./capacity')
    expect(await real.mapCapacity(ids[0])).toEqual({ maps: 12, versions: 8 })
    expect(await real.expandedMapsDecision(ids[0])).toBe(false)
    expect(await real.mapCapacity(ids[0], async () => true)).toEqual({ maps: 24, versions: 16 })
    for (const odd of [false, undefined, null, 1, 'yes', {}]) {
      expect(await real.mapCapacity(ids[0], (async () => odd) as never)).toEqual({ maps: 12, versions: 8 })
    }
    expect(await real.mapCapacity(ids[0], async () => { throw Error('offline') })).toEqual({ maps: 12, versions: 8 })
    // The size of one map does not change with the add-on.
    expect(Object.keys(real.expandedCapacity).sort()).toEqual(['maps', 'versions'])
  })
  it('base: the 12th map saves and the 13th is refused; the 8th revision is kept and the 9th pushes the oldest out', async () => {
    let head = await save(null)
    for (let i = 2; i <= 12; i++) await save(null)
    expect(mapFiles()).toBe(12)
    expect(await privateMaps(me(), { type: 'save', head: null, map })).toEqual({ type: 'error', message: full(12) })
    expect(mapFiles()).toBe(12)
    for (let r = 2; r <= 8; r++) head = await save(head)
    expect(names().filter(n => n.startsWith('1-'))).toHaveLength(8)
    head = await save(head)
    expect(names().filter(n => n.startsWith('1-')).sort()).toEqual([2, 3, 4, 5, 6, 7, 8, 9].map(r => '1-' + r + '.txt'))
    const listed = await privateMaps(me(), { type: 'list' })
    expect(listed).toMatchObject({ type: 'list', capacity: { maps: 12, versions: 8 } })
  })
  it('expanded: the 24th map saves and the 25th is refused; the 16th revision is kept and the 17th pushes the oldest out', async () => {
    fake.expanded = true
    let head = await save(null)
    for (let i = 2; i <= 24; i++) await save(null)
    expect(mapFiles()).toBe(24)
    expect(await privateMaps(me(), { type: 'save', head: null, map })).toEqual({ type: 'error', message: full(24) })
    expect(mapFiles()).toBe(24)
    for (let r = 2; r <= 16; r++) head = await save(head)
    expect(names().filter(n => n.startsWith('1-'))).toHaveLength(16)
    head = await save(head)
    const kept = names().filter(n => n.startsWith('1-'))
    expect(kept).toHaveLength(16)
    expect(kept).not.toContain('1-1.txt')
    expect(kept).toContain('1-17.txt')
    const listed = await privateMaps(me(), { type: 'list' })
    expect(listed).toMatchObject({ type: 'list', capacity: { maps: 24, versions: 16 } })
    if (listed.type !== 'list') throw Error('No list')
    expect(listed.items).toHaveLength(24)
    // Every place works like the first twelve: read, share, open, to-do, remove.
    const last = listed.items.find(v => v.slot === 24)!
    expect(await privateMaps(me(), { type: 'read', slot: 24, revision: 1 })).toHaveProperty('type', 'read')
    expect(await as(ids[1], async () => sharedMap(await as(ids[0], () => share(last))))).not.toBeNull()
    fake.user = ids[0]
    expect(await proposeTask(me(), { slot: 24, ideaId: 'n1', title: 'From the last place' }, stubTaskReceiver().receive)).toHaveProperty('type', 'proposed')
    expect(await privateMaps(me(), { type: 'remove', head: last })).toEqual({ type: 'remove' })
    expect(mapFiles()).toBe(23)
  })
  it('two clients at the expanded limit: one takes the 24th place and nobody gets a 25th', async () => {
    fake.expanded = true
    for (let i = 1; i <= 23; i++) await save(null)
    const last = await Promise.all([0, 1, 2].map(() => privateMaps(me(), { type: 'save', head: null, map })))
    expect(last.map(r => r.type).sort()).toEqual(['error', 'error', 'save'])
    expect(mapFiles()).toBe(24)
    expect((await Promise.all([0, 1].map(() => privateMaps(me(), { type: 'save', head: null, map })))).map(r => r.type)).toEqual(['error', 'error'])
    expect(mapFiles()).toBe(24)
  })
  it('is decided again on every save: when the allowance ends, maps beyond 12 stay and no new one is added', async () => {
    fake.expanded = true
    const heads = []
    for (let i = 1; i <= 14; i++) heads.push(await save(null, 'Map ' + i))
    fake.expanded = false
    expect(await privateMaps(me(), { type: 'save', head: null, map })).toEqual({ type: 'error', message: full(14) })
    const listed = await privateMaps(me(), { type: 'list' })
    if (listed.type !== 'list') throw Error('No list')
    expect(listed.items).toHaveLength(14)
    expect(listed.capacity).toEqual({ maps: 12, versions: 8 })
    // A map in a place beyond the base twelve can still be read, edited, exported and removed.
    expect(await privateMaps(me(), { type: 'read', slot: 14, revision: 1 })).toMatchObject({ entry: { map: { ideas: [{ label: 'Map 14' }, {}, {}] } } })
    expect(await privateMaps(me(), { type: 'save', head: heads[13], map })).toMatchObject({ type: 'save', entry: { slot: 14, revision: 2 } })
    // Removing down to 12 is still full. One more removal makes room for exactly one.
    await privateMaps(me(), { type: 'remove', head: heads[0] })
    await privateMaps(me(), { type: 'remove', head: heads[1] })
    expect(await privateMaps(me(), { type: 'save', head: null, map })).toEqual({ type: 'error', message: full(12) })
    await privateMaps(me(), { type: 'remove', head: heads[2] })
    expect(await privateMaps(me(), { type: 'save', head: null, map })).toMatchObject({ type: 'save', entry: { slot: 1 } })
    expect(await privateMaps(me(), { type: 'save', head: null, map })).toEqual({ type: 'error', message: full(12) })
    expect(mapFiles()).toBe(12)
  })
  it('when the allowance ends, a map keeps the revisions it has and stops growing', async () => {
    fake.expanded = true
    let head = await save(null)
    for (let r = 2; r <= 14; r++) head = await save(head)
    fake.expanded = false
    head = await save(head)
    await save(head)
    const kept = names().filter(n => n.startsWith('1-'))
    expect(kept).toHaveLength(14)
    expect(kept).toContain('1-16.txt')
    expect(kept).toContain('1-3.txt')
  })
  it('falls back to the base numbers when the decision cannot be reached, and is asked for the signed-in account only', async () => {
    fake.expanded = 'broken'
    for (let i = 1; i <= 12; i++) await save(null)
    expect(await privateMaps(me(), { type: 'save', head: null, map })).toEqual({ type: 'error', message: full(12) })
    // A second account's allowance is its own question: it starts from nothing.
    fake.expanded = true
    fake.user = ids[1]
    expect(await privateMaps(me(), { type: 'list' })).toEqual({ type: 'list', items: [], capacity: { maps: 24, versions: 16 }, spaces: [] })
  })
})

describe('Sharing a map with a Space’s team', () => {
  // Act as someone else for one step, then be the owner again.
  const as = async <T,>(who: string, work: () => Promise<T>) => { fake.user = who; try { return await work() } finally { fake.user = owner } }
  const A = 'aaaaaaaa-1111-4111-8111-111111111111', B = 'bbbbbbbb-2222-4222-8222-222222222222'
  const [owner, mate] = ids
  const stranger = '33333333-bbbb-4791-babe-222222222223'
  const listing = () => [...fake.files.keys()].filter(k => k.startsWith('mindmap-studio-spaces/'))
  const markers = () => inFolder().filter(n => n.startsWith('team-'))
  const give = (head: Head, spaceId = A, access: 'view' | 'edit' = 'view') => privateMaps(me(), { type: 'team', head, spaceId, access })
  const seen = async (who: string, space = A, map?: string) => as(who, async () => {
    const res = await teamMaps(space, map)
    return res.state === 'ready' ? res.maps.map(m => m.title) : res.state
  })
  beforeEach(() => {
    world.spaces = {
      [A]: { id: A, name: 'Sample Studio', brandName: null, status: 'active', ownerProfileId: 'member-' + mate },
      [B]: { id: B, name: 'Second Studio', brandName: null, status: 'active', ownerProfileId: 'member-' + stranger },
    }
    world.seats = { [A + ':member-' + owner]: { role: 'editor', status: 'active' }, [B + ':member-' + owner]: { role: 'viewer', status: 'active' } }
    world.seatReads = world.dropSeatAfter = 0
  })
  it('lets the team view the latest saved revision, and nobody else', async () => {
    const one = await save(null, 'Plan')
    await save(null, 'Kept private')
    expect(await seen(mate)).toEqual([])
    expect(await give(one)).toEqual({ type: 'team', slot: 1, space: { id: A, name: 'Sample Studio', access: 'view' } })
    expect(await seen(mate)).toEqual(['Plan'])
    await save(one, 'Plan, second draft')
    expect(await seen(mate, A, one.mapId!)).toEqual(['Plan, second draft'])
    expect(await seen(stranger)).toBe('denied')
    expect(await seen(stranger, A, one.mapId!)).toBe('denied')
    expect(await seen('')).toBe('denied')
    // The other Space's own team cannot reach it by naming the map.
    expect(await seen(stranger, B)).toEqual([])
    expect(await seen(stranger, B, one.mapId!)).toEqual([])
    const list = await privateMaps(me(), { type: 'list' })
    expect(list).toMatchObject({ spaces: [{ id: A }, { id: B }], items: expect.arrayContaining([
      expect.objectContaining({ slot: 1, team: { id: A, name: 'Sample Studio', access: 'view' } }), expect.objectContaining({ slot: 2, team: null })]) })
  })
  it('gives a teammate no way to change, remove, reshare or stop sharing the owner’s map', async () => {
    const one = await save(null, 'Plan')
    await give(one)
    const before = await everything()
    await as(mate, async () => {
      for (const req of [{ type: 'save', head: one, map }, { type: 'remove', head: one }, { type: 'share', head: one }, { type: 'team', head: one, spaceId: A, access: 'edit' }] as const) {
        expect(await privateMaps(me(), req)).toHaveProperty('type', 'error')
      }
      expect(await privateMaps(me(), { type: 'unteam', slot: 1 })).toEqual({ type: 'team', slot: 1, space: null })
    })
    expect(await everything()).toBe(before)
    const res = await as(mate, () => teamMaps(A))
    expect(JSON.stringify(res)).not.toContain(owner)
    expect(JSON.stringify(res)).not.toContain(one.token)
  })
  it('refuses a Space the owner is not on, one that is not active, and an unusable id', async () => {
    const one = await save(null)
    const refused = async (space: string) => { expect(await give(one, space)).toHaveProperty('type', 'error'); expect([...markers(), ...listing()]).toEqual([]) }
    world.seats[A + ':member-' + owner].status = 'suspended'
    await refused(A)
    delete world.seats[A + ':member-' + owner]
    await refused(A)
    world.spaces[B].status = 'suspended'
    await refused(B)
    await refused('../' + A)
    await refused('')
  })
  it('closes at once when a viewer or the owner leaves the team, or the Space stops being active', async () => {
    const one = await save(null, 'Plan')
    await give(one)
    const third = '44444444-bbbb-4791-babe-222222222224'
    world.seats[A + ':member-' + third] = { role: 'viewer', status: 'active' }
    expect(await seen(third)).toEqual(['Plan'])
    world.seats[A + ':member-' + third].status = 'suspended'
    expect(await seen(third)).toBe('denied')
    const seat = world.seats[A + ':member-' + owner]
    delete world.seats[A + ':member-' + owner]
    expect(await seen(mate)).toEqual([])
    expect(await seen(mate, A, one.mapId!)).toEqual([])
    // The owner still sees that it is shared, without a name, and can turn it off.
    expect(await privateMaps(me(), { type: 'list' })).toMatchObject({ items: [{ team: { id: A, name: '' } }] })
    world.seats[A + ':member-' + owner] = seat
    world.spaces[A].status = 'archived'
    expect(await seen(mate)).toBe('denied')
  })
  it('reads the seat again after the files, so a removal during the read shows nothing', async () => {
    await give(await save(null, 'Plan'))
    const third = '44444444-bbbb-4791-babe-222222222224'
    world.seats[A + ':member-' + third] = { role: 'viewer', status: 'active' }
    world.seatReads = 0
    world.dropSeatAfter = 2
    expect(await seen(third)).toBe('denied')
  })
  it('moves to another Space, stops, and goes with the map, leaving no files behind', async () => {
    const one = await save(null, 'Plan')
    await give(one)
    expect(await give(one, B)).toMatchObject({ space: { id: B } })
    expect(await seen(mate)).toEqual([])
    expect(await seen(stranger, B)).toEqual(['Plan'])
    expect([markers().length, listing().length]).toEqual([1, 1])
    expect(await privateMaps(me(), { type: 'unteam', slot: 1 })).toEqual({ type: 'team', slot: 1, space: null })
    expect(await seen(stranger, B)).toEqual([])
    expect([...markers(), ...listing()]).toEqual([])
    await give(one)
    expect(await privateMaps(me(), { type: 'remove', head: one })).toEqual({ type: 'remove' })
    expect(fake.files.size).toBe(0)
    await save(null, 'A new map in the same place')
    expect(await seen(mate)).toEqual([])
  })
  it('reports a removal it could not confirm, and leaves nothing half shared after a failed write', async () => {
    const one = await save(null, 'Plan')
    await give(one)
    fake.removeFails = true
    expect(await privateMaps(me(), { type: 'unteam', slot: 1 })).toHaveProperty('type', 'error')
    expect([markers().length, listing().length]).toEqual([1, 1])
    fake.removeFails = false
    await privateMaps(me(), { type: 'unteam', slot: 1 })
    fake.writeFails = true
    expect(await give(one)).toHaveProperty('type', 'error')
    expect([...markers(), ...listing()]).toEqual([])
  })
  it('needs both halves: a lookup file with no marker in the owner’s folder opens nothing', async () => {
    const one = await save(null, 'Plan')
    await give(one)
    fake.files.delete(folder + markers()[0])
    expect(listing()).toHaveLength(1)
    expect(await seen(mate)).toEqual([])
  })
  it('refuses a full Space list and a bucket that has become public', async () => {
    const one = await save(null, 'Plan')
    for (let n = 0; n < TEAM_LIMIT; n++) fake.files.set('mindmap-studio-spaces/' + A + '/x' + n, new Blob(['{}']))
    expect(await give(one)).toHaveProperty('type', 'error')
    expect(markers()).toEqual([])
    fake.public = true
    expect(await seen(mate)).toBe('unavailable')
  })
  it('is erased with the owner’s account, and another member’s share stays', async () => {
    await give(await save(null, 'Leaving'))
    await as(mate, async () => give(await save(null, 'Staying')))
    const admin = { storage: { from: (name: string) => name === 'library-files' ? from() : { list: async () => ({ data: [], error: null }) } } } as unknown as ErasureAdmin
    const erased = await eraseExternalCopies({ profileId: 'p', authUserId: owner, stripeCustomerId: null }, { admin, stripe: null })
    expect(erased.failures).toEqual([])
    expect(inFolder()).toEqual([])
    expect(listing()).toHaveLength(1)
    expect(await everything()).not.toContain(owner)
    expect(await seen(mate)).toEqual(['Staying'])
  })
  const edited = (title: string) => editIdea(map, 'root', { label: title })
  const editAs = (who: string, head: Head, mapId: string, title = 'Changed by a teammate', space = A) => as(who, () => saveTeamMap(space, mapId, head, edited(title)))
  it('with edit access, a teammate’s save becomes the owner’s next revision and stays the owner’s map', async () => {
    const one = await save(null, 'Plan')
    await give(one, A, 'edit')
    const opened = await as(mate, () => teamMaps(A, one.mapId!))
    if (opened.state !== 'ready') throw Error('Not opened')
    const { edit } = opened.maps[0]
    expect(edit).toEqual({ slot: 1, revision: 1, token: one.token })
    const saved = await editAs(mate, edit!, one.mapId!)
    expect(saved).toMatchObject({ type: 'save', entry: { revision: 2, mapId: one.mapId } })
    // Written in the owner's folder only, with the earlier revision still there to restore.
    expect([...fake.files.keys()].filter(k => k.startsWith('mindmap-studio/' + mate))).toEqual([])
    expect(await privateMaps(me(), { type: 'list' })).toMatchObject({ items: [{ title: 'Changed by a teammate', revisions: [2, 1], team: { access: 'edit' } }] })
    // The teammate can go on editing from the reply.
    if (saved.type !== 'save') throw Error('Not saved')
    expect(await editAs(mate, saved.entry, one.mapId!, 'Again')).toMatchObject({ type: 'save', entry: { revision: 3 } })
  })
  it('refuses a save with view access, from outside the team, by another map or Space, or after sharing stops', async () => {
    const one = await save(null, 'Plan')
    const other = await save(null, 'Private')
    await give(one)
    const viewed = await as(mate, () => teamMaps(A, one.mapId!))
    expect(viewed).toMatchObject({ maps: [{ edit: null }] })
    const before = await everything()
    expect(await editAs(mate, one, one.mapId!)).toHaveProperty('type', 'error')
    expect(await everything()).toBe(before)
    await give(one, A, 'edit')
    const shared = await everything()
    for (const [who, head, id, space] of [[stranger, one, one.mapId!, A], [stranger, one, one.mapId!, B], ['', one, one.mapId!, A], [mate, other, other.mapId!, A], [mate, one, '../' + one.mapId, A]] as const) {
      const res = await editAs(who, head, id, 'No', space)
      expect(res).toHaveProperty('type', 'error')
      expect(res).not.toHaveProperty('conflict')
    }
    expect(await everything()).toBe(shared)
    // The owner turns editing back into viewing, then stops.
    await give(one, A, 'view')
    expect(await editAs(mate, one, one.mapId!)).not.toHaveProperty('conflict')
    await give(one, A, 'edit')
    await privateMaps(me(), { type: 'unteam', slot: 1 })
    expect(await editAs(mate, one, one.mapId!)).toMatchObject({ type: 'error', message: expect.stringContaining('no longer edit') })
    expect(names().filter(n => n.startsWith('1-'))).toEqual(['1-1.txt'])
  })
  it('stops a save the moment the editor or the owner is off the team, or the Space is not active', async () => {
    const one = await save(null, 'Plan')
    await give(one, A, 'edit')
    const third = '44444444-bbbb-4791-babe-222222222224'
    world.seats[A + ':member-' + third] = { role: 'editor', status: 'active' }
    // Seats read: the editor, the owner, then the editor again just before the write.
    world.seatReads = 0; world.dropSeatAfter = 2
    expect(await editAs(third, one, one.mapId!)).toHaveProperty('type', 'error')
    world.dropSeatAfter = 0
    const seat = world.seats[A + ':member-' + owner]
    delete world.seats[A + ':member-' + owner]
    expect(await editAs(mate, one, one.mapId!)).toHaveProperty('type', 'error')
    world.seats[A + ':member-' + owner] = seat
    world.spaces[A].status = 'suspended'
    expect(await editAs(mate, one, one.mapId!)).toHaveProperty('type', 'error')
    expect(names().filter(n => n.startsWith('1-'))).toEqual(['1-1.txt'])
  })
  it('never overwrites: the second of two saves gets the other version to choose from', async () => {
    const one = await save(null, 'Plan')
    await give(one, A, 'edit')
    await save(one, 'The owner was faster')
    const res = await editAs(mate, one, one.mapId!)
    expect(res).toMatchObject({ type: 'error', conflict: { latest: { revision: 2 } } })
    expect(JSON.stringify(res)).toContain('The owner was faster')
    expect(names().filter(n => n.startsWith('1-'))).toEqual(['1-1.txt', '1-2.txt'])
    const [a, b] = await Promise.all([1, 2].map(n => {
      const latest = res.type === 'error' ? res.conflict!.latest! : null
      return saveTeamMap(A, one.mapId!, latest!, edited('Race ' + n))
    }))
    expect([a.type, b.type].sort()).toEqual(['error', 'save'])
  })
  it('keeps to the owner’s history limit, and erasing the owner erases the teammate’s edits too', async () => {
    const one = await save(null, 'Plan')
    await give(one, A, 'edit')
    let head: Head = one
    for (let n = 0; n < 9; n++) {
      const res = await editAs(mate, head, one.mapId!, 'Edit ' + n)
      if (res.type !== 'save') throw Error('Not saved')
      head = res.entry
    }
    expect(names().filter(n => /^1-\d+\.txt$/.test(n))).toHaveLength(8)
    const admin = { storage: { from: (name: string) => name === 'library-files' ? from() : { list: async () => ({ data: [], error: null }) } } } as unknown as ErasureAdmin
    await eraseExternalCopies({ profileId: 'p', authUserId: owner, stripeCustomerId: null }, { admin, stripe: null })
    expect(fake.files.size).toBe(0)
    expect(await seen(mate)).toEqual([])
  })
  it('reads a damaged or older marker as view only', async () => {
    const one = await save(null, 'Plan')
    await give(one, A, 'edit')
    fake.files.set(folder + markers()[0], new Blob(['{"createdAt":"x"}']))
    expect(await seen(mate)).toEqual(['Plan'])
    expect(await editAs(mate, one, one.mapId!)).toHaveProperty('type', 'error')
  })
})
