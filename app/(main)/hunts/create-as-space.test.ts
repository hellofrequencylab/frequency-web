// LIVE-4805: starting a Trail as a Space. The governed layer is a stand-in that runs the commit.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), create: vi.fn(), governed: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'me' }) }))
vi.mock('@/lib/spaces/team-access', () => ({ getCurrentTeamAccess: mocks.access }))
vi.mock('@/lib/ai/vera/create-entity', () => ({ proposeAndConfirmCreate: mocks.governed }))
vi.mock('@/lib/hunts/store', () => ({ createTrailDraft: mocks.create, markRouteTested: vi.fn(), publishTrail: vi.fn(), trailStoreFor: vi.fn() }))

import { createTrailAction } from './actions'

const SPACE = '00000000-0000-4000-8000-000000000011'

beforeEach(() => {
  vi.stubEnv('HUNTS_ENABLED', 'on')
  vi.stubEnv('HUNTS_AUTHORING_ENABLED', 'on')
  mocks.create.mockResolvedValue({ huntId: 'h1', slug: 's' })
  mocks.governed.mockImplementation(async (input: { commit: (c: { actorProfileId: string }) => Promise<unknown> }) => {
    try { return { data: await input.commit({ actorProfileId: 'me' }) } } catch (e) { return { error: (e as Error).message } }
  })
})
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks() })

describe('createTrailAction as a Space', () => {
  it('makes the Space the owner for its owner or an active admin', async () => {
    mocks.access.mockResolvedValue({ isAdmin: true })
    expect(await createTrailAction({ title: 'Walk', spaceId: SPACE })).toEqual({ data: { huntId: 'h1' } })
    expect(mocks.create.mock.calls[0][0]).toMatchObject({ ownerProfileId: 'me', ownerSpaceId: SPACE })
    expect(mocks.governed.mock.calls[0][0].spaceId).toBe(SPACE)
  })

  it.each([[null], [{ isAdmin: false }]])('refuses anyone else, before anything is proposed', async (access) => {
    mocks.access.mockResolvedValue(access)
    expect(await createTrailAction({ title: 'Walk', spaceId: SPACE })).toHaveProperty('error')
    expect(mocks.governed).not.toHaveBeenCalled()
  })

  it('refuses a malformed Space id without asking about it', async () => {
    expect(await createTrailAction({ title: 'Walk', spaceId: 'studio' })).toHaveProperty('error')
    expect(mocks.access).not.toHaveBeenCalled()
  })

  it('writes nothing when the seat ends between the check and the write', async () => {
    mocks.access.mockResolvedValueOnce({ isAdmin: true }).mockResolvedValueOnce(null)
    expect(await createTrailAction({ title: 'Walk', spaceId: SPACE })).toHaveProperty('error')
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('a personal Trail asks no Space and is owned by the person', async () => {
    await createTrailAction({ title: 'Walk' })
    expect(mocks.access).not.toHaveBeenCalled()
    expect(mocks.create.mock.calls[0][0]).not.toHaveProperty('ownerSpaceId')
  })
})
