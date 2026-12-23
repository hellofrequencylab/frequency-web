import { afterEach, describe, expect, it, vi } from 'vitest'
import { encodeFirstTouch, FIRST_TOUCH_COOKIE } from '@/lib/attribution/first-touch'
import { CONSENT_COOKIE } from '@/lib/consent/cookie-consent'
import { readBookingReferral } from './booking-referral'

const mock = vi.hoisted(() => ({ from: vi.fn(), get: vi.fn() }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: mock.get }) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: mock.from }) }))

const touch = { ts: '2027-03-09T17:00:00.000Z', landing: '/q/sample-poster', code: 'sample-poster',
  utm: { source: 'qr_scan', campaign: 'sample-spring' } }

function fixture(value: string | undefined, consent = 'granted') {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2027-03-15T01:45:00Z'))
  mock.get.mockImplementation((name: string) => ({
    value: name === CONSENT_COOKIE ? consent : name === FIRST_TOUCH_COOKIE ? value : undefined,
  }))
  const row = { space_id: 'sample-studio', slug: 'sample-poster', source_tag: 'sample-spring',
    active: true, valid_from: null, valid_until: null }
  const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: row, error: null }) }
  mock.from.mockReturnValue(query)
  return query
}
afterEach(() => { vi.useRealTimers(); vi.resetAllMocks() })

describe('anonymous follow-up source', () => {
  it('keeps only the approved QR fields and checks both the code and Space', async () => {
    const q = fixture(encodeFirstTouch({ ...touch, ref: 'not-needed.invalid', gclid: 'discard', utm: { ...touch.utm, term: 'private' } }))
    expect(await readBookingReferral('sample-studio')).toEqual(touch)
    expect(q.eq).toHaveBeenCalledWith('space_id', 'sample-studio')
    expect(q.eq).toHaveBeenCalledWith('slug', touch.code)
    expect(await readBookingReferral('sample-studio-west')).toBeNull()
    q.maybeSingle.mockRejectedValue(new Error('offline'))
    expect(await readBookingReferral('sample-studio')).toBeNull()
  })
  it.each([undefined, 'bad', 'null', encodeFirstTouch({ ...touch, landing: '/q/sample-poster?token=private' }),
    encodeFirstTouch({ ...touch, ts: '2025-01-01T00:00:00.000Z' }), encodeFirstTouch({ ...touch, ts: '2028-03-01T00:00:00.000Z' }),
  ])('keeps absent, malformed and expired sources unknown', async value => {
    fixture(value)
    expect(await readBookingReferral('sample-studio')).toBeNull()
    expect(mock.from).not.toHaveBeenCalled()
  })
  it.each(['denied', ''])('requires consent before reading the anonymous record', async consent => {
    fixture(encodeFirstTouch(touch), consent)
    expect(await readBookingReferral('sample-studio')).toBeNull()
    expect(mock.get).not.toHaveBeenCalledWith(FIRST_TOUCH_COOKIE)
  })
})
