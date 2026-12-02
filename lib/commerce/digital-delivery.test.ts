import { describe, expect, it } from 'vitest'
import { deliveriesFor, orderIsAllDigital } from './digital-delivery'
import type { GiftCardRecord } from './gift-cards'

const NOW = '2026-12-02T00:00:00.000Z'
const item = (id: string, kind: 'physical' | 'digital' | 'service', delivery?: Record<string, unknown>) => ({
  id,
  title: `Item ${id}`,
  qty: 1,
  unit_cents: 2000,
  commerce_products: { product_kind: kind, metadata: delivery ? { delivery } : {} },
})
const card = (itemId: string, unit: number, code: string): GiftCardRecord => ({
  code, itemId, unit, initialCents: 2000, balanceCents: 2000, currency: 'usd', issuedAt: NOW, redemptions: [],
})

describe('digital hand-over (SCAN-1463)', () => {
  it('hands over codes, downloads and links, and nothing for shipped or booked items', () => {
    const items = [
      item('g', 'digital', { mode: 'gift_card', note: 'Use at any session.' }),
      item('d', 'digital', { mode: 'download', url: 'https://x.com/f.pdf' }),
      item('l', 'digital', { mode: 'link', url: 'https://x.com/course', label: 'Open the course' }),
      item('p', 'physical'),
      item('s', 'service'),
    ]
    expect(deliveriesFor(items, [card('g', 1, 'GIFT-B'), card('g', 0, 'GIFT-A'), card('other', 0, 'GIFT-X')])).toEqual([
      {
        title: 'Item g',
        note: 'Use at any session.',
        mode: 'gift_card',
        codes: [
          { code: 'GIFT-A', cents: 2000, currency: 'usd' },
          { code: 'GIFT-B', cents: 2000, currency: 'usd' },
        ],
      },
      { title: 'Item d', mode: 'download', url: 'https://x.com/f.pdf' },
      { title: 'Item l', mode: 'link', url: 'https://x.com/course', label: 'Open the course' },
    ])
  })

  it('reads an old digital row with no stored delivery as a download with no link yet', () => {
    expect(deliveriesFor([item('d', 'digital')], [])).toEqual([{ title: 'Item d', mode: 'download' }])
  })

  it('marks delivered only when nothing on the order ships', () => {
    expect(orderIsAllDigital([item('g', 'digital', { mode: 'gift_card' })])).toBe(true)
    expect(orderIsAllDigital([item('g', 'digital', { mode: 'gift_card' }), item('p', 'physical')])).toBe(false)
    expect(orderIsAllDigital([item('s', 'service')])).toBe(false)
    expect(orderIsAllDigital([])).toBe(false)
  })
})
