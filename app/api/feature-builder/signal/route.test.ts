import { beforeEach, describe, expect, it, vi } from 'vitest'

// SCAN-1573: the anonymous funnel door (funnel.landing, funnel.cookie_choice, the quick builders) counts people,
// not crawlers. A rendering crawler runs FunnelLanding like a person, so a machine must get its 204 and no row.
const track = vi.fn(async () => true)
vi.mock('@/lib/analytics/track', () => ({ track: (...a: unknown[]) => track(...(a as [])) }))
vi.mock('@/lib/analytics/server-google-policy', () => ({ requestGoogleAllowed: async () => false }))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: async () => true }))

import { POST } from './route'

const BROWSER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const body = JSON.stringify({ v: 'abcdefghijklmnop', event: 'funnel.landing', props: {} })
const req = (ua: string) =>
  new Request('https://frequencylocal.com/api/feature-builder/signal', { method: 'POST', body, headers: { 'user-agent': ua } }) as never

describe('feature-builder signal sink', () => {
  beforeEach(() => track.mockClear())

  it('records a landing from a person', async () => {
    expect((await POST(req(BROWSER))).status).toBe(204)
    expect(track).toHaveBeenCalledTimes(1)
    expect(track.mock.calls[0]).toEqual(expect.arrayContaining(['funnel.landing']))
  })

  it.each([
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36',
    '',
  ])('answers 204 and records nothing for an automated client (%s)', async (ua) => {
    expect((await POST(req(ua))).status).toBe(204)
    expect(track).not.toHaveBeenCalled()
  })
})
