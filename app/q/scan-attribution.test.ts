import { beforeEach, describe, expect, it, vi } from 'vitest'

// WHAT A SCAN MAY CLAIM (QR Studio, round 4). The rule: attribution needs consent, a matching Space and a
// valid source. Unknown attribution stays blank. A redirect is never proof of membership or payment.
// The resolver is real; the database, the session and the Circle join are fakes. Every name is invented.

type Row = Record<string, unknown>
const BROWSER = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1'
const OWNER = '11111111-1111-4111-8111-111111111111'
const fx = vi.hoisted(() => ({
  code: {} as Record<string, unknown>,
  circle: null as Record<string, unknown> | null,
  profileId: null as string | null,
  holders: [] as string[],
  stewards: [] as string[],
  root: 'root-space' as string | null,
  variant: null as { key: string; targetUrl: string } | null,
  rpc: vi.fn(),
  join: vi.fn(async (..._a: unknown[]) => ({ data: { joined: true } })),
  lead: vi.fn(async (..._a: unknown[]) => 'contact-1'),
  track: vi.fn(async (..._a: unknown[]) => true),
}))

vi.mock('next/server', async (orig) => ({ ...(await orig<typeof import('next/server')>()), after: (fn: () => unknown) => { void fn() } }))
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const b: Row = {}
      b.select = () => b
      b.eq = () => b
      b.maybeSingle = async () => ({
        data: table === 'qr_codes' ? fx.code : table === 'circles' ? fx.circle : table === 'profiles' ? { web_role: 'none', handle: 'sample' } : null,
        error: null,
      })
      return b
    },
    rpc: async (...a: unknown[]) => { fx.rpc(...a); return { data: null, error: null } },
  }),
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => fx.profileId }))
vi.mock('@/lib/analytics/track', () => ({ track: fx.track }))
vi.mock('@/lib/analytics/server-google-policy', () => ({ requestGoogleAllowed: async () => false }))
vi.mock('@/lib/analytics/ga-client-id', () => ({ readGaIdentity: async () => null }))
vi.mock('@/lib/engagement/events', () => ({ recordEngagementEvent: async () => ({ recorded: true }) }))
vi.mock('@/app/(main)/events/actions', () => ({ setRsvpStatus: async () => ({ data: undefined }), checkInEvent: async () => ({ ok: true }) }))
vi.mock('@/app/c/[token]/route', () => ({ GET: async () => new Response(null, { status: 404 }) }))
vi.mock('@/lib/entry-points/ab', () => ({ listActiveVariants: async () => (fx.variant ? [fx.variant] : []), pickVariant: (v: unknown[]) => v[0] ?? null }))
vi.mock('@/lib/platform-flags', () => ({ referralsEnabled: async () => true }))
vi.mock('@/lib/connections/qr-capture', () => ({ captureQrContact: async () => null }))
vi.mock('@/lib/events/placement', () => ({
  listSpaceEventCreatorIds: async () => fx.holders,
  listSpaceStewardIds: async () => fx.stewards,
}))
vi.mock('@/lib/spaces/store', () => ({ loadRootSpaceId: async () => fx.root }))
vi.mock('@/lib/circles/join', () => ({ joinCircleAsMember: fx.join }))
vi.mock('@/lib/crm/lead-capture', () => ({
  LEAD_GRAB_COOKIE: 'fq_lead_grab', LEAD_GRAB_MAX_AGE: 60,
  encodeLeadGrab: (g: unknown) => JSON.stringify(g), linkMemberToSpaceLead: fx.lead,
}))

import type { NextResponse } from 'next/server'
import { GET } from './[slug]/route'
import { scanConsent, scanIsInvite } from '@/lib/qr/scan-attribution'

const ATTRIBUTION = ['fq_src', 'fq_attr', 'fq_ref', 'fq_var', 'fq_lead_grab']

async function open(init: { cookie?: string; country?: string; method?: string; purpose?: string } = {}) {
  const headers: Record<string, string> = { 'user-agent': BROWSER }
  if (init.cookie) headers.cookie = init.cookie
  if (init.country) headers['x-vercel-ip-country'] = init.country
  if (init.purpose) headers.purpose = init.purpose
  const res = (await GET(new Request('https://frequency.test/q/door-west', { method: init.method, headers }), {
    params: Promise.resolve({ slug: 'door-west' }),
  })) as NextResponse
  await Promise.resolve()
  return {
    path: new URL(res.headers.get('location')!).pathname,
    set: res.cookies.getAll().map((c) => c.name).filter((n) => ATTRIBUTION.includes(n)).sort(),
    cookies: res.cookies,
  }
}

