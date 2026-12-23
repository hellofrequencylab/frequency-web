import { beforeEach, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ScanOutcomes } from './scan-outcomes'

// More scans than the report can list: 25,001 rows. Only exact, database-side counts are left.
const db = vi.hoisted(() => ({ failCounts: false, totals: { qr: 20_000, nfc: 5_001 }, anonymous: { qr: 7_000, nfc: 1 }, reads: [] as string[], filters: [] as unknown[][] }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'owner' }) }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => ({ id, status: 'active', ownerProfileId: 'owner' }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({ role: 'owner', canEditProfile: true }) }))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: () => true }))
vi.mock('@/lib/loyalty/store', () => ({ loyaltyEnabled: () => true, loyaltyOwnerGate: async () => true }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => { throw new Error('not needed') } }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      db.reads.push(table)
      let channel: 'qr' | 'nfc' = 'qr'
      let guests = false
      const q = {
        select: () => q,
        eq: (key: string, value: string) => { db.filters.push([key, value]); if (key === 'medium') channel = value as 'qr' | 'nfc'; return q },
        gte: (key: string, value: string) => { db.filters.push([key, '>=', value]); return q },
        lt: (key: string, value: string) => { db.filters.push([key, '<', value]); return q },
        is: () => { guests = true; return q },
        limit: async () => ({ data: [], count: 25_001, error: null }),
        then: (done: (r: unknown) => void) => done(db.failCounts ? { count: null, error: {} } : { count: (guests ? db.anonymous : db.totals)[channel], error: null }),
      }
      return q
    },
  }),
}))
const render = async () => renderToStaticMarkup(await ScanOutcomes({ spaceId: 'mine', from: '2026-11-24T00:00:00Z', until: '2026-12-24T00:00:00Z' }))
beforeEach(() => Object.assign(db, { failCounts: false, totals: { qr: 20_000, nfc: 5_001 }, reads: [], filters: [] }))

it('shows exact totals past the row cap and leaves everything that needs matching blank', async () => {
  const html = await render()
  expect(html).toContain('Totals only.')
  const csv = decodeURIComponent(html.match(/data:text\/csv;charset=utf-8,([^"]+)/)?.[1] ?? '').split('\r\n')
  expect(csv).toEqual([
    'Activity,QR,NFC', 'Scans or taps,20000,5001', 'Signed-in people,,', 'Anonymous interactions,7000,1',
    'Confirmed bookings,,', 'Verified visit days,,', 'People who returned,,',
  ])
  expect(new Set(db.reads)).toEqual(new Set(['qr_scans']))
  expect(db.filters.filter(([k]) => k === 'qr_codes.space_id').every(([, v]) => v === 'mine')).toBe(true)
  expect(db.filters).toContainEqual(['scanned_at', '<', '2026-12-24T00:00:00Z'])
})
it('says the report is unavailable, never zero, when the counts fail too', async () => {
  db.failCounts = true
  const html = await render()
  expect(html).toContain('report is unavailable')
  expect(html).not.toContain('No scans or taps')
  expect(html).not.toContain('data:text/csv')
})
it('names the dates it covers on the page and in the download, leaving out the exclusive last midnight', async () => {
  const html = await render()
  expect(html).toContain('Nov 24, 2026 to Dec 23, 2026, UTC days')
  expect(html).toContain('download="scan-outcomes-2026-11-24-to-2026-12-23.csv"')
})
