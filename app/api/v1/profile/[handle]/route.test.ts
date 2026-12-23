import { beforeEach, describe, expect, it, vi } from 'vitest'

// MOCKED: the caller, the rate limit and the two profile readers. This proves the route's own choice:
// a handle the member changed still finds them, and a handle that forwards nowhere is a not-found.
const world = vi.hoisted(() => ({ profiles: {} as Record<string, { id: string; handle: string }>, moved: {} as Record<string, string>, asked: [] as string[] }))
vi.mock('@/lib/contract/caller', () => ({ authorizeCaller: async () => ({ ok: true, caller: { id: 'viewer' } }) }))
vi.mock('@/lib/contract/respond', () => ({
  rateLimited: async () => null,
  readInput: (_schema: unknown, value: string) => value,
  ok: (body: unknown) => Response.json({ ok: true, body }),
  fail: (code: string) => Response.json({ ok: false, code }, { status: 404 }),
  failFrom: () => Response.json({ ok: false, code: 'error' }, { status: 500 }),
}))
vi.mock('@/lib/contract/views', () => ({ toProfileView: (row: { id: string; handle: string }) => ({ ...row, city: null }) }))
vi.mock('@/lib/blocking', () => ({ hasBlocked: async () => false }))
vi.mock('@/lib/profiles/public-profile', () => ({
  getPublicProfileByHandle: async (handle: string) => world.profiles[handle] ?? null,
  currentHandleForOldHandle: async (handle: string) => { world.asked.push(handle); return world.moved[handle] ?? null },
}))

import { GET } from './route'

const get = async (handle: string) => (await GET(new Request('http://localhost/api/v1/profile/' + handle), { params: Promise.resolve({ handle }) })).json()
beforeEach(() => { world.profiles = { delta: { id: 'p1', handle: 'delta' } }; world.moved = { river: 'delta' }; world.asked = [] })

describe('GET /api/v1/profile/{handle}', () => {
  it('answers a live handle without asking about old ones', async () => {
    expect(await get('delta')).toMatchObject({ ok: true, body: { handle: 'delta' } })
    expect(world.asked).toEqual([])
  })
  it('finds a member by a handle they changed, and answers with the handle they have now', async () => {
    expect(await get('river')).toMatchObject({ ok: true, body: { id: 'p1', handle: 'delta' } })
    expect(world.asked).toEqual(['river'])
  })
  it('is not found for a handle that forwards nowhere, or forwards to a profile that is gone', async () => {
    expect(await get('meadow')).toEqual({ ok: false, code: 'not_found' })
    world.moved.river = 'ember'
    expect(await get('river')).toEqual({ ok: false, code: 'not_found' })
  })
})
