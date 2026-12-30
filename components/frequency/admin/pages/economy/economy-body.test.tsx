import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactNode } from 'react'
import type { Space } from '@/lib/spaces/types'
const m = vi.hoisted(() => ({ report: vi.fn(), legacy: vi.fn(), payouts: vi.fn(async (_id: string | null): Promise<unknown> => null) }))
vi.mock('@/lib/billing/connect', () => ({ getPayoutSummary: (id: string | null) => m.payouts(id) }))
vi.mock('@/lib/commerce/orders', () => ({ spaceEarningsSummary: m.legacy }))
vi.mock('../space-reads', () => ({ loadSpaceRevenueSeries: m.report }))
vi.mock('../earn-rates', () => ({ loadEarnRates: async () => [] }))
vi.mock('@/app/(main)/spaces/[slug]/settings/payments/payments-body', () => ({ PATHS: [], loadMoneyPaths: async () => [], RateBand: () => null, PaymentWaysBand: () => null }))
vi.mock('@/components/billing/payout-setup-prompt', () => ({ SpacePayoutSetupPrompt: () => null }))
vi.mock('@/components/spaces/staff-preview-banner', () => ({ StaffPreviewBanner: () => null }))
vi.mock('@/components/frequency/icon', () => ({ FqIcon: () => null }))
vi.mock('./statement-button', () => ({ StatementButton: () => null }))
vi.mock('../shared', () => ({
  AdminPageBody: ({ children }: { children: ReactNode }) => <div>{children}</div>, AdminHead: () => null,
  EMPTY: 'Unavailable', Kpi: ({ label, value, note }: { label: string; value: ReactNode; note?: string }) => <div>{label}: {value} {note}</div>,
  WeekBars: () => null, n: String, trendOf: () => undefined, usd: (value: number) => `$${(value / 100).toFixed(2)}`,
}))
import { FqEconomyBody } from './economy-body'
const props = { space: { id: 'A', slug: 'walks', name: 'Walks' } as Space, viewerProfileId: 'owner', staffViewing: false }

describe('one complete revenue reading for the Economy screen', () => {
  it('uses the same complete source as the chart, not a separate truncated headline', async () => {
    m.report.mockResolvedValue({ weeks: [104500], last30: 104500, prior30: 0, summary30: { netCents: 104500, orderCount: 1100 } })
    m.legacy.mockResolvedValue({ netCents: 95000, orderCount: 1000 })
    const html = renderToStaticMarkup(await FqEconomyBody(props))
    expect(html).toContain('$1045.00')
    expect(html).not.toContain('$950.00')
    expect(m.legacy).not.toHaveBeenCalled()
  })
  it('shows unavailable rather than zero money when the complete report fails', async () => {
    m.report.mockResolvedValue(null)
    const html = renderToStaticMarkup(await FqEconomyBody(props))
    expect(html).toContain('Revenue is unavailable or incomplete')
    expect(html).not.toContain('$0.00')
    expect(html).not.toContain('No sales yet')
  })
})

describe('payouts on the Economy screen (LIVE-2565)', () => {
  const summary = {
    next: { id: 'po_2', amountCents: 4400, currency: 'usd', arrivesOn: '2026-12-01T00:00:00.000Z', state: 'on_the_way' },
    recent: [
      { id: 'po_2', amountCents: 4400, currency: 'usd', arrivesOn: '2026-12-01T00:00:00.000Z', state: 'on_the_way' },
      { id: 'po_1', amountCents: 12000, currency: 'usd', arrivesOn: '2026-11-20T00:00:00.000Z', state: 'paid' },
    ],
    availableCents: 0,
    pendingCents: 2500,
    currency: 'usd',
  }
  const owned = { ...props, space: { id: 'A', slug: 'walks', name: 'Walks', ownerProfileId: 'owner' } as Space }

  it('shows the owner the next payout, on the day Stripe names, and the recent ones', async () => {
    m.report.mockResolvedValue(null)
    m.payouts.mockResolvedValue(summary)
    const html = renderToStaticMarkup(await FqEconomyBody(owned))
    expect(m.payouts).toHaveBeenCalledWith('owner')
    expect(html).toContain('Next payout: $44 Expected Dec 1')
    expect(html).toContain('Nov 20')
    expect(html).toContain('$120')
    expect(html).toContain('On its way')
    expect(html).toContain('$25 still clearing')
  })

  it('does not read the owner’s payout account for another manager', async () => {
    m.report.mockResolvedValue(null)
    m.payouts.mockClear()
    const html = renderToStaticMarkup(await FqEconomyBody({ ...owned, viewerProfileId: 'manager' }))
    expect(m.payouts).not.toHaveBeenCalled()
    expect(html).toContain('Next payout: Unavailable')
    expect(html).not.toContain('Payouts go to')
  })

  it('keeps the empty value when Stripe cannot be read', async () => {
    m.report.mockResolvedValue(null)
    m.payouts.mockResolvedValue(null)
    const html = renderToStaticMarkup(await FqEconomyBody(owned))
    expect(html).toContain('Next payout: Unavailable')
  })
})
