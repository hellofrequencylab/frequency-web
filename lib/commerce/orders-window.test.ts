import { describe, expect, it } from 'vitest'
import { orderWindow, ordersHref, readOrdersQuery } from './orders-view'

const physical = {
  at: '2026-12-01', title: 'Coffee filters', reference: 'adc12345-66ff',
  buyer: 'Mel', status: 'paid', needsFulfilment: true, ships: true, fulfillmentStatus: 'pending',
}
const ticket = { ...physical, at: '2026-12-17', title: 'Ticket', reference: 'fdec0011', needsFulfilment: false, ships: false }
const data = [[physical], Array(50).fill(ticket) as typeof ticket[]]
const facts = (row: typeof physical) => row

describe('Shop sales history', () => {
  it('keeps shipments visible even when newer tickets fill the first page', () => {
    expect(orderWindow(data, facts, { view: 'all', q: '' })).toMatchObject({ matchCount: 51, more: true })
    expect(orderWindow(data, facts, { view: 'ship', q: '' }).rows).toEqual([physical])
    expect(orderWindow(data, facts, { view: 'all', q: 'mel #ADC12345' }).rows).toEqual([physical])
    expect(orderWindow(data, facts, { view: 'all', q: '', history: true }).rows).toHaveLength(51)
  })
  it('does not ask sellers to ship downloads', () => {
    expect(orderWindow([[{ ...physical, ships: false }]], facts, { view: 'ship', q: '' }).rows).toHaveLength(0)
  })
  it('retains filters through history expansion without admitting arbitrary limits', () => {
    const query = readOrdersQuery({ history: '1', view: 'ship', q: ' #abc ' })
    expect(ordersHref('/shop', query)).toBe('/shop?tab=orders&view=ship&q=%23abc&history=1')
    expect(ordersHref('/shop', query, { history: undefined })).toBe('/shop?tab=orders&view=ship&q=%23abc')
    expect(readOrdersQuery({ history: '9999999' }).history).toBeUndefined()
  })
})
