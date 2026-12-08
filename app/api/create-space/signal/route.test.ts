import { beforeEach, describe, expect, it, vi } from 'vitest'

// SEC-042: the builder's first-party count always lands; Google gets a copy only when this browser
// allows analytics.
const track = vi.fn(async () => true)
const allowed = vi.fn(async () => false)
vi.mock('@/lib/analytics/track', () => ({ track: (...a: unknown[]) => track(...(a as [])) }))
vi.mock('@/lib/analytics/server-google-policy', () => ({ requestGoogleAllowed: () => allowed() }))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: async () => true }))

import { POST } from './route'

const body = JSON.stringify({ v: 'abcdefghijklmnop', event: 'createspace.accent_picked', props: { accent: 3 } })
const BROWSER = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const req = (ua = BROWSER) => new Request('https://frequencylocal.com/api/create-space/signal', { method: 'POST', body, headers: { 'user-agent': ua } }) as never

describe('create-space signal sink', () => {
  beforeEach(() => { track.mockClear(); allowed.mockReset() })

  it('records the step but does not mirror it to Google when the browser declined', async () => {
    allowed.mockResolvedValue(false)
    expect((await POST(req())).status).toBe(204)
    expect(track).toHaveBeenCalledTimes(1)
    expect(track.mock.calls[0]).toEqual(expect.arrayContaining([expect.objectContaining({ mirrorGa: false })]))
  })

  it('mirrors it when the browser allows analytics', async () => {
    allowed.mockResolvedValue(true)
    await POST(req())
    expect(track.mock.calls[0]).toEqual(expect.arrayContaining([expect.objectContaining({ mirrorGa: true })]))
  })

  // SCAN-1573: a crawler or a scripted browser runs the builder's script too; its taps are not visits.
  it.each([
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36',
    '',
  ])('answers 204 and records nothing for an automated client (%s)', async (ua) => {
    expect((await POST(req(ua))).status).toBe(204)
    expect(track).not.toHaveBeenCalled()
  })
})
