import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// A PRINTED CODE KEEPS WORKING (QR Studio acceptance). What is on paper is /q/<slug> and nothing else, so
// the paper has to survive a new destination, a schedule and a plan downgrade. The scan side: what is
// counted, and what an anonymous scan hands on to an RSVP. Database counts are proven on Postgres in
// test/local-db/qr_codes_quota.py. The camera here is simulated: jsQR reads the rendered pixels.

type Row = Record<string, unknown>
const BROWSER = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1'
const fx = vi.hoisted(() => ({
  code: null as Record<string, unknown> | null,
  tables: [] as string[],
  rpc: vi.fn(),
  rsvp: vi.fn(async () => ({ data: undefined })),
  profileId: null as string | null,
}))

vi.mock('next/server', async (orig) => ({ ...(await orig<typeof import('next/server')>()), after: (fn: () => unknown) => { void fn() } }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      fx.tables.push(table)
      const b: Row = {}
      b.select = () => b
      b.eq = () => b
      b.maybeSingle = async () => ({ data: table === 'events' ? { slug: 'moon-circle' } : fx.code, error: null })
      return b
    },
    rpc: async (...a: unknown[]) => { fx.rpc(...a); return { data: null, error: null } },
  }),
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => fx.profileId }))
vi.mock('@/lib/analytics/track', () => ({ track: async () => true }))
vi.mock('@/lib/analytics/server-google-policy', () => ({ requestGoogleAllowed: async () => false }))
vi.mock('@/lib/analytics/ga-client-id', () => ({ readGaIdentity: async () => null }))
vi.mock('@/lib/engagement/events', () => ({ recordEngagementEvent: async () => ({ recorded: true }) }))
vi.mock('@/app/(main)/events/actions', () => ({ setRsvpStatus: fx.rsvp, checkInEvent: async () => ({ ok: true }) }))
vi.mock('@/lib/entry-points/ab', () => ({ listActiveVariants: async () => [], pickVariant: () => null }))
vi.mock('@/lib/platform-flags', () => ({ referralsEnabled: async () => true }))
vi.mock('@/lib/connections/qr-capture', () => ({ captureQrContact: async () => null }))
vi.mock('@/lib/crm/lead-capture', () => ({
  LEAD_GRAB_COOKIE: 'fq_lead_grab', LEAD_GRAB_MAX_AGE: 60, encodeLeadGrab: () => '', linkMemberToSpaceLead: async () => undefined,
}))

import sharp from 'sharp'
import jsQR from 'jsqr'
import { NextResponse } from 'next/server'
import { GET } from './[slug]/route'
import { decodeFirstTouch, FIRST_TOUCH_COOKIE } from '@/lib/attribution/first-touch'
import { appShortLinkUrl, shortLinkUrl, withMedium } from '@/lib/qr/links'
import { renderStyledQrPng } from '@/lib/qr/raster'
import { renderStyledQrSvg } from '@/lib/qr/render-styled'
import { DEFAULT_STYLE } from '@/lib/qr/style'

const NOW = new Date('2026-12-21T12:00:00.000Z')
const at = (ms: number) => new Date(NOW.getTime() + ms).toISOString()

async function open(path = '/q/door-west', init: RequestInit & { cookie?: string } = {}) {
  const headers: Record<string, string> = { 'user-agent': BROWSER, 'x-forwarded-for': '203.0.113.9' }
  if (init.cookie) headers.cookie = init.cookie
  const res = (await GET(new Request('https://frequency.test' + path, { method: init.method, headers }), {
    params: Promise.resolve({ slug: 'door-west' }),
  })) as NextResponse
  await Promise.resolve()
  return { path: new URL(res.headers.get('location')!).pathname, url: new URL(res.headers.get('location')!), cookies: res.cookies }
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  fx.code = {
    id: 'code-1', active: true, valid_from: null, valid_until: null, destination_type: 'url', target_url: '/first',
    alt_target_url: null, switch_at: null, node_id: null, circle_id: null, event_id: null, purpose: null,
    owner_profile_id: null, created_by: 'maker', source_tag: null, space_id: 'studio', splash: null, created_at: at(-1e9),
  }
  fx.tables = []
  fx.profileId = null
  fx.rpc.mockClear()
  fx.rsvp.mockClear()
})
afterEach(() => vi.useRealTimers())