beforeEach(() => {
  // A Space lead code its maker still holds, with a split test running: every attribution cookie is in play.
  fx.code = {
    id: 'code-1', active: true, valid_from: null, valid_until: null, destination_type: 'url', target_url: '/first',
    alt_target_url: null, switch_at: null, node_id: null, circle_id: null, event_id: null, purpose: 'lead',
    owner_profile_id: OWNER, created_by: OWNER, source_tag: 'winter-poster', space_id: 'sample-studio', splash: null,
    created_at: '2026-01-01T00:00:00.000Z',
  }
  fx.circle = null
  fx.profileId = null
  fx.holders = [OWNER]
  fx.stewards = []
  fx.root = 'root-space'
  fx.variant = { key: 'b', targetUrl: '/second' }
  fx.rpc.mockClear()
  fx.join.mockClear()
  fx.lead.mockClear()
  fx.track.mockClear()
})

describe('consent comes first', () => {
  const ALL = [...ATTRIBUTION].sort()

  it('a scan with no consent choice never attributes, including in the US', async () => {
    expect((await open({ country: 'US' })).set).toEqual([])
    expect((await open()).set).toEqual([])
  })
  it('a visitor who said no gets the redirect and no attribution cookie of any kind', async () => {
    const res = await open({ country: 'US', cookie: 'fq_consent=denied' })
    expect(res.path).toBe('/second')
    expect(res.set).toEqual([])
  })
  it('a visitor where consent must come first, who has not answered, gets none either', async () => {
    expect((await open({ country: 'DE' })).set).toEqual([])
    expect((await open({ country: 'GB', cookie: 'theme=dark' })).set).toEqual([])
  })
  it('the same visitor after a yes is attributed', async () => {
    expect((await open({ country: 'DE', cookie: 'theme=dark; fq_consent=granted' })).set).toEqual(ALL)
  })
  it('the scan is still counted without consent: the count holds no person and nothing is stored on the phone', async () => {
    await open({ country: 'DE' })
    expect(fx.rpc).toHaveBeenCalledTimes(1)
    expect(fx.rpc.mock.calls[0]![1].p_profile).toBeUndefined()
  })
  it('a signed-in member who said no is not written into the Space contact list by a scan', async () => {
    fx.profileId = 'local-member'
    await open({ cookie: 'fq_consent=denied' })
    expect(fx.lead).not.toHaveBeenCalled()
    const declined = fx.rpc.mock.calls[0]![1]
    expect(declined.p_profile).toBeUndefined()
    expect(declined.p_variant).toBeUndefined()
    expect(declined.p_city).toBeUndefined()
    await open({ cookie: 'fq_consent=granted' })
    expect(fx.lead).toHaveBeenCalledTimes(1)
  })
  it('a signed-in member who said no is counted once as nobody: no profile, place or split-test arm on the scan row, and no event in their name', async () => {
    fx.profileId = 'local-member'
    const place = { 'x-vercel-ip-country': 'US', 'x-vercel-ip-city': 'Sampletown', 'x-vercel-ip-latitude': '45.5', 'x-vercel-ip-longitude': '-122.6' }
    const scan = async (cookie: string) => {
      fx.rpc.mockClear()
      fx.track.mockClear()
      await GET(new Request('https://frequency.test/q/door-west', { headers: { 'user-agent': BROWSER, cookie, ...place } }), { params: Promise.resolve({ slug: 'door-west' }) })
      await new Promise((r) => setTimeout(r, 0))
      return fx.rpc.mock.calls.map((c) => c[1] as Record<string, unknown>)
    }
    for (let i = 0; i < 2; i++) {
      expect(await scan('fq_consent=denied')).toEqual([{ p_code_id: 'code-1', p_medium: 'qr' }])
      expect(fx.track).not.toHaveBeenCalled()
    }
    // The same member after a yes: the row carries them, and the event is theirs.
    expect(await scan('fq_consent=granted')).toEqual([{ p_code_id: 'code-1', p_medium: 'qr', p_profile: 'local-member', p_country: 'US', p_city: 'Sampletown', p_lat: 45.5, p_lng: -122.6, p_variant: 'b' }])
    expect(fx.track.mock.calls.map((c) => c[2])).toEqual(['local-member'])
  })
  it('reads consent from the request alone', () => {
    const h = (cookie: string | null, country?: string) => {
      const headers = new Headers()
      if (cookie) headers.set('cookie', cookie)
      if (country) headers.set('x-vercel-ip-country', country)
      return headers
    }
    expect(scanConsent(h(null))).toBe(false)
    expect(scanConsent(h(null, 'FR'))).toBe(false)
    expect(scanConsent(h('fq_consent=granted', 'FR'))).toBe(true)
    expect(scanConsent(h('a=1;fq_consent=denied'))).toBe(false)
    // A value that is neither answer is no answer. A cookie whose name only ends the same is another cookie.
    expect(scanConsent(h('fq_consent=yes', 'FR'))).toBe(false)
    expect(scanConsent(h('xfq_consent=granted', 'FR'))).toBe(false)
  })
})

