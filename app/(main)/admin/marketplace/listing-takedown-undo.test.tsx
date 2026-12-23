import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactNode } from 'react'

// Undoing a listing takedown from the reports page. What the database does with two people at once, or a
// listing its owner closed meanwhile, is proven in test/local-db/listing_takedown_undo.py.
type Row = Record<string, unknown>
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>, down: false, allowed: true,
  answer: { data: 'active' as string | null, error: null as null | { message: string } },
  rpc: [] as unknown[], audit: [] as Row[], fresh: [] as string[],
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: async (name: string, args: Row) => { h.rpc.push([name, args]); return h.answer },
    from: (table: string) => {
      let rows = h.tables[table] ?? []
      const api: Record<string, unknown> = {
        select: () => api, order: () => api, limit: () => api, in: () => api, eq: () => api,
        not: (c: string) => { rows = rows.filter((r) => r[c] != null); return api },
        then: (ok: (v: unknown) => unknown) => Promise.resolve(h.down && table === 'listings' ? { data: null, error: { message: 'down' } } : { data: rows, error: null }).then(ok),
      }
      return api
    },
  }),
}))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'staff' }) }))
vi.mock('@/lib/admin/guard', () => ({
  authorizeAction: async () => { if (!h.allowed) throw new Error('not staff') },
  requireAdmin: async () => { if (!h.allowed) throw new Error('not staff') },
}))
vi.mock('@/lib/admin/audit', () => ({ logAdminAction: async (row: Row) => { h.audit.push(row) } }))
vi.mock('next/cache', () => ({ revalidatePath: (p: string) => { h.fresh.push(p) } }))
vi.mock('next/navigation', () => ({ redirect: (p: string) => { throw new Error(`go ${p}`) } }))
vi.mock('@/lib/commerce/products', () => ({}))
vi.mock('@/lib/commerce/checkout', () => ({}))
vi.mock('@/lib/commerce/transfer-retry', () => ({}))
vi.mock('@/lib/commerce/fulfilment', () => ({}))
vi.mock('@/lib/commerce/disputes', () => ({}))
vi.mock('@/lib/commerce/reviews', () => ({}))
vi.mock('@/lib/platform-flags', () => ({}))
vi.mock('@/lib/marketplace/visibility', () => ({}))
vi.mock('@/components/frequency/admin/admin-family-tabs', () => ({ AdminFamilyTabs: () => null }))
vi.mock('@/components/templates', () => ({
  AdminTemplate: ({ children }: { children: ReactNode }) => <main>{children}</main>,
  AdminSection: ({ title, children }: { title: string; children: ReactNode }) => <section aria-label={title}>{children}</section>,
}))

const { putBackListingAction } = await import('./actions')
const { default: Page } = await import('./reports/page')
const show = async (undo?: string) => renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ undo }) }))

beforeEach(() => {
  Object.assign(h, { down: false, allowed: true, answer: { data: 'active', error: null }, rpc: [], audit: [], fresh: [] })
  h.tables = {
    market_listings: [
      { id: 'bike', title: 'Bike', taken_down_at: '2026-12-01T10:00:00.123456+00:00', taken_down_from: 'active' },
      { id: 'lamp', title: 'Lamp', taken_down_at: null, taken_down_from: null },
    ],
    listings: [{ id: 'room', title: 'Room', taken_down_at: '2026-12-02T10:00:00+00:00', taken_down_from: 'closed' }],
  }
})

describe('putting a listing back', () => {
  it('undoes the takedown on screen, records who did it, and refreshes the pages that show it', async () => {
    await expect(putBackListingAction('bike', 'T1')).rejects.toThrow('go /admin/marketplace/reports?undo=active')
    expect(h.rpc).toEqual([['marketplace_put_back_listing', { p_listing: 'bike', p_taken_down_at: 'T1' }]])
    expect(h.audit).toEqual([{ actorId: 'staff', action: 'marketplace.listing_put_back', targetType: 'listing', targetId: 'bike', detail: { status: 'active' } }])
    expect(h.fresh).toEqual(expect.arrayContaining(['/classifieds/bike', '/housing/bike', '/admin/marketplace/reports']))
  })
  it.each([['changed', 'changed'], [null, 'gone']])('records nothing when the database answers %s', async (data, undo) => {
    h.answer.data = data
    await expect(putBackListingAction('bike', 'T1')).rejects.toThrow(`undo=${undo}`)
    expect(h.audit).toEqual([])
  })
  it('refuses anyone but staff before touching the listing', async () => {
    h.allowed = false
    await expect(putBackListingAction('bike', 'T1')).rejects.toThrow('not staff')
    expect(h.rpc).toEqual([])
  })
  it('never reports a failed write as done', async () => {
    h.answer.error = { message: 'offline' }
    await expect(putBackListingAction('bike', 'T1')).rejects.toThrow('Could not put the listing back')
    expect(h.audit).toEqual([])
  })
})

describe('the reports page', () => {
  it('lists what is down, latest first, and says how each goes back', async () => {
    const html = await show()
    expect(html.indexOf('Room')).toBeLessThan(html.indexOf('Bike'))
    expect(html).toContain('aria-label="Put back Bike"')
    expect(html).toContain('Goes back live')
    expect(html).toContain('Stays closed until its lister reopens it')
    expect(html).not.toContain('Lamp')
  })
  it('says what happened after an undo, and ignores an answer it does not know', async () => {
    expect(await show('active')).toContain('The listing is live again.')
    expect(await show('closed')).toContain('The listing stays closed.')
    expect(await show('changed')).toContain('Someone else on the team')
    expect(await show('toString')).not.toContain('role="status"')
  })
  it('fails on an unreadable list instead of saying nothing is down', async () => {
    h.down = true
    await expect(show()).rejects.toThrow('taken down listings read failed')
  })
})
