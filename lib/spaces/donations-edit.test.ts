// Editing a published fund: the row (and every past gift's link to it) must survive the edit, and a
// failed save must leave the fund donors see exactly as it was.
import { beforeEach, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const h = vi.hoisted(() => ({ asks: [] as Record<string, unknown>[], gifts: [] as Record<string, unknown>[], broken: '' }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'owner', getCallerProfile: async () => ({ id: 'owner', webRole: 'none' }) }))
vi.mock('./store', () => ({ getSpaceById: async (id: string) => ({ id, slug: 'river-aid', ownerProfileId: 'owner' }) }))
vi.mock('./entitlements', async (orig) => ({
  ...(await orig<typeof import('./entitlements')>()),
  getSpaceCapabilities: async () => ({ role: 'admin', canEditProfile: true }),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      let op = 'select'
      let values: Row = {}
      const filters: [string, unknown][] = []
      const run = () => {
        if (h.broken === op) return { data: null, error: { message: 'offline' } }
        const hit = h.asks.filter((r) => filters.every(([k, v]) => r[k] === v))
        if (op === 'insert') h.asks.push({ id: `ask-${h.asks.length + 1}`, ...values })
        if (op === 'update') hit.forEach((r) => Object.assign(r, values))
        if (op === 'delete') {
          h.asks = h.asks.filter((r) => !hit.includes(r))
          // The real foreign key: ON DELETE SET NULL.
          for (const g of h.gifts) if (hit.some((r) => r.id === g.ask_id)) g.ask_id = null
        }
        return { data: hit, error: null }
      }
      const q = {
        select: () => q,
        eq: (k: string, v: unknown) => { filters.push([k, v]); return q },
        insert: (rows: Row[]) => { op = 'insert'; values = rows[0]; return q },
        update: (v: Row) => { op = 'update'; values = v; return q },
        delete: () => { op = 'delete'; return q },
        maybeSingle: async () => { const r = run(); return { data: r.data?.[0] ?? null, error: r.error } },
        then: (done: (r: unknown) => unknown) => Promise.resolve(run()).then(done),
      }
      return q
    },
  }),
}))
import { setDonationAsk } from './donations'

const next = { fundLabel: 'New roof', description: null, suggestedAmountsCents: [5000], isActive: true }
beforeEach(() => {
  h.broken = ''
  h.asks = [{ id: 'roof', space_id: 's1', fund_label: 'Roof', is_active: true }, { id: 'other', space_id: 's2', fund_label: 'Other' }]
  h.gifts = [{ id: 'gift', ask_id: 'roof' }]
})

it('edits the fund in place, keeping past gifts attached and other Spaces alone', async () => {
  expect(await setDonationAsk('s1', next)).not.toHaveProperty('error')
  expect(h.asks).toEqual([
    expect.objectContaining({ id: 'roof', fund_label: 'New roof', suggested_amounts_cents: [5000] }),
    { id: 'other', space_id: 's2', fund_label: 'Other' },
  ])
  expect(h.gifts[0].ask_id).toBe('roof')
})

it.each(['select', 'update'])('leaves the published fund untouched when the %s fails', async (op) => {
  h.broken = op
  expect(await setDonationAsk('s1', next)).toEqual({ error: expect.stringMatching(/Try again/) })
  expect(h.asks[0]).toMatchObject({ id: 'roof', fund_label: 'Roof' })
  expect(h.gifts[0].ask_id).toBe('roof')
})

it('publishes a first fund, and clearing it keeps the gift itself', async () => {
  await setDonationAsk('s3', next)
  expect(h.asks.filter((r) => r.space_id === 's3')).toHaveLength(1)
  await setDonationAsk('s1', null)
  expect(h.asks.some((r) => r.space_id === 's1')).toBe(false)
  expect(h.gifts).toHaveLength(1)
})