describe('a valid source', () => {
  it('a machine opening the link is redirected and leaves no attribution', async () => {
    expect((await open({ method: 'HEAD' })).set).toEqual([])
    expect((await open({ purpose: 'prefetch' })).set).toEqual([])
    expect(fx.rpc).not.toHaveBeenCalled()
  })
  it('a machine is not a source even when the request carries a yes: no cookie, no count, no lead, signed in or not', async () => {
    const yes = 'fq_consent=granted'
    for (const who of [null, 'local-member']) {
      fx.profileId = who
      expect((await open({ method: 'HEAD', cookie: yes })).set).toEqual([])
      expect((await open({ purpose: 'prefetch', cookie: yes })).set).toEqual([])
    }
    expect(fx.rpc).not.toHaveBeenCalled()
    expect(fx.lead).not.toHaveBeenCalled()
    expect(fx.track).not.toHaveBeenCalled()
    // A person with the same yes is attributed, so the refusals above are the machine rule and nothing else.
    fx.profileId = null
    expect((await open({ cookie: yes })).set).toEqual([...ATTRIBUTION].sort())
  })
  it('a code that is switched off attributes nothing', async () => {
    fx.code.active = false
    const res = await open({ cookie: 'fq_consent=granted' })
    expect(res.path).toBe('/code-unavailable')
    expect(res.cookies.getAll()).toEqual([])
  })
})

describe('a matching Space', () => {
  it('a Space code whose maker no longer holds that Space credits nobody and captures no lead', async () => {
    fx.holders = []
    const res = await open({ cookie: 'fq_consent=granted' })
    expect(res.set).toEqual(['fq_attr', 'fq_src', 'fq_var'])
    expect(res.cookies.get('fq_ref')).toBeUndefined()
  })
  it('the pending lead names the Space on the code and no other', async () => {
    const grab = JSON.parse((await open({ cookie: 'fq_consent=granted' })).cookies.get('fq_lead_grab')!.value)
    expect(grab.s).toBe('sample-studio')
    expect(grab.by).toBe(OWNER)
  })
  it('a personal code, which has no Space or the platform hub, still credits its owner', async () => {
    fx.holders = []
    Object.assign(fx.code, { purpose: 'referral', space_id: null })
    expect((await open({ cookie: 'fq_consent=granted' })).cookies.get('fq_ref')!.value).toBe(OWNER)
    fx.code.space_id = 'root-space'
    expect((await open({ cookie: 'fq_consent=granted' })).cookies.get('fq_ref')!.value).toBe(OWNER)
  })
  it('when the platform hub cannot be read, a Space code credits nobody', async () => {
    fx.root = null
    fx.holders = []
    expect((await open({ cookie: 'fq_consent=granted' })).cookies.get('fq_ref')).toBeUndefined()
  })
})

describe('a scan is never proof of membership or payment', () => {
  beforeEach(() => {
    Object.assign(fx.code, { destination_type: 'circle', circle_id: 'circle-1', purpose: null, target_url: null })
    fx.variant = null
    fx.profileId = 'local-member'
  })
  const scanInto = async (access: unknown) => {
    fx.circle = { slug: 'moon', host_id: OWNER, space_id: 'sample-studio', access }
    fx.join.mockClear()
    expect((await open({ cookie: 'fq_consent=granted' })).path).toBe('/circles/moon')
    return (fx.join.mock.calls[0]![2] as { invited: boolean }).invited
  }

  it("the Host's code is an invite to an open or invite-only Circle", async () => {
    expect(await scanInto('invite')).toBe(true)
    expect(await scanInto('circle_members')).toBe(true)
    expect(await scanInto('open')).toBe(true)
    expect(await scanInto(null)).toBe(true)
  })
  it("the Host's code does not open a Circle that a membership or a payment opens", async () => {
    expect(await scanInto('tier')).toBe(false)
    expect(await scanInto('space_paid_members')).toBe(false)
    expect(await scanInto('space_members')).toBe(false)
  })
  it('an access value this code does not know is not an invite', async () => {
    expect(await scanInto('gold')).toBe(false)
    expect(scanIsInvite(undefined)).toBe(true)
    expect(scanIsInvite(7)).toBe(false)
  })
  it('a code made by someone with no say over the Circle is never an invite', async () => {
    fx.code.created_by = '22222222-2222-4222-8222-222222222222'
    fx.code.owner_profile_id = null
    expect(await scanInto('invite')).toBe(false)
  })
})
