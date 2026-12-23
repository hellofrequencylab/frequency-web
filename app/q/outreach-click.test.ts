import { beforeEach, describe, expect, it, vi } from 'vitest'

// EMAIL-127: a click on a cold-outreach drip link (source_tag outreach-<seq>) is an email click, and one that lands
// inside two minutes of the send is a mail scanner. A scanner still gets its redirect, but writes no scan row, no
// ledger event and no engagement event; it is logged as qr.scan.mail_scanner so the drop is visible.

type Row = Record<string, unknown>
const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const fx = vi.hoisted(() => ({
  code: {} as Record<string, unknown>,
  rpc: vi.fn(),
  track: vi.fn(async () => true),
  engagement: vi.fn(async () => ({ recorded: true })),
  info: vi.fn(),
  profileId: null as string | null,
}))

// after() needs a live request outside a test: run its work straight away so the counts can be asserted.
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
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => fx.profileId }))
vi.mock('@/lib/analytics/track', () => ({ track: (...a: unknown[]) => fx.track(...(a as [])) }))
vi.mock('@/lib/analytics/server-google-policy', () => ({ requestGoogleAllowed: async () => false }))
vi.mock('@/lib/analytics/ga-client-id', () => ({ readGaIdentity: async () => null }))
vi.mock('@/lib/engagement/events', () => ({ recordEngagementEvent: (...a: unknown[]) => fx.engagement(...(a as [])) }))
vi.mock('@/app/(main)/events/actions', () => ({ setRsvpStatus: async () => ({}), checkInEvent: async () => ({ ok: true }) }))
vi.mock('@/lib/entry-points/ab', () => ({ listActiveVariants: async () => [], pickVariant: () => null }))
vi.mock('@/lib/platform-flags', () => ({ referralsEnabled: async () => true }))
vi.mock('@/lib/connections/qr-capture', () => ({ captureQrContact: async () => null }))
vi.mock('@/lib/qr/event-invite', () => ({ makeEventInviteToken: () => 'token' }))
vi.mock('@/lib/crm/lead-capture', () => ({
  LEAD_GRAB_COOKIE: 'fq_lead_grab',
  LEAD_GRAB_MAX_AGE: 60,
  encodeLeadGrab: () => '',
  linkMemberToSpaceLead: async () => undefined,
}))
vi.mock('@/lib/log', () => ({
  log: { info: fx.info, warn: vi.fn(), error: vi.fn(), time: vi.fn() },
  briefError: (e: unknown) => String(e),
}))

import { GET } from './[slug]/route'

const codeRow = (sourceTag: string | null, sentMsAgo: number): Row => ({
  id: 'code-1',
  active: true,
  valid_from: null,
  valid_until: null,
  destination_type: 'url',
  target_url: 'https://frequency.test/walkthrough?utm_source=outreach&utm_medium=email&utm_campaign=outreach-abcd1234&utm_content=step1-call',
  alt_target_url: null,
  switch_at: null,
  node_id: null,
  circle_id: null,
  event_id: null,
  purpose: null,
  owner_profile_id: null,
  created_by: null,
  source_tag: sourceTag,
  space_id: null,
  splash: null,
  created_at: new Date(Date.now() - sentMsAgo).toISOString(),
})

async function click(): Promise<string> {
  const res = await GET(new Request('https://frequency.test/q/abc', { headers: { 'user-agent': BROWSER, cookie: 'fq_consent=granted' } }), {
    params: Promise.resolve({ slug: 'abc' }),
  })
  await new Promise((r) => setTimeout(r, 0))
  return res.headers.get('location') ?? ''
}

beforeEach(() => {
  fx.rpc.mockClear()
  fx.track.mockClear()
  fx.engagement.mockClear()
  fx.info.mockClear()
  fx.profileId = null
})

describe('cold outreach clicks at the /q door (EMAIL-127)', () => {
  it('a click 30 seconds after the send is a mail scanner: redirected, never counted', async () => {
    fx.code = codeRow('outreach-abcd1234', 30_000)
    fx.profileId = 'member-1'
    expect(await click()).toContain('/walkthrough')
    expect(fx.rpc).not.toHaveBeenCalled()
    expect(fx.track).not.toHaveBeenCalled()
    expect(fx.engagement).not.toHaveBeenCalled()
    expect(fx.info).toHaveBeenCalledWith('qr.scan.mail_scanner', expect.objectContaining({ codeId: 'code-1' }))
  })

  it('a click an hour after the send is a person, logged as an email click', async () => {
    fx.code = codeRow('outreach-abcd1234', 3_600_000)
    expect(await click()).toContain('/walkthrough')
    expect(fx.rpc).toHaveBeenCalledWith('record_qr_scan', expect.objectContaining({ p_code_id: 'code-1', p_variant: 'email' }))
    expect(fx.track).toHaveBeenCalledWith('qr.scanned', expect.objectContaining({ medium: 'email' }), null, expect.anything())
    expect(fx.info).not.toHaveBeenCalledWith('qr.scan.mail_scanner', expect.anything())
  })

  it('a printed code scanned seconds after it was made is still a person and still a qr scan', async () => {
    fx.code = codeRow(null, 5_000)
    await click()
    const args = fx.rpc.mock.calls[0]?.[1] as Row
    expect(args.p_medium).toBe('qr')
    expect(args.p_variant).toBeUndefined()
    expect(fx.track).toHaveBeenCalledWith('qr.scanned', expect.objectContaining({ medium: 'qr' }), null, expect.anything())
  })
})
