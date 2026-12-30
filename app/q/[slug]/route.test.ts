import { describe, it, expect, vi, beforeEach } from 'vitest'

// ─────────────────────────────────────────────────────────────────────────────
// The event branch of the QR door carries its outcome (scan-2 L5-21).
//
// Both action results used to be dropped, so a refused RSVP write and a refused check-in both
// landed the scanner on the event page with nothing to say. Now:
//   * a refused RSVP write (`{ error }`)              → /events/<slug>?door=rsvp_refused
//   * a refused check-in (`{ ok: false, reason }`)     → /events/<slug>?door=<reason>
//   * an action that THROWS                            → /events/<slug>?door=failed, logged at warn
//   * both went through                                → /events/<slug> with no flag
// The door never 500s. Pinned on FAKES for the two actions; the page's rendering of `?door=` is the
// page owner's row (app/q/qr-event-rsvp.test.ts pins the call shape, this file pins the outcome).
// ─────────────────────────────────────────────────────────────────────────────

type Row = Record<string, unknown>

const fx = vi.hoisted(() => ({
  setRsvpStatus: vi.fn(async (): Promise<unknown> => ({ data: undefined })),
  checkInEvent: vi.fn(async (): Promise<Row> => ({ ok: true })),
  warn: vi.fn(),
  profileId: 'member-1' as string | null,
}))

const CODE: Row = {
  id: 'code-1',
  active: true,
  valid_from: null,
  valid_until: null,
  destination_type: 'event',
  target_url: null,
  alt_target_url: null,
  switch_at: null,
  node_id: null,
  circle_id: null,
  event_id: 'event-1',
  purpose: null,
  owner_profile_id: null,
  source_tag: null,
  space_id: null,
  splash: null,
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const b: Row = {}
      b.select = () => b
      b.eq = () => b
      b.maybeSingle = async () => ({
        data: table === 'qr_codes' ? CODE : table === 'events' ? { slug: 'moon-circle', title: 'Moon Circle' } : null,
        error: null,
      })
      return b
    },
    rpc: () => ({ then: (resolve: (v: unknown) => unknown) => resolve({ data: null, error: null }) }),
  }),
}))
// after() needs a live request outside a test: run its work straight away so the counts can be asserted.
vi.mock('next/server', async (orig) => ({ ...(await orig<typeof import('next/server')>()), after: (fn: () => unknown) => { void fn() } }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => fx.profileId }))
vi.mock('@/lib/analytics/track', () => ({ track: async () => undefined }))
vi.mock('@/lib/engagement/events', () => ({ recordEngagementEvent: async () => ({ recorded: false }) }))
vi.mock('@/app/(main)/circles/actions', () => ({ joinCircle: async () => undefined }))
vi.mock('@/app/(main)/events/actions', () => ({
  setRsvpStatus: fx.setRsvpStatus,
  checkInEvent: fx.checkInEvent,
}))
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
  log: { info: vi.fn(), warn: fx.warn, error: vi.fn(), time: vi.fn() },
  briefError: (e: unknown) => (e instanceof Error ? e.message : String(e)),
}))

import { GET } from './route'
import { confirmScan } from '@/app/(main)/scan/confirm/[slug]/actions'

// A person's phone. With no browser name the scan reads as a machine, which is never asked to check in.
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
async function scan(): Promise<URL> {
  const res = await GET(new Request('https://frequency.test/q/moon', { headers: { 'user-agent': PHONE } }), { params: Promise.resolve({ slug: 'moon' }) })
  expect(res.status).toBeGreaterThanOrEqual(300)
  expect(res.status).toBeLessThan(400)
  return new URL(res.headers.get('location') ?? '')
}

beforeEach(() => {
  fx.setRsvpStatus.mockReset()
  fx.setRsvpStatus.mockResolvedValue({ data: undefined })
  fx.checkInEvent.mockReset()
  fx.checkInEvent.mockResolvedValue({ ok: true })
  fx.warn.mockClear()
  fx.profileId = 'member-1'
})

// Checking in needs a yes (owner, 2026-12-21). So for a signed-in member the scan leads to the question,
// and the outcome below is what the yes returns (app/(main)/scan/confirm/[slug]/actions.ts).
async function door(): Promise<URL> {
  expect((await scan()).pathname).toBe('/scan/confirm/moon')
  return new URL((await confirmScan('moon', null)).to, 'https://frequency.test')
}

