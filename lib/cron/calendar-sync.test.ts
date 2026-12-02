import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// SCAN-1473. The hourly calendar sync: off until its switch and calendar sync itself are on, runs the
// one sync for each connected Space through the service-role client with no conflict answers, acts as
// someone who still manages the Space, and keeps going past a Space that fails.

vi.mock('server-only', () => ({}))
const adminDb = { from: vi.fn() }
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => adminDb }))
const ready = vi.fn((_provider: string) => true)
vi.mock('@/lib/calendar-sync/oauth', () => ({ calendarSyncReady: (p: string) => ready(p) }))
const listConnected = vi.fn()
const recordResult = vi.fn()
vi.mock('@/lib/calendar-sync/store', () => ({
  listConnectedSyncConnections: (...a: unknown[]) => listConnected(...a),
  recordSyncResult: (...a: unknown[]) => recordResult(...a),
}))
const runSync = vi.fn()
vi.mock('@/lib/calendar-sync/run', () => ({ runCalendarSync: (...a: unknown[]) => runSync(...a) }))
const getSpace = vi.fn()
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: (id: string) => getSpace(id) }))
const caps = vi.fn()
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: (s: unknown, p: string) => caps(s, p) }))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: () => true }))
vi.mock('@/lib/log', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }, briefError: (e: unknown) => String(e) }))

const { runScheduledCalendarSync, CALENDAR_SYNC_CRON_SPACES } = await import('./calendar-sync')

function connection(spaceId: string, connectedBy: string | null = `p-${spaceId}`) {
  return { id: `c-${spaceId}`, spaceId, provider: 'google', state: 'connected', connectedBy, conflicts: [] }
}

beforeEach(() => {
  vi.stubEnv('CALENDAR_SYNC_CRON_ENABLED', 'on')
  ready.mockReturnValue(true)
  getSpace.mockImplementation(async (id: string) => ({ id, slug: id, timeZone: 'America/Los_Angeles', ownerProfileId: `owner-${id}` }))
  caps.mockResolvedValue({ isAdmin: true, role: 'admin' })
  runSync.mockResolvedValue({ ok: true, pushed: 1, busy: 0, conflicts: [] })
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

describe('runScheduledCalendarSync', () => {
  it('does nothing while its switch is off', async () => {
    vi.stubEnv('CALENDAR_SYNC_CRON_ENABLED', '')
    const result = await runScheduledCalendarSync()
    expect(result.skipped).toMatch(/CALENDAR_SYNC_CRON_ENABLED/)
    expect(listConnected).not.toHaveBeenCalled()
    expect(runSync).not.toHaveBeenCalled()
  })

  it('does nothing while calendar sync itself is not ready', async () => {
    ready.mockReturnValue(false)
    const result = await runScheduledCalendarSync()
    expect(result.skipped).toMatch(/not ready/)
    expect(listConnected).not.toHaveBeenCalled()
  })

  it('runs the one sync for each connected Space through the service-role client, with no answers', async () => {
    listConnected.mockResolvedValue([connection('a'), connection('b')])
    const result = await runScheduledCalendarSync()
    expect(listConnected).toHaveBeenCalledWith(adminDb, CALENDAR_SYNC_CRON_SPACES)
    expect(runSync).toHaveBeenCalledTimes(2)
    expect(runSync).toHaveBeenNthCalledWith(1, { id: 'a', timeZone: 'America/Los_Angeles', slug: 'a' }, 'google', 'p-a', {}, { db: adminDb })
    expect(runSync).toHaveBeenNthCalledWith(2, { id: 'b', timeZone: 'America/Los_Angeles', slug: 'b' }, 'google', 'p-b', {}, { db: adminDb })
    expect(result).toMatchObject({ skipped: null, candidates: 2, synced: 2, failed: 0 })
  })

  it('keeps going past a Space that throws or fails', async () => {
    listConnected.mockResolvedValue([connection('a'), connection('b'), connection('c'), connection('d')])
    runSync
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ ok: false, pushed: 0, busy: 0, conflicts: [], error: 'failed' })
      .mockResolvedValueOnce({ ok: false, pushed: 0, busy: 0, conflicts: [], error: 'reconnect' })
      .mockResolvedValueOnce({ ok: true, pushed: 0, busy: 2, conflicts: [{ eventId: 'e', remoteId: 'r', title: 't', kind: 'edited_there' }] })
    const result = await runScheduledCalendarSync()
    expect(runSync).toHaveBeenCalledTimes(4)
    expect(result).toMatchObject({ candidates: 4, synced: 1, failed: 2, reconnect: 1, conflicts: 1 })
  })

  it('acts as the owner when the connector no longer manages the Space, and skips when nobody does', async () => {
    listConnected.mockResolvedValue([connection('a', 'gone'), connection('b', 'gone-too')])
    caps.mockImplementation(async (_s: unknown, profileId: string) =>
      profileId === 'owner-a' ? { isAdmin: true, role: 'owner' } : { isAdmin: false, role: 'member' })
    const result = await runScheduledCalendarSync()
    expect(runSync).toHaveBeenCalledTimes(1)
    expect(runSync.mock.calls[0][2]).toBe('owner-a')
    expect(result).toMatchObject({ synced: 1, noAuthority: 1 })
    // The skipped Space is told so on its row, which also sends it to the back of the next run.
    expect(recordResult).toHaveBeenCalledTimes(1)
    expect(recordResult.mock.calls[0][0]).toMatchObject({ spaceId: 'b' })
    expect(recordResult.mock.calls[0][1]).toMatchObject({ error: expect.stringMatching(/Connect it again/) })
    expect(recordResult.mock.calls[0][2]).toBe(adminDb)
  })

  it('stops on the clock and reports what it left', async () => {
    listConnected.mockResolvedValue([connection('a'), connection('b'), connection('c')])
    let calls = 0
    const result = await runScheduledCalendarSync({ limit: 3, exhausted: () => ++calls > 1 })
    expect(runSync).toHaveBeenCalledTimes(1)
    expect(result).toMatchObject({ synced: 1, remaining: 2 })
  })
})
