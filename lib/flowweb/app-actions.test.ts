import { beforeEach, describe, expect, it, vi } from 'vitest'
import { manageOwnerFlow } from './app-actions'
import { RECIPES } from './recipes-catalog'

const f = vi.hoisted(() => ({
  identity: vi.fn(), acting: vi.fn(), space: vi.fn(), caps: vi.fn(), entitlement: vi.fn(), preview: vi.fn(), allowed: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: f.identity }))
vi.mock('@/lib/impersonation', () => ({ readImpersonation: f.acting }))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: f.allowed }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: f.space }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: f.caps }))
vi.mock('@/lib/spaces/automation-access', () => ({ spaceAutomationAllowed: f.entitlement }))
vi.mock('./recipes', () => ({ runRecipe: f.preview }))

const space = '99161364-f01f-47c5-9555-22a058db87de'
const studio = { id: space, ownerProfileId: 'alex', status: 'active' }
const report = { title: 'Today', lines: ['Two tasks'] }
const preview = { command: 'preview', id: 'today' }

beforeEach(() => {
  vi.resetAllMocks()
  f.acting.mockResolvedValue(null)
  f.identity.mockResolvedValue(studio.ownerProfileId)
  f.space.mockResolvedValue(studio)
  f.caps.mockResolvedValue({ canEditProfile: true })
  f.entitlement.mockResolvedValue(true)
  f.allowed.mockResolvedValue(true)
  f.preview.mockResolvedValue({ ok: true, ...report })
})

describe('FlowWeb one-time Space owner reviews', () => {
  it.each([null, {}, { ...preview, actor: 'alex' }, { ...preview, lines: ['Fake'] },
    { command: 'send', id: 'today' }, { command: 'enable', id: 'today', revision: null },
    { command: 'pause', id: 'today', revision: 'a' }, { command: 'stop' },
    { ...preview, schedule: 'hourly' }, { ...preview, id: '__proto__' }])('rejects invalid commands %j', async input => {
    expect((await manageOwnerFlow(space, input)).ok).toBe(false)
    expect(f.identity).not.toHaveBeenCalled()
    expect(f.preview).not.toHaveBeenCalled()
  })
  it('rejects missing owners, mismatched and inactive Spaces, and missing permissions', async () => {
    expect((await manageOwnerFlow('invalid', preview)).ok).toBe(false)
    f.identity.mockResolvedValueOnce(null)
    expect((await manageOwnerFlow(space, preview)).ok).toBe(false)
    for (const change of [{ id: 'other' }, { status: 'suspended' }, { ownerProfileId: 'other' }]) {
      f.space.mockResolvedValueOnce({ ...studio, ...change })
      expect((await manageOwnerFlow(space, preview)).ok).toBe(false)
    }
    f.caps.mockResolvedValueOnce({ canEditProfile: false })
    expect((await manageOwnerFlow(space, preview)).ok).toBe(false)
    f.entitlement.mockResolvedValueOnce(false)
    expect((await manageOwnerFlow(space, preview)).ok).toBe(false)
    expect(f.preview).not.toHaveBeenCalled()
  })
  it.each(['entitlement', 'role', 'owner', 'replacement owner'])('discards a report after a change of %s', async change => {
    f.preview.mockImplementationOnce(async () => {
      if (change === 'entitlement') f.entitlement.mockResolvedValue(false)
      if (change === 'role') f.caps.mockResolvedValue({ canEditProfile: false })
      if (change === 'owner') f.space.mockResolvedValue(null)
      if (change === 'replacement owner') {
        f.identity.mockResolvedValue('new')
        f.space.mockResolvedValue({ ...studio, ownerProfileId: 'new' })
      }
      return { ok: true, ...report }
    })
    expect(await manageOwnerFlow(space, preview)).toEqual({ ok: false, error: expect.stringContaining('Space owner') })
    expect(f.preview).toHaveBeenCalledOnce()
  })
  it.each(RECIPES)('runs only the requested recipe $id and returns only review fields', async recipe => {
    f.preview.mockResolvedValueOnce({ ok: true, title: recipe.title, lines: report.lines, other: 'secret' })
    expect(await manageOwnerFlow(space, { ...preview, id: recipe.id })).toEqual({
      ok: true, preview: { id: recipe.id, title: recipe.title, lines: report.lines },
    })
    expect(f.preview).toHaveBeenCalledWith(space, recipe.id)
    expect(f.preview).toHaveBeenCalledOnce()
    expect(f.space).toHaveBeenCalledTimes(2)
  })
  it('respects the preview budget, reports an unavailable source and recovers', async () => {
    f.allowed.mockResolvedValueOnce(false)
    expect((await manageOwnerFlow(space, preview)).ok).toBe(false)
    expect(f.preview).not.toHaveBeenCalled()
    f.preview.mockResolvedValueOnce({ ok: false, error: 'Source unavailable' })
    expect(await manageOwnerFlow(space, preview)).toEqual({ ok: false, error: 'Source unavailable' })
    f.preview.mockRejectedValueOnce(new Error('private backend details'))
    expect(await manageOwnerFlow(space, preview)).toEqual({ ok: false, error: expect.stringContaining('Refresh') })
    expect((await manageOwnerFlow(space, preview)).ok).toBe(true)
  })
})

it('denies a staff session acting as the owner before checking any source', async () => {
  f.acting.mockResolvedValueOnce({ actorId: 'staff' })
  expect(await manageOwnerFlow(space, preview)).toEqual({ ok: false, error: expect.stringContaining('Space owner') })
  expect(f.space).not.toHaveBeenCalled()
  expect(f.allowed).not.toHaveBeenCalled()
  expect(f.preview).not.toHaveBeenCalled()
})
it('drops the full report if the session starts acting as the owner during the read', async () => {
  f.preview.mockImplementationOnce(async () => {
    f.acting.mockResolvedValue({ actorId: 'staff' })
    return { ok: true, title: 'Private title', lines: ['Sensitive detail'] }
  })
  expect(await manageOwnerFlow(space, preview)).toEqual({ ok: false, error: expect.stringContaining('Space owner') })
  expect(f.preview).toHaveBeenCalledOnce()
})
it('returns no report when the impersonation check fails', async () => {
  f.acting.mockRejectedValueOnce(new Error('unavailable'))
  expect(await manageOwnerFlow(space, preview)).toEqual({ ok: false, error: expect.stringContaining('Refresh') })
  expect(f.preview).not.toHaveBeenCalled()
})