describe('the QR door carries its outcome to the event page', () => {
  it('success → the event page with NO flag', async () => {
    const url = await door()
    expect(url.pathname).toBe('/events/moon-circle')
    expect(url.searchParams.has('door')).toBe(false)
    expect(fx.setRsvpStatus).toHaveBeenCalledWith('event-1', 'going')
    expect(fx.checkInEvent).toHaveBeenCalledWith('event-1')
    expect(fx.warn).not.toHaveBeenCalled()
  })

  it('🔴 a refused RSVP write → ?door=rsvp_refused, logged at warn', async () => {
    fx.setRsvpStatus.mockResolvedValue({ error: 'Your seat could not be saved.' })
    const url = await door()
    expect(url.pathname).toBe('/events/moon-circle')
    expect(url.searchParams.get('door')).toBe('rsvp_refused')
    expect(fx.warn).toHaveBeenCalledWith('qr.door.rsvp_refused', expect.objectContaining({ eventId: 'event-1' }))
  })

  it('🔴 a refused check-in → ?door=<reason>', async () => {
    fx.checkInEvent.mockResolvedValue({ ok: false, reason: 'window_closed' })
    const url = await door()
    expect(url.searchParams.get('door')).toBe('window_closed')
    expect(fx.warn).toHaveBeenCalledWith('qr.door.checkin_refused', expect.objectContaining({ reason: 'window_closed' }))
  })

  it('a refused RSVP wins over the not_going that follows from it', async () => {
    fx.setRsvpStatus.mockResolvedValue({ error: 'refused' })
    fx.checkInEvent.mockResolvedValue({ ok: false, reason: 'not_going' })
    const url = await door()
    expect(url.searchParams.get('door')).toBe('rsvp_refused')
  })

  it('a silent void from setRsvpStatus (signed out / closed) is not a refusal', async () => {
    fx.setRsvpStatus.mockResolvedValue(undefined)
    const url = await door()
    expect(url.searchParams.has('door')).toBe(false)
  })

  it('the door never 500s: a throwing action → ?door=failed, logged at warn', async () => {
    fx.setRsvpStatus.mockRejectedValue(new Error('boom'))
    fx.checkInEvent.mockRejectedValue(new Error('boom again'))
    const url = await door()
    expect(url.pathname).toBe('/events/moon-circle')
    expect(url.searchParams.get('door')).toBe('failed')
    expect(fx.warn).toHaveBeenCalledWith('qr.door.rsvp_threw', expect.objectContaining({ error: 'boom' }))
    expect(fx.warn).toHaveBeenCalledWith('qr.door.checkin_threw', expect.objectContaining({ error: 'boom again' }))
  })

  it('🔴 an anonymous scan runs neither action and lands on the guest form: ?door=guest (PROG-GD4)', async () => {
    // The event page renders `door=guest` as the guest door line and leads with the guest RSVP
    // form for this event (app/(main)/events/[slug]/page.tsx, door-note.ts), instead of the note
    // explaining that checking in needs an account.
    fx.profileId = null
    const url = await scan()
    expect(url.pathname).toBe('/events/moon-circle')
    expect(url.searchParams.get('door')).toBe('guest')
    expect(fx.setRsvpStatus).not.toHaveBeenCalled()
    expect(fx.checkInEvent).not.toHaveBeenCalled()
    expect(fx.warn).not.toHaveBeenCalled()
  })

  it('a signed-in scan by itself runs neither action: it stops at the question', async () => {
    const url = await scan()
    expect(url.pathname).toBe('/scan/confirm/moon')
    expect(fx.setRsvpStatus).not.toHaveBeenCalled()
    expect(fx.checkInEvent).not.toHaveBeenCalled()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// SPLASH (SCAN-780): the editor promises a small landing page (heading, blurb, image, links). A scan
// renders that page whenever the splash has more to show than one bare link; only a single link with
// no blurb and no image skips straight to its url.
// ─────────────────────────────────────────────────────────────────────────────
describe('a splash scan shows what the owner authored (SCAN-780)', () => {
  const withSplash = async (splash: Row | null) => {
    const prev = CODE.splash
    CODE.splash = splash
    try {
      return await GET(new Request('https://frequency.test/q/moon'), { params: Promise.resolve({ slug: 'moon' }) })
    } finally {
      CODE.splash = prev
    }
  }

  it('🔴 heading + blurb + image + three links → the landing page renders with all of it', async () => {
    const res = await withSplash({
      heading: 'Moon Circle',
      blurb: 'Every full moon, on the hill.',
      imageUrl: 'https://img.test/moon.png',
      links: [
        { label: 'Book a seat', url: 'https://a.test/book' },
        { label: 'The menu', url: '/menu' },
        { label: 'Say hi', url: 'https://c.test' },
      ],
    })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    const html = await res.text()
    expect(html).toContain('Moon Circle')
    expect(html).toContain('Every full moon, on the hill.')
    expect(html).toContain('https://img.test/moon.png')
    expect(html).toContain('Book a seat')
    expect(html).toContain('https://frequency.test/menu')
    expect(html).toContain('Say hi')
  })

  it('a bare single link (no blurb, no image) still goes straight to it', async () => {
    const res = await withSplash({ heading: 'Moon Circle', links: [{ label: 'Book', url: 'https://a.test/book' }] })
    expect(res.status).toBeGreaterThanOrEqual(300)
    expect(res.status).toBeLessThan(400)
    expect(res.headers.get('location')).toBe('https://a.test/book')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// LIVE-3982: a frequ.co tap used to land with no utm marks, so GA4 filed local group posts, flyers
// and tags under Direct. Same-site landings now carry an allowlisted pair + the code id.
// ─────────────────────────────────────────────────────────────────────────────
describe('a url code tags same-site landings for GA4 (LIVE-3982)', () => {
  const asUrlCode = async (target: string, sourceTag: string | null) => {
    const prev = { ...CODE }
    Object.assign(CODE, { destination_type: 'url', target_url: target, source_tag: sourceTag, event_id: null })
    try {
      return new URL((await scan()).toString())
    } finally {
      Object.assign(CODE, prev)
    }
  }

  it('🔴 a local group post lands as local-groups/social with the code id', async () => {
    const url = await asUrlCode('https://frequency.test/join?x=1', 'local-groups-dec')
    expect(url.pathname).toBe('/join')
    expect(url.searchParams.get('x')).toBe('1')
    expect(url.searchParams.get('utm_source')).toBe('local-groups')
    expect(url.searchParams.get('utm_medium')).toBe('social')
    expect(url.searchParams.get('utm_campaign')).toBe('code-1')
  })

  it('an untagged relative target lands as qr_scan/qr', async () => {
    const url = await asUrlCode('/discover/events', null)
    expect(url.searchParams.get('utm_source')).toBe('qr_scan')
    expect(url.searchParams.get('utm_medium')).toBe('qr')
  })

  it('a target that already names its source is left alone', async () => {
    const url = await asUrlCode('https://frequency.test/join?utm_source=email&utm_medium=email', 'local-groups-dec')
    expect(url.searchParams.get('utm_source')).toBe('email')
    expect(url.searchParams.has('utm_campaign')).toBe(false)
  })

  it('an off-site target is untouched', async () => {
    const url = await asUrlCode('https://other.test/page', 'local-groups-dec')
    expect(url.toString()).toBe('https://other.test/page')
  })
})

describe('QR attribution consent', () => {
  it.each([
    ['', false],
    ['fq_consent=denied', false],
    ['fq_consent=granted; fq_ga_optout=1', false],
    ['fq_consent=granted; fq_consent=denied', false],
    ['fq_consent=granted', true],
  ] as const)('redirects and respects the cookie choice %s', async (cookie, consent) => {
    const original = { ...CODE }
    try {
      fx.profileId = null
      Object.assign(CODE, { destination_type: 'url', target_url: '/join', owner_profile_id: 'creator', event_id: null })
      const response = await GET(new Request('https://frequency.test/q/moon', { headers: { cookie, 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36' } }), {
        params: Promise.resolve({ slug: 'moon' }),
      })
      expect(new URL(response.headers.get('location')!).pathname).toBe('/join')
      for (const key of ['fq_src', 'fq_attr', 'fq_ref']) expect(response.cookies.has(key), key).toBe(consent)
    } finally {
      Object.assign(CODE, original)
    }
  })
})

it('resolves the same printed address before and after its scheduled change',async()=>{
  const saved={...CODE}
  try {
    Object.assign(CODE,{destination_type:'url',event_id:null,target_url:'/early',alt_target_url:'/later',
      switch_at:new Date(Date.now()+60000).toISOString()})
    expect((await scan()).pathname).toBe('/early')
    Object.assign(CODE,{switch_at:new Date(Date.now()-60000).toISOString()})
    expect((await scan()).pathname).toBe('/later')
  } finally { Object.assign(CODE,saved) }
})

it('keeps one printed slug for immediate edits and switches to the next event at the exact scheduled instant', async () => {
  const original = { ...CODE }
  const at = Date.parse('2027-02-02T10:00:00.000Z')
  const clock = vi.spyOn(Date, 'now').mockReturnValue(at - 1)
  try {
    fx.profileId = null
    Object.assign(CODE, {
      destination_type: 'url',
      event_id: null,
      target_url: 'https://frequency.test/events/first',
      switch_at: null,
      alt_target_url: null,
    })
    expect((await scan()).pathname).toBe('/events/first')
    CODE.target_url = 'https://frequency.test/events/second'
    expect((await scan()).pathname).toBe('/events/second')
    CODE.switch_at = new Date(at).toISOString()
    CODE.alt_target_url = 'https://frequency.test/events/third'
    expect((await scan()).pathname).toBe('/events/second')
    clock.mockReturnValue(at)
    expect((await scan()).pathname).toBe('/events/third')
    clock.mockReturnValue(at + 1)
    expect((await scan()).pathname).toBe('/events/third')
    expect(fx.setRsvpStatus).not.toHaveBeenCalled()
    expect(fx.checkInEvent).not.toHaveBeenCalled()
  } finally {
    clock.mockRestore()
    Object.assign(CODE, original)
  }
})
