import { beforeEach, describe, expect, it, vi } from 'vitest'

// ASK BEFORE A SCAN RECORDS A PERSON (owner, 2026-12-21). The resolver, the question and the answer are the
// real ones. MOCKED: the tables, the session, the ledger write and the two event actions. Names are invented.

type Row = Record<string, unknown>
const BROWSER = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1'
const fx = vi.hoisted(() => ({
  me: null as string | null,
  tables: {} as Record<string, Record<string, unknown>[]>,
  rpc: vi.fn(),
  ledger: vi.fn(async (..._a: unknown[]) => ({ recorded: true, id: 'e' })),
  rsvp: vi.fn(async (..._a: unknown[]): Promise<unknown> => ({ data: undefined })),
  checkIn: vi.fn(async (..._a: unknown[]): Promise<unknown> => ({ ok: true })),
}))
vi.mock('server-only', () => ({}))
vi.mock('next/server', async (orig) => ({ ...(await orig<typeof import('next/server')>()), after: (fn: () => unknown) => { void fn() } }))
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      let rows = fx.tables[table] ?? []
      const b = {
        select: () => b, limit: () => b, order: () => b,
        eq: (c: string, v: unknown) => { rows = rows.filter((r) => r[c] === v); return b },
        in: (c: string, v: unknown[]) => { rows = rows.filter((r) => v.includes(r[c])); return b },
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (done: (r: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(done),
      }
      return b
    },
    rpc: async (...a: unknown[]) => { fx.rpc(...a); return { data: null, error: null } },
  }),
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => fx.me, requireProfileId: async () => fx.me }))
vi.mock('@/lib/analytics/track', () => ({ track: async () => true }))
vi.mock('@/lib/analytics/server-google-policy', () => ({ requestGoogleAllowed: async () => false }))
vi.mock('@/lib/analytics/ga-client-id', () => ({ readGaIdentity: async () => null }))
vi.mock('@/lib/engagement/events', () => ({ recordEngagementEvent: fx.ledger }))
vi.mock('@/app/(main)/events/actions', () => ({ setRsvpStatus: fx.rsvp, checkInEvent: fx.checkIn }))
vi.mock('@/app/c/[token]/route', () => ({ GET: async () => new Response(null, { status: 404 }) }))
vi.mock('@/lib/entry-points/ab', () => ({ listActiveVariants: async () => [], pickVariant: () => null }))
vi.mock('@/lib/platform-flags', () => ({ referralsEnabled: async () => false }))
vi.mock('@/lib/connections/qr-capture', () => ({ captureQrContact: async () => null }))
vi.mock('@/lib/events/placement', () => ({ listSpaceEventCreatorIds: async () => [], listSpaceStewardIds: async () => [] }))
vi.mock('@/lib/spaces/store', () => ({ loadRootSpaceId: async () => null }))
vi.mock('@/lib/circles/join', () => ({ joinCircleAsMember: async () => ({}) }))
vi.mock('@/lib/crm/lead-capture', () => ({ LEAD_GRAB_COOKIE: 'x', LEAD_GRAB_MAX_AGE: 1, encodeLeadGrab: () => '', linkMemberToSpaceLead: async () => null }))

import { GET } from './[slug]/route'
import { confirmScan } from '@/app/(main)/scan/confirm/[slug]/actions'
import { readScanAsk } from '@/lib/qr/scan-ask'
import { CONSENT_COOKIE } from '@/lib/consent/cookie-consent'

const open = async (path = '/q/stop-1', headers: Record<string, string> = {}) => {
  const res = await GET(new Request('https://frequency.test' + path, { headers: { 'user-agent': BROWSER, ...headers } }), { params: Promise.resolve({ slug: 'stop-1' }) })
  await new Promise((r) => setTimeout(r, 0))
  const to = new URL(res.headers.get('location')!)
  return to.pathname + (to.searchParams.has('utm_source') ? '' : to.search)
}
const code = (over: Row): Row => ({
  id: 'c1', slug: 'stop-1', active: true, valid_from: null, valid_until: null, destination_type: 'url', target_url: '/garden', alt_target_url: null,
  switch_at: null, node_id: null, circle_id: null, event_id: null, purpose: null, owner_profile_id: null, created_by: null, source_tag: null,
  space_id: null, splash: null, created_at: '2026-01-01T00:00:00.000Z', ...over,
})
const hunt = (over: Row = {}): Row => ({ id: 'h1', name: 'Harbor Hunt', is_active: true, criteria: { type: 'qr_scan' }, valid_from: null, valid_until: null, ...over })
const nothingSaved = () => { expect(fx.ledger).not.toHaveBeenCalled(); expect(fx.rsvp).not.toHaveBeenCalled(); expect(fx.checkIn).not.toHaveBeenCalled() }

beforeEach(() => {
  vi.clearAllMocks()
  fx.me = 'member-1'
  fx.tables = { qr_codes: [code({})], events: [{ id: 'e1', slug: 'open-day', title: 'Open Day' }], challenge_qr_codes: [], season_challenges: [], engagement_events: [] }
})

