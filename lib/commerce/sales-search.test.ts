import { beforeEach, describe, expect, it, vi } from 'vitest'

// THE ARCHIVE SEARCH, app side. The database function itself runs on real PostgreSQL in
// test/local-db/space_sales_search.py. Here: only the matched rows are read, through the archive's own
// per-Space readers, and a failure is never shown as "no matches".
vi.mock('server-only', () => ({}))
const m = vi.hoisted(() => ({
  answer: { data: [] as unknown, error: null as { code: string } | null },
  rpc: [] as unknown[][],
  orders: vi.fn(), sales: vi.fn(),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ rpc: async (...args: unknown[]) => { m.rpc.push(args); return m.answer } }),
}))
vi.mock('./orders', () => ({ readSpaceOrderPage: m.orders }))
vi.mock('./space-sales', async (real) => ({ ...(await real<typeof import('./space-sales')>()), readTicketDonationPage: m.sales }))
import { searchSpaceSales } from './sales-search'

const rows = (ids: string[]) => ({ rows: ids.map((id) => ({ id })), more: false })
const search = (over = {}) => searchSpaceSales('s1', { view: 'all', history: true, q: 'José  O’Neil', ...over })

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  Object.assign(m, { answer: { data: [], error: null }, rpc: [] })
  m.orders.mockReset().mockImplementation(async (_s: string, _p: number, ids: string[]) => rows(ids))
  m.sales.mockReset().mockImplementation(async (_s: string, _p: number, _k: string, ids: string[]) => rows(ids))
})

describe('searchSpaceSales', () => {
  it('asks for one page of this Space, in the words the app matches with', async () => {
    await search({ page: 3, source: 'tickets' })
    expect(m.rpc).toEqual([['search_space_sales', { _space_id: 's1', _words: ['jose', "o'neil"], _source: 'tickets', _limit: 51, _offset: 100 }]])
    expect(m.orders).not.toHaveBeenCalled()
    expect(m.sales).not.toHaveBeenCalled()
  })

  it('loads only the matches, each through its own scoped reader', async () => {
    m.answer.data = [{ kind: 'order', id: 'o' }, { kind: 'ticket', id: 't' }, { kind: 'donation', id: 'd' }]
    expect(await search()).toEqual({ shop: { rows: [{ id: 'o' }], more: false }, other: { rows: [{ id: 't' }, { id: 'd' }], more: false } })
    expect(m.orders).toHaveBeenCalledWith('s1', 1, ['o'])
    expect(m.sales.mock.calls).toEqual([['s1', 1, 'tickets', ['t']], ['s1', 1, 'donations', ['d']]])
  })

  it('offers a next page from the one extra match, and does not show it early', async () => {
    m.answer.data = Array.from({ length: 51 }, (_, i) => ({ kind: 'order', id: String(i) }))
    const page = await search()
    expect(page).toMatchObject({ shop: { more: true } })
    expect(m.orders.mock.calls[0][2]).toHaveLength(50)
  })

  it('keeps the older search only when the function is not there yet', async () => {
    m.answer.error = { code: 'PGRST202' }
    expect(await search()).toBe('not-installed')
    m.answer.error = { code: '57014' }
    expect(await search()).toBeNull()
  })

  it('says it failed when a matched sale does not load', async () => {
    m.answer.data = [{ kind: 'order', id: 'o' }, { kind: 'ticket', id: 't' }]
    m.sales.mockResolvedValue(null)
    expect(await search()).toBeNull()
    m.sales.mockResolvedValue(rows([]))
    expect(await search()).toBeNull()
  })
})
