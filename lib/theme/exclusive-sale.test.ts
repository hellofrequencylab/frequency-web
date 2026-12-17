import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4202: the "Own This Theme!" buyout. Who is offered a theme, and how a paid session becomes exactly one sale.
const m = vi.hoisted(() => ({
  open: true,
  live: [] as { space_id: string; status: string }[],
  wearers: [] as { id: string; slug: string }[],
  claim: { data: [] as { id: string; theme_id: string }[] | null, error: null as { code?: string; message: string } | null },
  updates: [] as { table: string; patch: Record<string, unknown> }[],
  refunds: [] as unknown[],
  revalidated: [] as string[],
  applied: [] as [string, string][],
}))

function chain(table: string) {
  let patch: Record<string, unknown> | null = null
  let selecting = false
  const q: Record<string, unknown> = {}
  const self = () => q
  for (const k of ['eq', 'lt', 'neq', 'filter', 'limit', 'in', 'is']) q[k] = self
  q.update = (p: Record<string, unknown>) => ((patch = p), m.updates.push({ table, patch: p }), q)
  q.select = () => ((selecting = true), q)
  q.maybeSingle = async () => ({ data: table === 'spaces' ? { id: 'demo-space' } : { id: 'row-1' }, error: null })
  q.then = (resolve: (v: unknown) => unknown) => {
    if (table === 'theme_exclusives' && patch?.status === 'sold' && selecting) return Promise.resolve(m.claim).then(resolve)
    if (table === 'theme_exclusives' && !patch) return Promise.resolve({ data: m.live, error: null }).then(resolve)
    if (table === 'spaces' && !patch) return Promise.resolve({ data: m.wearers, error: null }).then(resolve)
    return Promise.resolve({ data: null, error: null }).then(resolve)
  }
  return q
}

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: (p: string) => m.revalidated.push(p) }))
vi.mock('@/lib/env/string', () => ({ envFlag: () => m.open }))
vi.mock('@/lib/pricing/settings', () => ({ billingLive: async () => true }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => chain(t) }) }))
vi.mock('@/lib/billing/stripe', () => ({
  appUrl: () => 'https://frequency.example',
  stripe: { refunds: { create: async (...a: unknown[]) => (m.refunds.push(a), {}) }, checkout: { sessions: {} } },
}))
vi.mock('@/lib/theme/apply-mega-theme', () => ({ applyMegaTheme: async (id: string, theme: string) => (m.applied.push([id, theme]), { ok: true }) }))

import { recordThemeExclusiveFromSession, themeOffer } from './exclusive-sale'

const paid = (over: Record<string, unknown> = {}) => ({ id: 'cs_1', payment_status: 'paid', payment_intent: 'pi_1', metadata: { kind: 'theme_exclusive' }, ...over }) as never

describe('Own This Theme! offer', () => {
  beforeEach(() => {
    m.open = true
    m.live = []
    m.wearers = []
  })

  it('is closed while the switch is off', async () => {
    m.open = false
    expect(await themeOffer('s1', 'cyberwitch')).toEqual({ sellable: false, reason: 'closed' })
  })

  it('offers only the themes the owner chose', async () => {
    for (const id of ['boutique', 'craftsman', 'cyberwitch', 'free-human', 'temple-kit', 'travel']) expect(await themeOffer('s1', id), id).toEqual({ sellable: true })
    for (const id of ['bold', 'network-kit', 'new-world', 'frequency', 'mindless', 'midnight', 'wildheart', 'temple', 'network']) expect((await themeOffer('s1', id)).sellable, id).toBe(false)
  })

  it('refuses a theme another Space wears, except the house wearers that do not count', async () => {
    m.wearers = [{ id: 's2', slug: 'someone' }]
    expect(await themeOffer('s1', 'cyberwitch')).toEqual({ sellable: false, reason: 'worn' })
    m.wearers = [{ id: 'demo', slug: 'longtabletrips' }]
    expect(await themeOffer('s1', 'travel')).toEqual({ sellable: true })
    m.wearers = [{ id: 'rt', slug: 'royaltemple' }]
    expect(await themeOffer('s1', 'temple-kit')).toEqual({ sellable: true })
    m.wearers = [{ id: 'fh', slug: 'freehumanmovement' }]
    expect(await themeOffer('s1', 'free-human')).toEqual({ sellable: true })
    m.wearers = [{ id: 'rt', slug: 'royaltemple' }]
    expect(await themeOffer('s1', 'travel')).toEqual({ sellable: false, reason: 'worn' })
  })

  it('refuses a theme someone holds or owns', async () => {
    m.live = [{ space_id: 's2', status: 'held' }]
    expect(await themeOffer('s1', 'cyberwitch')).toEqual({ sellable: false, reason: 'claimed' })
  })
})

describe('settling a paid buyout', () => {
  beforeEach(() => {
    m.claim = { data: [], error: null }
    m.refunds = []
    m.revalidated = []
    m.applied = []
  })

  it('ignores a session that is not a theme buyout, or not paid', async () => {
    expect(await recordThemeExclusiveFromSession(paid({ metadata: { kind: 'domain_purchase' } }))).toBeNull()
    expect(await recordThemeExclusiveFromSession(paid({ payment_status: 'unpaid' }))).toBeNull()
  })

  it('turns the hold into the sale once, and takes the theme off every public list', async () => {
    m.claim = { data: [{ id: 'row-1', theme_id: 'bold' }], error: null }
    expect(await recordThemeExclusiveFromSession(paid())).toBe('sold')
    expect(m.revalidated).toEqual(['/themes', '/themes/bold', '/sitemap.xml'])
    expect(m.applied).toEqual([])
    m.claim = { data: [], error: null }
    expect(await recordThemeExclusiveFromSession(paid())).toBeNull()
  })

  it('moves the Travel demo to New World on a Travel sale', async () => {
    m.claim = { data: [{ id: 'row-1', theme_id: 'travel' }], error: null }
    expect(await recordThemeExclusiveFromSession(paid())).toBe('sold')
    expect(m.applied).toEqual([['demo-space', 'new-world']])
  })

  it('refunds a payment that landed after another Space bought the theme', async () => {
    m.claim = { data: null, error: { code: '23505', message: 'duplicate key' } }
    expect(await recordThemeExclusiveFromSession(paid())).toBe('refunded')
    expect(m.refunds).toHaveLength(1)
  })

  it('throws (so Stripe redelivers) when the claim itself fails', async () => {
    m.claim = { data: null, error: { message: 'down' } }
    await expect(recordThemeExclusiveFromSession(paid())).rejects.toThrow(/claim failed/)
  })
})
