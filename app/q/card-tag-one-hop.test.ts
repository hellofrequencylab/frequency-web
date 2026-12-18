import { beforeEach, describe, expect, it, vi } from 'vitest'

// PERF-053: an NFC tag whose code points at a member card (/c/<token>) opens the card in the same request. The
// phone used to go /q -> back to the phone -> /c -> back to the phone -> the page; the middle round trip was the
// slow frequencylocal.com the owner saw before his Spotlight. The scan is still logged (after the redirect).

type Row = Record<string, unknown>
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

const fx = vi.hoisted(() => ({
  code: {} as Record<string, unknown>,
  rpc: vi.fn(),
  cardTap: vi.fn(),
}))

vi.mock('next/server', async (orig) => ({ ...(await orig<typeof import('next/server')>()), after: (fn: () => unknown) => { void fn() } }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      const b: Row = {}
      b.select = () => b
      b.eq = () => b
      b.maybeSingle = async () => ({ data: fx.code, error: null })
      return b
    },
    rpc: (...a: unknown[]) => {
      fx.rpc(...a)
      return { then: (resolve: (v: unknown) => unknown) => resolve({ data: null, error: null }) }
    },
  }),
}))
vi.mock('@/app/c/[token]/route', async () => {
  const { NextResponse } = await import('next/server')
  return {
    GET: async (req: Request, ctx: { params: Promise<{ token: string }> }) => {
      fx.cardTap(req, (await ctx.params).token)
      return NextResponse.redirect('https://frequency.test/spaces/danieltyack/spotlight', 307)
    },
  }
})
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'member-1' }))
vi.mock('@/lib/analytics/track', () => ({ track: async () => true }))
vi.mock('@/lib/analytics/server-google-policy', () => ({ requestGoogleAllowed: async () => false }))
vi.mock('@/lib/analytics/ga-client-id', () => ({ readGaIdentity: async () => null }))
vi.mock('@/lib/engagement/events', () => ({ recordEngagementEvent: async () => ({ recorded: true }) }))
vi.mock('@/app/(main)/events/actions', () => ({ setRsvpStatus: async () => ({}), checkInEvent: async () => ({ ok: true }) }))
vi.mock('@/lib/entry-points/ab', () => ({ listActiveVariants: async () => [], pickVariant: () => null }))
vi.mock('@/lib/platform-flags', () => ({ referralsEnabled: async () => true }))
vi.mock('@/lib/connections/qr-capture', () => ({ captureQrContact: async () => null }))

import { GET } from './[slug]/route'

const codeRow = (target: string): Row => ({
  id: 'code-1', active: true, valid_from: null, valid_until: null, destination_type: 'url', target_url: target,
  alt_target_url: null, switch_at: null, node_id: null, circle_id: null, event_id: null, purpose: null,
  owner_profile_id: null, created_by: null, source_tag: 'nfc-tag', space_id: 'space-1', splash: null,
  created_at: '2026-11-01T00:00:00Z',
})

const tap = async () => {
  const res = await GET(new Request('https://frequency.test/q/2c83v9c?m=nfc', { headers: { 'user-agent': IPHONE } }), {
    params: Promise.resolve({ slug: '2c83v9c' }),
  })
  return res.headers.get('location') ?? ''
}

beforeEach(() => {
  fx.rpc.mockClear()
  fx.cardTap.mockClear()
})

describe('a tag that points at a member card (PERF-053)', () => {
  it('opens the card in the same request: the phone goes straight to the card’s page', async () => {
    fx.code = codeRow('/c/K5B4zsfYKur-TuzT8yAfbg')
    expect(await tap()).toBe('https://frequency.test/spaces/danieltyack/spotlight')
    expect(fx.cardTap).toHaveBeenCalledWith(expect.anything(), 'K5B4zsfYKur-TuzT8yAfbg')
    expect(fx.rpc).toHaveBeenCalledWith('record_qr_scan', expect.objectContaining({ p_code_id: 'code-1', p_medium: 'nfc' }))
  })

  it('leaves every other link a plain redirect', async () => {
    fx.code = codeRow('/spaces/danieltyack')
    expect(new URL(await tap()).pathname).toBe('/spaces/danieltyack')
    fx.code = codeRow('https://elsewhere.example/c/K5B4zsfYKur-TuzT8yAfbg')
    expect(await tap()).toContain('elsewhere.example')
    expect(fx.cardTap).not.toHaveBeenCalled()
  })
})
