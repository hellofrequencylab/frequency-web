// LIVE-549 (ADR-1581): the bucket-root guard. A malformed prefix would list every member's files.
import { describe, it, expect, vi } from 'vitest'

vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }))

import { eraseExternalCopies, type ErasureAdmin } from './account-erasure'

describe('eraseExternalCopies', () => {
  it('refuses to list or remove anything when the auth user id is not a uuid', async () => {
    const list = vi.fn()
    const remove = vi.fn()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const admin = {
      storage: { from: () => ({ list, remove }) },
      from: () => ({ update: () => ({ eq: async () => ({ error: null }) }) }),
    } as unknown as ErasureAdmin
    const res = await eraseExternalCopies({ profileId: 'p', authUserId: '', stripeCustomerId: null }, { admin, stripe: null })
    expect(list).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
    expect(res.failures[0]).toMatch(/not a uuid/)
  })

  it('names billing-off as a failure rather than pretending the customer is gone', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const admin = {
      storage: { from: () => ({ list: async () => ({ data: [], error: null }), remove: vi.fn() }) },
      from: () => ({ update: () => ({ eq: async () => ({ error: null }) }) }),
    } as unknown as ErasureAdmin
    const res = await eraseExternalCopies(
      { profileId: 'p', authUserId: '11111111-2222-4333-8444-555555555555', stripeCustomerId: 'cus_1' },
      { admin, stripe: null },
    )
    expect(res.stripe).toBe('skipped')
    expect(res.failures.join(' ')).toMatch(/billing is not configured/)
  })
})

