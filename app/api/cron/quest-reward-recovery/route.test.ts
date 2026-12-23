import { beforeEach, describe, expect, it, vi } from 'vitest'

// The cron door for Quest reward recovery: refuses a caller without the secret, hands the
// recovery its batch size and clock, and reports a failure as a 500 without leaking why.
// The recovery itself is tested in lib/quest/recovery.test.ts and on real PostgreSQL in
// test/local-db/programs_quest_unpaid_claims.py.

// lib/cron-auth.ts reads the secret once, when it is first imported, so it is set before that.
const io = vi.hoisted(() => {
  process.env.CRON_SECRET = 'local-test-secret'
  return { calls: [] as { limit?: number; exhausted?: () => boolean }[], fail: false }
})
vi.mock('@/lib/observability/cron-heartbeat', () => ({ withCronHeartbeat: (_job: string, h: unknown) => h }))
vi.mock('@/lib/log', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }, briefError: (e: unknown) => String(e) }))
vi.mock('@/lib/quest/recovery', () => ({
  runJourneyRewardRecovery: async (opts: { limit?: number; exhausted?: () => boolean }) => {
    io.calls.push(opts)
    if (io.fail) throw new Error('database password is hunter2')
    return { checked: 3, repaired: 1, source: 'function', stopped: false }
  },
}))

import { NextRequest } from 'next/server'
import { GET } from './route'

const call = (auth?: string) =>
  GET(new NextRequest('http://localhost/api/cron/quest-reward-recovery', { headers: auth ? { authorization: auth } : {} }))

beforeEach(() => {
  io.calls = []
  io.fail = false
})

describe('quest-reward-recovery cron', () => {
  it('refuses a caller without the secret and runs nothing', async () => {
    expect((await call()).status).toBe(401)
    expect((await call('Bearer wrong')).status).toBe(401)
    expect(io.calls).toHaveLength(0)
  })

  it('runs one bounded batch of 25 with a clock, and reports the counts', async () => {
    const res = await call('Bearer local-test-secret')
    expect(res.status).toBe(200)
    expect(io.calls).toHaveLength(1)
    expect(io.calls[0].limit).toBe(25)
    expect(io.calls[0].exhausted?.()).toBe(false)
    expect(await res.json()).toMatchObject({ ok: true, checked: 3, repaired: 1, source: 'function', budget: { processed: 3 } })
  })

  it('a failure is a 500 that does not say why', async () => {
    io.fail = true
    const res = await call('Bearer local-test-secret')
    expect(res.status).toBe(500)
    expect(JSON.stringify(await res.json())).not.toContain('hunter2')
  })
})
