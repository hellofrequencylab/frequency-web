import { afterEach, describe, expect, it, vi } from 'vitest'

// SCAN-1473. The route refuses an unauthorised call first, reports a skipped run, and hands the sync a budget.

const run = vi.fn(async (_opts: unknown) => ({ skipped: null as string | null, candidates: 1, synced: 1, failed: 0, reconnect: 0, noAuthority: 0, conflicts: 0, remaining: 0 }))
vi.mock('@/lib/cron/calendar-sync', () => ({ runScheduledCalendarSync: (opts: unknown) => run(opts) }))
vi.mock('@/lib/observability/cron-heartbeat', () => ({ withCronHeartbeat: (_job: string, h: unknown) => h }))
const denied = vi.fn<() => Response | null>(() => null)
vi.mock('@/lib/cron-auth', () => ({ rejectUnauthorizedCron: () => denied() }))

async function call() {
  const { GET } = await import('./route')
  return (GET as unknown as (r: Request) => Promise<Response>)(new Request('http://localhost/api/cron/calendar-sync'))
}

afterEach(() => {
  vi.resetModules()
  run.mockClear()
  denied.mockReset()
  denied.mockReturnValue(null)
})

describe('/api/cron/calendar-sync', () => {
  it('says it skipped when the sync is switched off', async () => {
    run.mockResolvedValueOnce({ skipped: 'CALENDAR_SYNC_CRON_ENABLED is off', candidates: 0, synced: 0, failed: 0, reconnect: 0, noAuthority: 0, conflicts: 0, remaining: 0 })
    const res = await call()
    expect(await res.json()).toMatchObject({ ok: true, skipped: true })
  })

  it('runs the sync with a budget of 50 Spaces', async () => {
    const res = await call()
    const body = await res.json()
    expect(body).toMatchObject({ ok: true, synced: 1 })
    expect(body.budget).toBeDefined()
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ limit: 50 }))
  })

  it('answers 401 before anything else', async () => {
    denied.mockReturnValue(new Response('no', { status: 401 }))
    const res = await call()
    expect(res.status).toBe(401)
    expect(run).not.toHaveBeenCalled()
  })
})
