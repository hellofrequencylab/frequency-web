import { describe, expect, it } from 'vitest'
import { compareDealFacts, dealAboutLine, dealSourceLabel, firstEmailIn, pickNext, stageRanks, type DealFacts } from './deal-facts-core'

const STAGES = [
  { id: 'lead', name: 'Lead', sort_order: 1, kind: 'open' },
  { id: 'contacted', name: 'Contacted', sort_order: 2, kind: 'open' },
  { id: 'booked', name: 'Call booked', sort_order: 3, kind: 'open' },
  { id: 'won', name: 'Won', sort_order: 5, kind: 'won' },
  { id: 'lost', name: 'Lost', sort_order: 6, kind: 'lost' },
  { id: 'hold', name: 'On hold', sort_order: 7, kind: 'open' },
]

describe('deal facts', () => {
  it('names the source, with the FlowWeb hunt', () => {
    expect(dealSourceLabel('flowweb', 'Coaches and guides who host')).toBe('FlowWeb: Coaches and guides who host')
    expect(dealSourceLabel('found_event')).toBe('Found event')
    expect(dealSourceLabel('business_card')).toBe('Business card')
    expect(dealSourceLabel('owner_added')).toBe('Added by you')
    expect(dealSourceLabel(null)).toBe('Unknown')
  })

  it('finds an email in the notes', () => {
    expect(firstEmailIn('Web: x\nEmail: Info@Deep.com (existing)')).toBe('info@deep.com')
    expect(firstEmailIn('no address here')).toBeNull()
  })

  it('reads what they do from the notes, skipping bookkeeping lines', () => {
    expect(dealAboutLine('Sound meditation teacher. Eventbrite organizer of a series.\nEmail: a@b.co')).toBe('Sound meditation teacher.')
    expect(dealAboutLine('Found by FlowWeb (hunt: X).\nOrganization: Y\nFound at: https://y\nEmail: a@b.co\nGoal: walkthrough', 'Frequency event creators')).toBe(
      'Found by the "Frequency event creators" hunt',
    )
    expect(dealAboutLine(null)).toBeNull()
  })

  it('ranks the furthest-along open stages first and On hold last', () => {
    const r = stageRanks(STAGES)
    const order = [...STAGES].sort((a, b) => r.get(a.id)! - r.get(b.id)!).map((s) => s.name)
    expect(order).toEqual(['Call booked', 'Contacted', 'Lead', 'Won', 'Lost', 'On hold'])
  })

  it('picks the soonest date ahead and ignores past ones', () => {
    const now = new Date('2026-12-08T16:00:00Z')
    expect(pickNext([{ at: '2026-12-01T00:00:00Z', label: 'Booking' }, { at: '2026-12-10T16:00:00Z', label: 'Next email' }, { at: '2026-12-20', label: 'Due' }], now)).toEqual({
      at: '2026-12-10T16:00:00Z',
      label: 'Next email',
    })
    expect(pickNext([{ at: null, label: 'Due' }], now)).toEqual({ at: null, label: null })
  })

  it('sorts by stage, then next date, then newest added', () => {
    const f = (id: string, stageRank: number, nextAt: string | null, addedAt = '2026-12-01T00:00:00Z'): DealFacts => ({
      dealId: id, source: 's', email: null, about: null, stage: 's', stageRank, addedAt, lastEmailedAt: null, nextSendAt: null, nextMeetingAt: null, nextAt, nextLabel: null,
    })
    const list = [f('a', 2, null), f('b', 2, '2026-12-09'), f('c', 0, null), f('d', 2, '2026-12-08'), f('e', 2, null, '2026-12-05T00:00:00Z')]
    expect(list.sort(compareDealFacts).map((x) => x.dealId)).toEqual(['c', 'd', 'b', 'e', 'a'])
  })
})
