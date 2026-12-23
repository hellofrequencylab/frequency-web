import { expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ScanOutcomes } from './scan-outcomes'

const source = vi.hoisted(() => ({ overflow: '' }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'owner' }) }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id:string) => ({ id, status:'active', ownerProfileId: 'owner' }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({ role: 'owner', canEditProfile: true }) }))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: () => true }))
vi.mock('@/lib/loyalty/store', () => ({ loyaltyEnabled: () => true, loyaltyOwnerGate: async () => true }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from }) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from }) }))

const fromDate = '2026-11-24'
const untilDate = '2026-12-24'

// Each five-row group has two members. Both change channel before returning on a
// second day. One scan and one booking are anonymous. The extra stamp repeats a day.
function row(table: string, n: number) {
  const id = String(n + 1).padStart(6, '0')
  const slot = n % 5
  const profile = 'private-' + (Math.floor(n / 5) * 2 + slot % 2)
  const day = slot < 2 ? fromDate : '2026-12-23'
  if (table === 'qr_scans') {
    return { id, scanned_at: day, profile_id: slot === 4 ? null : profile, medium: [0, 3, 4].includes(slot) ? 'qr' : 'nfc' }
  }
  const created_at = day + 'T23:59:59Z'
  if (table === 'space_bookings') {
    return { id, created_at, member_profile_id: slot === 4 ? null : profile, status: 'confirmed' }
  }
  return { id, created_at, profile_id: profile, kind: 'visit', visit_day: day }
}

function from(table: string) {
  let cursor = 0
  const builder = {
    select: () => builder, eq: () => builder, gte: () => builder, lt: () => builder, order: () => builder,
    gt: (_key: string, value: string) => { cursor = Number(value); return builder },
    limit: async (size: number) => {
      const count = 25_000 + Number(source.overflow === table) - cursor
      return { data: Array.from({ length: Math.min(size, count) }, (_, i) => row(table, cursor + i)), count, error: null }
    },
  }
  return builder
}

async function report(overflow = '') {
  source.overflow = overflow
  return renderToStaticMarkup(await ScanOutcomes({ spaceId: 'local', from: fromDate, until: untilDate }))
}

const expected = [
  'Activity,QR,NFC',
  'Scans or taps,15000,10000',
  'Signed-in people,10000,10000',
  'Anonymous interactions,5000,0',
  'Confirmed bookings,10000,10000',
  'Verified visit days,10000,10000',
  'People who returned,5000,5000',
]

it('counts 25,000 records per source without guessing a truncated source', async () => {
  const csv = (html: string) => decodeURIComponent(html.match(/data:text\/csv;charset=utf-8,([^"]+)/)?.[1] ?? '').split('\r\n')
  const html = await report()
  expect(csv(html)).toEqual(expected)
  expect(html).not.toContain('private-')
  const limited = await report('space_bookings')
  expect(csv(limited)).toEqual(expected.map(line => line.startsWith('Confirmed bookings') ? 'Confirmed bookings,,' : line))
  const missing = await report('qr_scans')
  expect(missing).toContain('report is unavailable')
  expect(missing).not.toContain('data:text/csv')
})