describe('what is printed', () => {
  it('decodes to the short link in both downloads, and the link carries no destination', async () => {
    const decode = async (bytes: Buffer) => {
      const { data, info } = await sharp(bytes).flatten({ background: '#ffffff' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
      return jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data
    }
    const link = shortLinkUrl('door-west')
    expect(await decode(Buffer.from(renderStyledQrSvg(link, DEFAULT_STYLE, 600)))).toBe(link)
    expect(await decode(await renderStyledQrPng(link, DEFAULT_STYLE, 1024, { transparent: true }))).toBe(link)
    expect(link).not.toContain('first')
    expect(withMedium(appShortLinkUrl('door-west'), 'nfc')).toMatch(/\/q\/door-west\?m=nfc$/)
  })
  it('follows a new destination without a reprint', async () => {
    expect((await open()).path).toBe('/first')
    fx.code!.target_url = '/second'
    expect((await open()).path).toBe('/second')
  })
  it('never asks which plan the Space is on, so a downgrade cannot switch it off', async () => {
    await open()
    expect(fx.tables).toEqual(['qr_codes'])
  })
})

describe('scheduled redirects, to the millisecond', () => {
  it.each([[1, '/first'], [0, '/later'], [-1, '/later']])('a switch %i ms from now opens %s', async (ms, path) => {
    Object.assign(fx.code!, { switch_at: at(ms), alt_target_url: '/later' })
    expect((await open()).path).toBe(path)
  })
  it('keeps the first destination when the schedule is half set or unreadable', async () => {
    Object.assign(fx.code!, { switch_at: at(-1), alt_target_url: null })
    expect((await open()).path).toBe('/first')
    Object.assign(fx.code!, { switch_at: 'not a date', alt_target_url: '/later' })
    expect((await open()).path).toBe('/first')
  })
  it.each([
    ['valid_until', 1, '/first'], ['valid_until', 0, '/first'], ['valid_until', -1, '/code-unavailable'],
    ['valid_from', -1, '/first'], ['valid_from', 0, '/first'], ['valid_from', 1, '/code-unavailable'],
  ])('%s %i ms from now opens %s', async (key, ms, path) => {
    fx.code![key] = at(ms)
    expect((await open()).path).toBe(path)
  })
})

describe('what a scan counts', () => {
  it('records a scan and a tap apart, once per open, and nothing for a probe or a dead code', async () => {
    await open()
    await open('/q/door-west?m=nfc')
    expect(fx.rpc.mock.calls.map(([fn, args]) => [fn, args.p_medium])).toEqual([['record_qr_scan', 'qr'], ['record_qr_scan', 'nfc']])
    await open('/q/door-west', { method: 'HEAD' })
    fx.code!.active = false
    expect((await open()).cookies.getAll()).toEqual([])
    expect(fx.rpc).toHaveBeenCalledTimes(2)
  })
})

describe('what an anonymous scan hands on to an RSVP', () => {
  beforeEach(() => Object.assign(fx.code!, { destination_type: 'event', event_id: 'event-1', target_url: null }))

  // A record goes on the phone only after a clear yes, in every region (lib/qr/scan-attribution.ts).
  const yes = 'fq_consent=granted'

  it('stores nothing on the phone before the visitor says yes', async () => {
    expect((await open()).cookies.get(FIRST_TOUCH_COOKIE)).toBeUndefined()
  })
  it('carries the time, the code and the campaign, and nothing about the person', async () => {
    fx.code!.source_tag = 'winter-poster'
    const { url, cookies } = await open('/q/door-west', { cookie: yes })
    expect(url.pathname + url.search).toBe('/events/moon-circle?door=guest')
    expect(decodeFirstTouch(cookies.get(FIRST_TOUCH_COOKIE)!.value)).toEqual({
      ts: NOW.toISOString(), landing: '/q/door-west', code: 'door-west', utm: { source: 'qr_scan', campaign: 'winter-poster' },
    })
    expect(cookies.get('fq_ref')).toBeUndefined()
    expect(fx.rpc.mock.calls[0]![1].p_profile).toBeUndefined()
  })
  it('keeps the first time and source on a repeated open, and books nothing either time', async () => {
    const first = (await open('/q/door-west', { cookie: yes })).cookies.get(FIRST_TOUCH_COOKIE)!.value
    vi.setSystemTime(NOW.getTime() + 60_000)
    const again = await open('/q/door-west', { cookie: `${yes}; ${FIRST_TOUCH_COOKIE}=${first}` })
    expect(again.cookies.get(FIRST_TOUCH_COOKIE)).toBeUndefined()
    expect(fx.rsvp).not.toHaveBeenCalled()
  })
  it('reads a missing or damaged record as unknown, never as a source', () => {
    for (const value of [undefined, null, '', '%', 'direct']) expect(decodeFirstTouch(value)).toBeNull()
  })
})

it('carries a signed guest booking receipt only for an opted-in Space scan or tap', async () => {
  const { BOOKING_TOUCH, verifiedBookingTouch } = await import('@/lib/qr/booking-touch')
  vi.stubEnv('EVENT_INVITE_SECRET', 'local-source-test')
  try {
    const yes = 'fq_consent=granted'
    for (const cookie of ['', 'fq_consent=denied', yes + '; fq_ga_optout=1', yes + '; ' + yes]) {
      expect((await open('/q/door-west', { cookie })).cookies.get(BOOKING_TOUCH)).toBeUndefined()
    }
    for (const medium of ['nfc', 'qr']) {
      const receipt = (await open('/q/door-west?m=' + medium, { cookie: yes })).cookies.get(BOOKING_TOUCH)
      expect(receipt).toMatchObject({ httpOnly: true, sameSite: 'lax', maxAge: 86400 })
      expect(verifiedBookingTouch(receipt!.value, 'studio')).toEqual({
        spaceId: 'studio', codeId: 'code-1', at: NOW.getTime(), medium,
      })
    }
    fx.profileId = 'member'
    expect((await open('/q/door-west', { cookie: yes })).cookies.get(BOOKING_TOUCH)).toBeUndefined()
  } finally {
    vi.unstubAllEnvs()
  }
})