// Mindmap Studio. MOCKED: the bucket is an in-memory map of path to text, shaped like the Storage
// client (list is one level deep, remove takes paths). Two invented members each hold saved maps and
// a view link; one of them is erased.
describe('eraseExternalCopies and Mindmap Studio files', () => {
  const MEMBER = '11111111-2222-4333-8444-555555555555'
  const OTHER = '99999999-8888-4777-8666-555555555555'
  const digest = (n: number) => String(n).repeat(64).slice(0, 64)
  const share = (n: number) => JSON.stringify({ mapId: '33333333-cccc-4333-8333-333333333333', digest: digest(n), createdAt: '2026-12-20T12:00:00.000Z' })

  function bucket(files: Map<string, string>, opts: { removeFails?: (paths: string[]) => boolean } = {}) {
    const removed: string[][] = []
    const api = {
      list: async (prefix: string) => ({
        data: [...files.keys()].filter((k) => k.startsWith(prefix + '/') && !k.slice(prefix.length + 1).includes('/')).map((k) => ({ id: 'file', name: k.slice(prefix.length + 1) })),
        error: null,
      }),
      download: async (path: string) => files.has(path)
        ? { data: { text: async () => files.get(path)!, size: files.get(path)!.length }, error: null }
        : { data: null, error: { message: 'not found' } },
      remove: async (paths: string[]) => {
        if (opts.removeFails?.(paths)) return { error: { message: 'storage offline' } }
        removed.push(paths)
        for (const p of paths) files.delete(p)
        return { error: null }
      },
    }
    const admin = {
      storage: { from: (name: string) => (name === 'library-files' ? api : { list: async () => ({ data: [], error: null }), remove: async () => ({ error: null }) }) },
      from: () => ({ update: () => ({ eq: async () => ({ error: null }) }) }),
    } as unknown as ErasureAdmin
    return { admin, removed }
  }
  const seed = () => new Map<string, string>([
    [`mindmap-studio/${MEMBER}/1-1.txt`, 'map one'],
    [`mindmap-studio/${MEMBER}/1-2.txt`, 'map one, saved again'],
    [`mindmap-studio/${MEMBER}/4-1.txt`, 'map four'],
    [`mindmap-studio/${MEMBER}/share-1.txt`, share(1)],
    [`mindmap-studio/${MEMBER}/share-4.txt`, share(4)],
    [`mindmap-studio-links/${digest(1)}.txt`, 'sealed lookup for the member, place 1'],
    [`mindmap-studio-links/${digest(4)}.txt`, 'sealed lookup for the member, place 4'],
    [`mindmap-studio/${OTHER}/1-1.txt`, 'another member map'],
    [`mindmap-studio/${OTHER}/share-1.txt`, share(7)],
    [`mindmap-studio-links/${digest(7)}.txt`, 'sealed lookup for another member'],
    ['team/notes.txt', 'an unrelated team file'],
    ['loom/asset.txt', 'an unrelated Loom file'],
  ])
  const run = (admin: ErasureAdmin) => eraseExternalCopies({ profileId: 'p', authUserId: MEMBER, stripeCustomerId: null }, { admin, stripe: null })

  it('removes the member\'s maps, view links and lookup files, and nothing of anyone else\'s', async () => {
    const files = seed()
    const { admin } = bucket(files)
    const res = await run(admin)
    expect(res.failures).toEqual([])
    expect(res.removed['library-files']).toBe(5)
    expect(res.removed['mindmap-studio-links']).toBe(2)
    // Nothing of the member's remains: no path under their folder, neither of their lookup files.
    expect([...files.keys()].filter((k) => k.includes(MEMBER))).toEqual([])
    expect(files.has(`mindmap-studio-links/${digest(1)}.txt`)).toBe(false)
    expect(files.has(`mindmap-studio-links/${digest(4)}.txt`)).toBe(false)
    // The other member's map, link and lookup file, and the unrelated folders, are exactly as they were.
    expect([...files.keys()].sort()).toEqual([
      'loom/asset.txt',
      `mindmap-studio-links/${digest(7)}.txt`,
      `mindmap-studio/${OTHER}/1-1.txt`,
      `mindmap-studio/${OTHER}/share-1.txt`,
      'team/notes.txt',
    ])
    expect(files.get(`mindmap-studio-links/${digest(7)}.txt`)).toBe('sealed lookup for another member')
  })

  it('is safe to run again: a second pass finds nothing and reports nothing', async () => {
    const files = seed()
    const { admin, removed } = bucket(files)
    await run(admin)
    const after = [...files.keys()].sort()
    const calls = removed.length
    const again = await run(admin)
    expect(again.failures).toEqual([])
    expect(again.removed['library-files']).toBe(0)
    expect(again.removed['mindmap-studio-links']).toBe(0)
    expect([...files.keys()].sort()).toEqual(after)
    expect(removed.length).toBe(calls)
  })

  it('takes the lookup files first, so a run that stops halfway can be retried and still finds them', async () => {
    const files = seed()
    // The folder removal fails; the lookup removal (the first call) succeeds.
    const flaky = bucket(files, { removeFails: (paths) => paths.some((p) => p.startsWith(`mindmap-studio/${MEMBER}/`)) })
    const first = await run(flaky.admin)
    expect(first.failures.join(' ')).toMatch(/storage library-files: storage offline/)
    expect(files.has(`mindmap-studio-links/${digest(1)}.txt`)).toBe(false)
    expect(files.has(`mindmap-studio/${MEMBER}/share-1.txt`)).toBe(true)
    const retry = await run(bucket(files).admin)
    expect(retry.failures).toEqual([])
    expect([...files.keys()].filter((k) => k.includes(MEMBER))).toEqual([])
    expect(files.has(`mindmap-studio-links/${digest(7)}.txt`)).toBe(true)
  })

  it('never builds a lookup path from anything but a well-formed digest, and says when one could not be found', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const files = seed()
    // A share file whose "digest" tries to name someone else's file or climb out of the folder.
    files.set(`mindmap-studio/${MEMBER}/share-1.txt`, JSON.stringify({ digest: '../mindmap-studio/' + OTHER + '/1-1' }))
    files.set(`mindmap-studio/${MEMBER}/share-4.txt`, 'not json')
    files.set(`mindmap-studio/${MEMBER}/share-9.txt`, JSON.stringify({ digest: 'A'.repeat(64) }))
    const { admin, removed } = bucket(files)
    const res = await run(admin)
    expect(res.removed['mindmap-studio-links']).toBe(0)
    expect(res.failures.filter((f) => f.includes('mindmap links: '))).toHaveLength(3)
    expect(removed.flat().every((p) => p.startsWith(`mindmap-studio/${MEMBER}/`))).toBe(true)
    expect(files.has(`mindmap-studio/${OTHER}/1-1.txt`)).toBe(true)
    expect(files.has(`mindmap-studio-links/${digest(7)}.txt`)).toBe(true)
    // The member's own folder is still emptied.
    expect([...files.keys()].filter((k) => k.startsWith(`mindmap-studio/${MEMBER}/`))).toEqual([])
  })
})
