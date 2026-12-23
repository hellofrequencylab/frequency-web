import { beforeEach, describe, expect, it, vi } from 'vitest'

// Creating a Circle from the Space's Circles console, at the edge of the Space's allowance.
// MOCKED: the caller, the Space and its capabilities, the meter (Path A's, faked at its existing
// boundary), the governed writer (runs the commit it is given) and the draft writer. Real: what
// the action does with a full Space, a request key, and a refusal from the locked count.

const io = vi.hoisted(() => ({
  canEdit: true, meter: { ok: true } as { ok: true } | { ok: false; error: string },
  draft: vi.fn(), meterCalls: 0,
  CircleCapacityError: class CircleCapacityError extends Error {},
}))
const FULL = 'Your plan includes this many Circles, the Space Circle among them. Every Circle you have stays. See plans to add more.'
const { CircleCapacityError } = io

vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'editor' }) }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: async (slug: string) => (slug === 'sample-studio' ? { id: 'studio' } : null) }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({ canEditProfile: io.canEdit }) }))
vi.mock('@/lib/spaces/counted-meters', () => ({ checkSpaceCircleMeter: async () => { io.meterCalls += 1; return io.meter } }))
vi.mock('@/lib/circles/capacity', () => ({ CircleCapacityError: io.CircleCapacityError, SPACE_CIRCLES_FULL_MESSAGE: 'fallback full sentence' }))
vi.mock('@/lib/circles/draft', () => ({ createBlankCircleDraft: io.draft }))
vi.mock('@/lib/ai/vera/create-entity', () => ({
  proposeAndConfirmCreate: async ({ commit }: { commit: () => Promise<unknown> }) => {
    try { return { data: await commit() } } catch (e) { return { error: (e as Error).message } }
  },
}))
vi.mock('@/lib/circles/transfer', () => ({ transferCircle: vi.fn() }))
vi.mock('@/lib/circles/store', () => ({ listCirclesHostedBy: vi.fn() }))
vi.mock('@/lib/circles/handoff', () => ({ offerCircleToPerson: vi.fn(), cancelCircleOffer: vi.fn() }))
vi.mock('@/lib/spaces/managed', () => ({ listManagedSpaces: vi.fn() }))
vi.mock('@/app/(main)/journeys/run-actions', () => ({ startJourneyRunAction: vi.fn(), endJourneyRunAction: vi.fn() }))

import { createSpaceCircleAction } from './actions'

beforeEach(() => {
  io.canEdit = true; io.meter = { ok: true }; io.meterCalls = 0
  io.draft.mockReset(); io.draft.mockResolvedValue({ circleId: 'c1', slug: 'morning-walkers' })
})

describe('createSpaceCircleAction at the Space\'s allowance', () => {
  it('passes the Space and a key scoped to it to the draft writer', async () => {
    expect(await createSpaceCircleAction('sample-studio', 'Morning Walkers', 'a1b2c3d4-0000-4000-8000-000000000001')).toEqual({ data: { circleSlug: 'morning-walkers' } })
    expect(io.draft).toHaveBeenCalledWith({
      profileId: 'editor', name: 'Morning Walkers', spaceId: 'studio',
      requestKey: 'space-circle:studio:a1b2c3d4-0000-4000-8000-000000000001', spaceFull: false,
    })
  })
  it('a full Space with no key is refused before anything is written', async () => {
    io.meter = { ok: false, error: FULL }
    expect(await createSpaceCircleAction('sample-studio', 'Morning Walkers')).toEqual({ error: FULL })
    expect(io.draft).not.toHaveBeenCalled()
  })
  it('a key that is not a plain token is dropped, so a full Space is still refused early', async () => {
    io.meter = { ok: false, error: FULL }
    expect(await createSpaceCircleAction('sample-studio', 'Morning Walkers', "x'; drop table circles; --")).toEqual({ error: FULL })
    expect(io.draft).not.toHaveBeenCalled()
  })
  it('a full Space with a key reaches the locked call marked full, so only a replay can answer', async () => {
    io.meter = { ok: false, error: FULL }
    expect(await createSpaceCircleAction('sample-studio', 'Morning Walkers', 'request-0001')).toEqual({ data: { circleSlug: 'morning-walkers' } })
    expect(io.draft).toHaveBeenCalledWith(expect.objectContaining({ spaceFull: true, requestKey: 'space-circle:studio:request-0001' }))
  })
  it('the lock finding the last place taken shows the Space\'s own plan sentence', async () => {
    io.draft.mockImplementation(async () => { io.meter = { ok: false, error: FULL }; throw new CircleCapacityError() })
    expect(await createSpaceCircleAction('sample-studio', 'Morning Walkers', 'request-0002')).toEqual({ error: FULL })
  })
  it('and a plain sentence of its own when the meter cannot say why', async () => {
    io.draft.mockRejectedValue(new CircleCapacityError())
    expect(await createSpaceCircleAction('sample-studio', 'Morning Walkers', 'request-0003')).toEqual({ error: 'fallback full sentence' })
  })
  it('any other failure keeps the line this action always returned', async () => {
    io.draft.mockRejectedValue(new Error('duplicate key'))
    expect(await createSpaceCircleAction('sample-studio', 'Morning Walkers', 'request-0004')).toEqual({ error: 'Could not create that circle. Please try again.' })
  })
  it('someone who does not edit the Space, and a second Space they cannot see, never reach the meter or the writer', async () => {
    io.canEdit = false
    expect(await createSpaceCircleAction('sample-studio', 'Morning Walkers', 'request-0005')).toEqual({ error: 'Only the space team can do that.' })
    io.canEdit = true
    expect(await createSpaceCircleAction('second-studio', 'Morning Walkers', 'request-0005')).toEqual({ error: 'Space not found.' })
    expect([io.meterCalls, io.draft.mock.calls.length]).toEqual([0, 0])
  })
})
