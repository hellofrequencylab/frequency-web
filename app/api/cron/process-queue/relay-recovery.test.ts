import { NextRequest } from 'next/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const fns = vi.hoisted(() => ({
  recover: vi.fn(), drain: vi.fn(), capture: vi.fn(),
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: fns.recover }) }))
vi.mock('@sentry/nextjs', () => ({ captureMessage: fns.capture, setTag: vi.fn(), setContext: vi.fn() }))
vi.mock('@/lib/queue/handlers', () => ({ queueHandlers: {} }))
vi.mock('@/lib/queue/outbox', () => ({
  processQueueFor: fns.drain, queueHealth: async () => ({ measured: true }),
  queueHealthBreaches: () => [], QUEUE_LAG_SLO_ID: 'queue',
}))

const req = (key: string) => new NextRequest('https://app.test/api/cron/process-queue', {
  headers: { authorization: 'Bearer ' + key },
})
beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('CRON_SECRET', 'local-only')
  vi.stubEnv('CONCIERGE_SPACE_IDS', 'east')
  vi.stubEnv('CRON_HEARTBEAT_BASE_URL', 'https://heartbeat.example.test')
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 200 })))
  fns.drain.mockResolvedValue({ processed: 1, done: 1, failed: 0, retried: 0 })
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

it('denies recovery and queue access without the scheduler credential', async () => {
  const { GET } = await import('./route')
  expect((await GET(req('wrong'))).status).toBe(401)
  expect(fns.recover).not.toHaveBeenCalled()
  expect(fns.drain).not.toHaveBeenCalled()
})

it('continues processing unrelated jobs but reports failed recovery without exposing inquiries', async () => {
  const { GET } = await import('./route')
  fns.recover.mockRejectedValue(new Error('private inquiry'))
  const response = await GET(req('local-only'))
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({ done: 1, breaches: ['Concierge recovery is unavailable'] })
  expect(fns.recover).toHaveBeenCalledWith('recover_relay_inquiries')
  expect(fns.recover.mock.invocationCallOrder[0]).toBeLessThan(fns.drain.mock.invocationCallOrder[0]!)
  expect(fns.capture).toHaveBeenCalledOnce()
  expect(JSON.stringify(fns.capture.mock.calls)).not.toContain('private inquiry')
  expect(vi.mocked(fetch).mock.calls[0]?.[0]).toBe('https://heartbeat.example.test/process-queue/fail')
})
