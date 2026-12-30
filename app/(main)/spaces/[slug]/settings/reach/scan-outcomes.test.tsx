import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ScanOutcomes } from './scan-outcomes'

const state = vi.hoisted(() => ({
  caller: 'owner',
  status: 'active',
  qr: true,
  booking: true,
  visits: true,
  tables: [] as string[],
  filters: [] as unknown[][],
  count: 1,
  failure: '',
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: state.caller }) }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id:string) => ({ id, status:state.status, ownerProfileId: 'owner' }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({ role: 'owner', canEditProfile: true }) }))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: (_space: unknown, key: string) => key === 'qr' ? state.qr : key === 'availability' ? state.booking : true }))
vi.mock('@/lib/loyalty/store', () => ({ loyaltyEnabled: () => state.visits, loyaltyOwnerGate: async () => ({}) }))
const queryClient = vi.hoisted(() => (session: boolean) => ({
    from: (table: string) => {
      if ((table === 'space_bookings') !== session) throw Error('Wrong table access')
      state.tables.push(table)
      const chain = {
        select: () => chain,
        eq: (key: string, value: string) => { state.filters.push([table, key, value]); return chain },
        gte: (key: string, value: string) => { state.filters.push([table, key, value]); return chain },
        lt: (key: string, value: string) => { state.filters.push([table, key, value]); return chain },
        limit: async () => {
          if (state.failure === table) throw Error('unavailable')
          const row = { qr_codes: { title: 'Front desk', slug: 'desk-code' }, id: 'fixture-row', profile_id: 'private-profile', member_profile_id: 'private-profile', status: 'confirmed', kind: 'visit', medium: 'qr', visit_day: '2026-12-09', scanned_at: '2026-12-01', created_at: '2026-12-09' }
          return { count: table === 'qr_scans' ? state.count : 1, data: [row], error: null }
        },
      }
      return chain
    },
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => queryClient(false) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => queryClient(true) }))
const render = async () => renderToStaticMarkup(await ScanOutcomes({ spaceId: 'mine', from: '2026-11-24', until: '2026-12-24' }))

describe('Space scan outcomes', () => {
  beforeEach(() => {
    Object.assign(state, { status: 'active', caller: 'owner', qr: true, booking: true, visits: true, count: 1, failure: '', tables: [], filters: [] })
  })
  it('does not query a suspended Space even for its owner', async () => {
    state.status = 'suspended'
    expect(await render()).toBe('')
    expect(state.tables).toEqual([])
  })
  it('requires the owner and the QR tool before reading', async () => {
    state.caller = 'another'
    expect(await render()).toBe('')
    state.caller = 'owner'
    state.qr = false
    expect(await render()).toBe('')
    expect(state.tables).toEqual([])
  })
  it('scopes every source to one Space and a shared half-open period, and sends only aggregates', async () => {
    const html = await render()
    expect(html).toContain('Confirmed bookings')
    expect(html).toContain('QR scans by code')
    expect(html).toContain('Front desk')
    expect(html).toContain('/desk-code')
    expect(html).not.toContain('private-profile')
    expect(state.tables).toEqual(['qr_scans', 'space_bookings', 'loyalty_stamps'])
    for (const t of state.tables) {
      expect(state.filters).toContainEqual([t, t === 'qr_scans' ? 'qr_codes.space_id' : 'space_id', 'mine'])
      for (const at of ['2026-11-24', '2026-12-24']) expect(state.filters).toContainEqual([t, t === 'qr_scans' ? 'scanned_at' : 'created_at', at])
    }
    expect(state.filters).toContainEqual(['space_bookings', 'status', 'confirmed'])
    expect(state.filters).toContainEqual(['loyalty_stamps', 'kind', 'visit'])
  })
  it('skips unavailable tools and suppresses a truncated total', async () => {
    state.booking = false
    state.visits = false
    expect(await render()).toContain('--')
    expect(state.tables).toEqual(['qr_scans'])
    state.count = 1001
    expect(await render()).toContain('report is unavailable')
  })
  it('keeps scan counts when bookings fail', async () => {
    state.failure = 'space_bookings'
    const html = await render()
    expect(html).toContain('Signed-in people')
    expect(html).toContain('--')
  })
})

it('exports only the visible totals, keeping missing data distinct from zero', async () => {
  Object.assign(state, { status: 'active', caller: 'owner', qr: true, booking: false, visits: true, count: 1, failure: '' })
  const html = await render()
  const encoded = html.match(/data:text\/csv;charset=utf-8,([^"]+)/)?.[1]
  const rows = decodeURIComponent(encoded ?? '').split('\r\n')
  expect(rows).toEqual([
    'Activity,QR,NFC',
    'Scans or taps,1,0',
    'Signed-in people,1,0',
    'Anonymous interactions,0,0',
    'Confirmed bookings,,',
    'Verified visit days,1,0',
    'People who returned,0,0',
  ])
  state.failure = 'qr_scans'
  expect(await render()).not.toContain('data:text/csv')
})
