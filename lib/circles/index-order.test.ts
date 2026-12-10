import { describe, expect, it } from 'vitest'
import { circleKindLabel, circleStandingLine, honestCircleOrder, hostFirstName, type OrderFacts } from './index-order'

const now = new Date('2026-12-09T16:00:00Z')
const c = (name: string, o: Partial<OrderFacts> = {}): OrderFacts => ({ name, kind: 'frequency', createdAt: '2026-06-01T00:00:00Z', ...o })
const order = (rows: OrderFacts[]) => [...rows].sort(honestCircleOrder(now)).map((r) => r.name)

describe('honestCircleOrder (SCAN-1582)', () => {
  it('keeps the ruled order: Community, House, local Spaces', () => {
    expect(order([c('space', { kind: 'business' }), c('house'), c('neighbor', { kind: 'community' })])).toEqual(['neighbor', 'house', 'space'])
  })
  it('puts a meetup on the calendar first, soonest first', () => {
    expect(
      order([c('none'), c('later', { nextAt: '2026-12-20T06:15:00Z' }), c('soon', { nextAt: '2026-12-10T06:15:00Z' })]),
    ).toEqual(['soon', 'later', 'none'])
  })
  it('then a meetup held lately, and ignores one from months ago', () => {
    expect(
      order([c('stale', { lastAt: '2026-06-14T00:00:00Z', createdAt: '2026-01-01T00:00:00Z' }), c('lately', { lastAt: '2026-11-30T00:00:00Z', createdAt: '2026-01-01T00:00:00Z' }), c('newer')]),
    ).toEqual(['lately', 'newer', 'stale'])
  })
  it('then nearest, then newest', () => {
    expect(order([c('far', { miles: 12 }), c('unknown'), c('near', { miles: 2 })])).toEqual(['near', 'far', 'unknown'])
    expect(order([c('old', { createdAt: '2026-01-01T00:00:00Z' }), c('new', { createdAt: '2026-12-01T00:00:00Z' })])).toEqual(['new', 'old'])
  })
})

describe('card lines (SCAN-1582)', () => {
  it('names the Host instead of a tiny count', () => {
    expect(circleStandingLine({ member_count: 1, hostName: 'Toni' })).toBe('Hosted by Toni · Just getting started')
    expect(circleStandingLine({ member_count: 3 })).toBe('Just getting started')
    expect(circleStandingLine({ member_count: 8, hostName: 'Toni' })).toBe('8 members · Hosted by Toni')
  })
  it('takes the first name only', () => {
    expect(hostFirstName('Daniel Tyack')).toBe('Daniel')
    expect(hostFirstName('  ')).toBeNull()
  })
  it('says who runs it', () => {
    expect(circleKindLabel({ kind: 'community' })).toBe('Started by a neighbor')
    expect(circleKindLabel({ kind: 'business', spaceName: 'Royal Temple' })).toBe('From Royal Temple')
    expect(circleKindLabel({})).toBeNull()
  })
})
