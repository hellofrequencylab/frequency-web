import { beforeEach, describe, expect, it, vi } from 'vitest'

// Contact, questions, reports and takedown on Classifieds and Housing, over one small in-memory
// database that enforces primary keys, so a replay is refused by the rows and not by the test.

type Row = Record<string, unknown>
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  fail: new Set<string>(),
  viewer: 'buyer' as string | null,
  operator: false,
  open: { market: true, housing: true, makers: true, shop: true } as Record<string, boolean>,
  blocked: false,
  notices: [] as { to: string; url: string; type: string }[],
  dms: 0,
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const rows = () => (h.tables[table] ??= [])
      const filters: ((r: Row) => boolean)[] = []
      const answer = () => (h.fail.has(table) ? { data: null, error: { message: `${table} down` } } : { data: rows().filter((r) => filters.every((f) => f(r))), error: null })
      const api: Record<string, unknown> = {
        select: () => api, order: () => api, limit: () => api, update: () => api,
        eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return api },
        neq: (c: string, v: unknown) => { filters.push((r) => r[c] !== v); return api },
        in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return api },
        maybeSingle: async () => { const a = answer(); return { ...a, data: a.data?.[0] ?? null } },
        insert: async (row: Row) => {
          if (h.fail.has(table)) return { error: { message: `${table} down`, code: '08006' } }
          if (row.id && rows().some((r) => r.id === row.id)) return { error: { message: 'duplicate', code: '23505' } }
          rows().push({ id: `r${rows().length}`, status: 'open', ...row })
          return { error: null }
        },
        then: (ok: (v: unknown) => unknown) => Promise.resolve(answer()).then(ok),
      }
      return api
    },
  }),
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => h.viewer, isPlatformStaff: async () => false }))
vi.mock('@/lib/blocking', () => ({ isBlockedBetween: async () => h.blocked }))
vi.mock('@/lib/messages/direct-conversation', () => ({ findOrCreateDirectConversation: async () => 'thread' }))
vi.mock('@/lib/messages/dm-notify', () => ({ notifyDirectMessage: async () => { h.dms++ } }))
vi.mock('@/lib/notifications/ladder-route', () => ({
  routeLadder: async (_e: string, to: { profileId: string }, ctx: { url: string; referenceType: string }) => {
    h.notices.push({ to: to.profileId, url: ctx.url, type: ctx.referenceType })
  },
}))
vi.mock('./visibility', () => ({ marketplaceVisibility: async () => h.open, isMarketplaceOperator: async () => h.operator }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const { submitListingContact } = await import('./listing-offers')
const { postListingComment } = await import('./listing-qna-actions')
const { reportTargetAction } = await import('@/app/(main)/marketplace/report-actions')
const { listMarketplaceReports, reportedListings } = await import('@/lib/commerce/reports')

const contact = (over: Row = {}) =>
  submitListingContact({ targetKind: 'market_listing', targetId: 'bike', message: 'Still there?', offerCents: 5000, revalidate: '', attemptId: 'a1', ...over })

beforeEach(() => {
  h.tables = {
    market_listings: [{ id: 'bike', author_id: 'seller', title: 'Bike', status: 'active', taken_down_at: null }],
    listings: [{ id: 'room', owner_profile_id: 'host', title: 'Room', status: 'active', vertical: 'housing', taken_down_at: null }],
  }
  h.fail.clear(); h.notices = []; h.dms = 0
  h.viewer = 'buyer'; h.operator = false; h.blocked = false
  h.open = { market: true, housing: true, makers: true, shop: true }
})

describe('contacting a lister', () => {
  it('sends one message and one offer', async () => {
    expect(await contact()).toEqual({ ok: true, conversationId: 'thread' })
    expect(h.tables.messages).toHaveLength(1)
    expect(h.tables.listing_offers).toMatchObject([{ amount_cents: 5000, target_id: 'bike' }])
  })
  it('two taps at once leave one message, one offer and one notice', async () => {
    const both = await Promise.all([contact(), contact()])
    expect(both.every((r) => 'ok' in r)).toBe(true)
    expect([h.tables.messages.length, h.tables.listing_offers.length, h.dms]).toEqual([1, 1, 1])
  })
  it('a retry after the offer failed adds the offer without sending the message again', async () => {
    h.fail.add('listing_offers')
    expect(await contact()).toHaveProperty('error')
    h.fail.clear()
    expect(await contact()).toHaveProperty('ok')
    expect([h.tables.messages.length, h.tables.listing_offers.length]).toEqual([1, 1])
  })
  it('a new draft is a new message', async () => {
    await contact(); await contact({ attemptId: 'a2', message: 'Can I see it today?' })
    expect(h.tables.messages).toHaveLength(2)
  })
  it.each(['claimed', 'closed'])('refuses a %s listing', async (status) => {
    h.tables.market_listings[0].status = status
    expect(await contact()).toEqual({ error: 'This listing is no longer available.' })
    expect(h.tables.messages).toBeUndefined()
  })
  it('refuses while Classifieds is held back, except for an operator', async () => {
    h.open.market = false
    expect(await contact()).toHaveProperty('error')
    h.operator = true
    expect(await contact()).toHaveProperty('ok')
  })
  it('refuses across a block', async () => {
    h.blocked = true
    expect(await contact()).toEqual({ error: 'You cannot message this seller.' })
  })
})

describe('questions on a listing', () => {
  const ask = (kind: 'market_listing' | 'listing' = 'listing', id = 'room') => postListingComment(kind, id, '', 'Is parking included?', null)
  it('saves the question and tells the lister, with a link to the home', async () => {
    expect(await ask()).not.toHaveProperty('error')
    expect(h.notices).toEqual([{ to: 'host', url: '/housing/room', type: 'housing_listing' }])
  })
  it('tells the seller of a Market product, or the owner of the Space that sells it', async () => {
    h.tables.commerce_products = [
      { id: 'mug', title: 'Mug', owner_profile_id: 'maker', owner_space_id: null },
      { id: 'tea', title: 'Tea', owner_profile_id: null, owner_space_id: 's1' },
    ]
    h.tables.spaces = [{ id: 's1', owner_profile_id: 'owner' }]
    const q = (id: string) => postListingComment('product', id, '', 'Does it ship?', null)
    await q('mug'); await q('tea')
    expect(h.notices).toEqual([
      { to: 'maker', url: '/market/mug', type: 'product_listing' },
      { to: 'owner', url: '/market/tea', type: 'product_listing' },
    ])
    h.notices = []; h.blocked = true
    await q('mug')
    expect(h.notices).toEqual([])
  })
  it("tells everyone who asked when the lister answers", async () => {
    await ask(); h.viewer = 'other'; await ask(); h.notices = []
    h.viewer = 'host'; await ask()
    expect(h.notices.map((n) => n.to)).toEqual(['buyer', 'other'])
  })
  it('refuses a closed, missing, held back or blocked listing and saves nothing', async () => {
    h.tables.listings[0].status = 'closed'
    expect(await ask()).toHaveProperty('error')
    h.tables.listings[0].status = 'active'
    expect(await ask('listing', 'nope')).toHaveProperty('error')
    h.open.housing = false
    expect(await ask()).toHaveProperty('error')
    h.open.housing = true; h.blocked = true
    expect(await ask()).toHaveProperty('error')
    expect(h.tables.listing_comments).toBeUndefined()
  })
})

describe('reports', () => {
  it('files a classified and a home, once each per member while one is waiting', async () => {
    for (const id of ['bike', 'bike', 'room']) expect(await reportTargetAction('listing', id, 'Spam or scam')).toEqual({ ok: true })
    expect(h.tables.marketplace_reports.map((r) => r.target_id)).toEqual(['bike', 'room'])
    h.viewer = 'other'
    await reportTargetAction('listing', 'bike', 'Misleading')
    expect(h.tables.marketplace_reports).toHaveLength(3)
  })
  it('takes a new report once the first is settled', async () => {
    await reportTargetAction('listing', 'bike', 'Other')
    h.tables.marketplace_reports[0].status = 'dismissed'
    await reportTargetAction('listing', 'bike', 'Other')
    expect(h.tables.marketplace_reports).toHaveLength(2)
  })
  it('refuses a missing listing and one in a held back area', async () => {
    expect(await reportTargetAction('listing', 'nope', 'Other')).toHaveProperty('error')
    h.open.market = false
    expect(await reportTargetAction('listing', 'bike', 'Other')).toHaveProperty('error')
    expect(h.tables.marketplace_reports).toBeUndefined()
  })
  it('names the listing for staff from whichever table holds it', async () => {
    const found = await reportedListings(['bike', 'room', 'gone'])
    expect([found.get('bike')?.path, found.get('room')?.path, found.has('gone')]).toEqual(['/classifieds/bike', '/housing/room', false])
  })
  it('a failed read is an error, never an empty queue', async () => {
    h.fail.add('marketplace_reports')
    await expect(listMarketplaceReports({ status: 'queue' })).rejects.toThrow()
  })
})