describe('an event code', () => {
  beforeEach(() => { fx.tables.qr_codes = [code({ destination_type: 'event', event_id: 'e1' })] })
  it('asks a signed-in member and saves nothing by being opened', async () => {
    expect(await open()).toBe('/scan/confirm/stop-1')
    expect(await open('/q/stop-1?m=nfc')).toBe('/scan/confirm/stop-1?m=nfc')
    expect(await readScanAsk('stop-1', 'member-1')).toMatchObject({ kind: 'event', title: 'Open Day' })
    nothingSaved()
  })
  it('asks the same way after a yes to cookies: that was not a yes to checking in', async () => {
    expect(await open('/q/stop-1', { cookie: CONSENT_COOKIE + '=granted' })).toBe('/scan/confirm/stop-1')
    nothingSaved()
  })
  it('saves the place, then checks in, on a yes', async () => {
    expect(await confirmScan('stop-1', null)).toEqual({ to: '/events/open-day' })
    expect(fx.rsvp).toHaveBeenCalledWith('e1', 'going')
    expect(fx.checkIn).toHaveBeenCalledWith('e1')
    expect(fx.rsvp.mock.invocationCallOrder[0]).toBeLessThan(fx.checkIn.mock.invocationCallOrder[0])
  })
  it('still says why the door said no', async () => {
    fx.checkIn.mockResolvedValueOnce({ ok: false, reason: 'window_closed' })
    expect(await confirmScan('stop-1', null)).toEqual({ to: '/events/open-day?door=window_closed' })
    fx.rsvp.mockResolvedValueOnce({ error: 'full' }); fx.checkIn.mockResolvedValueOnce({ ok: false, reason: 'not_going' })
    expect(await confirmScan('stop-1', null)).toEqual({ to: '/events/open-day?door=rsvp_refused' })
    fx.checkIn.mockRejectedValueOnce(new Error('offline'))
    expect(await confirmScan('stop-1', null)).toEqual({ to: '/events/open-day?door=failed' })
  })
  it('goes to the event on a no, with nothing saved and the scan counted once', async () => {
    await open()
    expect(await open('/q/stop-1?asked=1')).toBe('/events/open-day')
    expect(fx.rpc).toHaveBeenCalledTimes(1)
    nothingSaved()
  })
  it('sends a signed-out visitor to the guest form as before, even with asked in the address', async () => {
    fx.me = null
    expect(await open()).toBe('/events/open-day?door=guest')
    expect(await open('/q/stop-1?asked=1')).toBe('/events/open-day?door=guest')
    nothingSaved()
  })
  it('does nothing for an answer from someone signed out or a code that has been switched off', async () => {
    fx.tables.qr_codes = [code({ destination_type: 'event', event_id: 'e1', active: false })]
    expect(await confirmScan('stop-1', null)).toEqual({ to: '/q/stop-1?asked=1' })
    fx.me = null
    expect((await confirmScan('stop-1', null)).to).toMatch(/^\/sign-in/)
    nothingSaved()
  })
  it('one yes covers a Hunt the code is also in', async () => {
    fx.tables.challenge_qr_codes = [{ challenge_id: 'h1', qr_code_id: 'c1' }]; fx.tables.season_challenges = [hunt()]
    await confirmScan('stop-1', null)
    expect(fx.ledger).toHaveBeenCalledTimes(1)
    expect(fx.checkIn).toHaveBeenCalledTimes(1)
  })
})

describe('a code in a running Hunt', () => {
  beforeEach(() => { fx.tables.challenge_qr_codes = [{ challenge_id: 'h1', qr_code_id: 'c1' }]; fx.tables.season_challenges = [hunt()] })
  it('asks first, whatever was said about cookies', async () => {
    for (const cookie of ['', CONSENT_COOKIE + '=granted', CONSENT_COOKIE + '=denied']) expect(await open('/q/stop-1', { cookie })).toBe('/scan/confirm/stop-1')
    expect(await readScanAsk('stop-1', 'member-1')).toEqual({ kind: 'hunt', codeId: 'c1', hunts: ['Harbor Hunt'] })
    nothingSaved()
  })
  it('counts on a yes, then carries on to where the code leads, with the scan logged once', async () => {
    await open()
    expect(await confirmScan('stop-1', 'nfc')).toEqual({ to: '/q/stop-1?asked=1&m=nfc' })
    expect(fx.ledger).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: 'qrscan:c1:member-1', gamificationEvent: { type: 'qr_scan', profileId: 'member-1', qrCodeId: 'c1' } }))
    expect(await open('/q/stop-1?asked=1&m=nfc')).toBe('/garden')
    expect(fx.ledger).toHaveBeenCalledTimes(1)
    expect(fx.rpc).toHaveBeenCalledTimes(1)
  })
  it('counts nothing on a no, even with cookies accepted', async () => {
    expect(await open('/q/stop-1?asked=1', { cookie: CONSENT_COOKIE + '=granted' })).toBe('/garden')
    nothingSaved()
  })
  it('does not ask again once counted, or when the Hunt is not running, or a visitor or a machine', async () => {
    fx.tables.engagement_events = [{ id: 'x', idempotency_key: 'qrscan:c1:member-1' }]
    expect(await open()).toBe('/garden')
    fx.tables.engagement_events = []
    for (const over of [{ is_active: false }, { valid_until: '2026-01-01T00:00:00Z' }, { valid_from: '2099-01-01T00:00:00Z' }, { criteria: { type: 'streak' } }]) {
      fx.tables.season_challenges = [hunt(over)]
      expect(await open()).toBe('/garden')
    }
    fx.tables.season_challenges = [hunt()]
    expect(await open('/q/stop-1', { 'user-agent': 'curl/8' })).toBe('/garden')
    fx.me = null
    expect(await open()).toBe('/garden')
    nothingSaved()
  })
})

describe('any other code', () => {
  it('is kept in the member’s history only with their consent', async () => {
    expect(await open()).toBe('/garden')
    nothingSaved()
    await open('/q/stop-1', { cookie: CONSENT_COOKIE + '=granted' })
    expect(fx.ledger).toHaveBeenCalledTimes(1)
  })
})
