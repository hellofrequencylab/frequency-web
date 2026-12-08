import { beforeEach, describe, expect, it, vi } from 'vitest'

// SCAN-1574: a signed-out /join?seq= visitor's entered and captured steps reach the ledger through this door,
// with no actor, an exactly-once key, and no second Google copy (the browser already sent one).
const track = vi.fn(async () => true)
vi.mock('@/lib/analytics/track', () => ({ track: (...a: unknown[]) => track(...(a as [])) }))
vi.mock('@/lib/analytics/server-google-policy', () => ({ requestGoogleAllowed: async () => true }))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: async () => true }))

import { POST } from './route'

const req = (body: unknown) =>
  new Request('https://frequencylocal.com/api/feature-builder/signal', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' },
  }) as never

describe('feature-builder signal sink: splash funnel steps', () => {
  beforeEach(() => track.mockClear())

  it('records funnel_entered anonymously, keyed once, never mirrored', async () => {
    expect((await POST(req({ v: 'abcdefghijklmnop', event: 'onboarding.funnel_entered', props: { seq: 'breathwork', style: 'feature' } }))).status).toBe(204)
    expect(track).toHaveBeenCalledWith(
      'onboarding.funnel_entered',
      { seq: 'breathwork', style: 'feature' },
      null,
      { idempotencyKey: 'splash:abcdefghijklmnop:onboarding.funnel_entered:breathwork', mirrorGa: false },
    )
  })

  it('records nothing for a splash body with a bad sequence', async () => {
    await POST(req({ v: 'abcdefghijklmnop', event: 'onboarding.funnel_captured', props: { seq: 'not a slug', style: 'feature' } }))
    expect(track).not.toHaveBeenCalled()
  })
})
