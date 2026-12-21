import { beforeEach, expect, it, vi } from 'vitest'
import { manageOwnerSchedule } from './schedule-actions'
const f = vi.hoisted(() => ({
  identity: vi.fn(), auth: vi.fn(), preview: vi.fn(), load: vi.fn(), acting: vi.fn(),
  change: vi.fn(), stop: vi.fn(), allowed: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: f.identity }))
vi.mock('@/lib/impersonation', () => ({ readImpersonation: f.acting }))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: f.allowed }))
vi.mock('./recipes', () => ({ runRecipe: f.preview }))
vi.mock('./routines', () => ({
  authorizeRoutineOwner: f.auth, changeRoutine: f.change, loadRoutines: f.load, pauseRoutines: f.stop,
}))
const space = '99161364-f01f-47c5-9555-22a058db87de'
const owner = { actor: 'alex', spaceId: space, zone: 'UTC' }
const start = { command: 'enable', id: 'today', zone: 'UTC', revision: null }
const pause = { command: 'pause', id: 'today', revision: 'one' }
const status = { command: 'status' }
const run = (input: unknown) => manageOwnerSchedule(space, owner.actor, input)

beforeEach(() => {
  vi.resetAllMocks()
  f.acting.mockResolvedValue(null)
  f.identity.mockResolvedValue(owner.actor)
  f.auth.mockResolvedValue(owner)
  f.allowed.mockResolvedValue(true)
  f.preview.mockResolvedValue({ ok: true, title: 'Today', lines: ['Trial only'] })
  f.load.mockResolvedValue([])
  f.change.mockResolvedValue({ ok: true })
  f.stop.mockResolvedValue(true)
})
it.each([null, {}, { command: 'preview', id: 'today' }, { command: 'send' }, { ...start, lines: ['Forged'] },
  { ...start, id: 'email-queue' }, { ...start, id: '__proto__' }, { ...start, schedule: 'hourly' },
  { ...pause, revision: null }, { ...status, actor: owner.actor }])('rejects invalid commands %j', async request => {
  expect((await run(request)).ok).toBe(false)
  expect(f.change).not.toHaveBeenCalled()
  expect(f.preview).not.toHaveBeenCalled()
  expect(f.load).not.toHaveBeenCalled()
})
it('requires the expected authenticated owner and denies staff acting as a member', async () => {
  expect((await manageOwnerSchedule('bad', owner.actor, status)).ok).toBe(false)
  f.identity.mockResolvedValueOnce(null).mockResolvedValueOnce('someone-else')
  expect((await run(status)).ok).toBe(false)
  expect((await run(start)).ok).toBe(false)
  f.acting.mockResolvedValueOnce({ actorId: 'staff' })
  expect((await run(status)).ok).toBe(false)
  f.auth.mockResolvedValueOnce(null)
  expect((await run(status)).ok).toBe(false)
  expect(f.load).not.toHaveBeenCalled()
  expect(f.change).not.toHaveBeenCalled()
})
it('discards old owner reports when permissions or identity change during loading', async () => {
  f.load.mockResolvedValue([{ report: 'private' }])
  f.auth.mockResolvedValueOnce(owner).mockResolvedValueOnce(null)
  expect((await run(status)).ok).toBe(false)
  f.auth.mockResolvedValueOnce(owner).mockResolvedValueOnce({ ...owner, actor: 'new' })
  expect((await run(status)).ok).toBe(false)
})
it('uses current source, correct owner and zone, and requires an enabled row in the readback', async () => {
  expect((await run({ ...start, zone: 'Europe/Paris' })).ok).toBe(false)
  expect(f.preview).not.toHaveBeenCalled()
  f.preview.mockResolvedValueOnce({ ok: false, error: 'Unavailable' })
  expect((await run(start)).ok).toBe(false)
  f.identity.mockResolvedValueOnce(owner.actor).mockResolvedValueOnce(null)
  expect((await run(start)).ok).toBe(false)
  expect(f.change).not.toHaveBeenCalled()
  expect((await run(start)).ok).toBe(false)
  f.load.mockResolvedValueOnce([{ id: 'today', enabled: true }])
  expect(await run(start)).toEqual({ ok: true, state: { zone: 'UTC', routines: [{ id: 'today', enabled: true }] } })
  expect(f.change).toHaveBeenCalledWith(owner, 'today', null, true)
  expect(f.preview).toHaveBeenCalledWith(space, 'today')
})
it('limits activation only and checks pause and stop by reading the private state again', async () => {
  f.allowed.mockResolvedValue(false)
  expect((await run(start)).ok).toBe(false)
  f.load.mockResolvedValueOnce([{ id: 'today', enabled: false }])
  expect((await run(pause)).ok).toBe(true)
  expect(f.change).toHaveBeenCalledWith(owner, 'today', 'one', false)
  f.load.mockResolvedValueOnce([{ id: 'today', enabled: true }])
  expect((await run({ command: 'stop' })).ok).toBe(false)
  expect((await run({ command: 'stop' })).ok).toBe(true)
  expect(f.stop).toHaveBeenCalledWith(owner)
  expect(f.preview).not.toHaveBeenCalled()
})
it('hides private backend errors if schedule storage is unavailable', async () => {
  f.load.mockRejectedValue(new Error('database details'))
  expect(await run(status)).toEqual({ ok: false, error: expect.stringContaining('Could not confirm') })
  expect(f.change).not.toHaveBeenCalled()
})

it('blocks activation if impersonation begins during the trial read', async () => {
  f.preview.mockImplementationOnce(async () => {
    f.acting.mockResolvedValue({ actorId: 'staff' })
    return { ok: true, title: 'Today', lines: ['Trial only'] }
  })
  expect((await run(start)).ok).toBe(false)
  expect(f.change).not.toHaveBeenCalled()
  expect(f.load).not.toHaveBeenCalled()
})
it('drops a private report if impersonation begins during readback', async () => {
  f.load.mockImplementationOnce(async () => {
    f.acting.mockResolvedValue({ actorId: 'staff' })
    return [{ id: 'today', enabled: true, report: 'private' }]
  })
  expect(await run(status)).toEqual({ ok: false, error: expect.stringContaining('Space owner') })
  expect(f.load).toHaveBeenCalledOnce()
})
