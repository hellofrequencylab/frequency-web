import { describe, expect, it } from 'vitest'
import { applyOrdersQuery, ordersCounts, ordersHref, readOrdersQuery, type OrdersViewRow } from './orders-view'

const rows: OrdersViewRow[] = [
  { title: "It's a RING!", buyer: 'Dana Lee', status: 'paid', needsFulfilment: true, fulfillmentStatus: 'pending' },
  { title: 'Copper cuff', buyer: 'Sam', status: 'paid', needsFulfilment: true, fulfillmentStatus: 'shipped' },
  { title: 'Sound bath ticket', buyer: 'Guest', status: 'refunded', needsFulfilment: false, fulfillmentStatus: null },
  { title: 'Gift card', buyer: 'Dana Lee', status: 'paid', needsFulfilment: false, fulfillmentStatus: 'none' },
]
const id = (r: OrdersViewRow) => r

describe('orders view', () => {
  it('counts the shipping queue and refunds', () => {
    expect(ordersCounts(rows)).toEqual({ all: 4, ship: 1, refunded: 1 })
  })

  it('filters by view and by item or buyer words', () => {
    expect(applyOrdersQuery(rows, id, { view: 'ship', q: '' }).map((r) => r.title)).toEqual(["It's a RING!"])
    expect(applyOrdersQuery(rows, id, { view: 'all', q: 'dana gift' }).map((r) => r.title)).toEqual(['Gift card'])
  })

  it('finds names and titles across accents and apostrophe styles, preserving order references', () => {
    const mug = { ...rows[0], title: 'Café mug', buyer: 'Élodie O’Neill', reference: 'abc123' }
    const sales = [mug, ...rows]
    expect(applyOrdersQuery(sales, id, { view: 'ship', q: "elodie o'neill cafe #ABC" })).toEqual([mug])
    expect(applyOrdersQuery(sales, id, { view: 'ship', q: 'café #def' })).toEqual([])
  })

  it('reads and writes the URL, keeping the tab', () => {
    const q = readOrdersQuery({ view: 'ship', q: ' ring ' })
    expect(q).toEqual({ view: 'ship', q: 'ring' })
    expect(readOrdersQuery({ view: 'bogus' }).view).toBe('all')
    expect(ordersHref('/spaces/x/settings/shop', q, { view: 'all' })).toBe('/spaces/x/settings/shop?tab=orders&q=ring')
  })
})
