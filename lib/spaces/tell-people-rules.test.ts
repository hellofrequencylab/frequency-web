import { describe, expect, it } from 'vitest'
import { tellPeopleButtonWhen, tellPeopleDraft, tellPeopleProductDraft, tellPeopleSendAt } from '@/lib/spaces/tell-people-rules'

const LA = 'America/Los_Angeles'

describe('tellPeopleSendAt (EMAIL-144)', () => {
  it('picks the next 8 AM that leaves 12 hours before the event', () => {
    // Mon Dec 28 2026, 3 PM in LA; event Sun Jan 3, 10 AM LA
    const at = tellPeopleSendAt(new Date('2026-12-28T23:00:00Z'), new Date('2027-01-03T18:00:00Z'), LA)
    expect(at?.toISOString()).toBe('2026-12-29T16:00:00.000Z')
  })
  it('skips a morning less than 2 hours away', () => {
    // 7 AM LA, so today 8 AM is too close
    const at = tellPeopleSendAt(new Date('2026-12-29T15:00:00Z'), new Date('2027-01-03T18:00:00Z'), LA)
    expect(at?.toISOString()).toBe('2026-12-30T16:00:00.000Z')
  })
  it('goes in a few minutes when no morning fits', () => {
    const now = new Date('2026-12-29T23:00:00Z')
    const at = tellPeopleSendAt(now, new Date('2026-12-30T20:00:00Z'), LA)
    expect(at!.getTime() - now.getTime()).toBe(10 * 60_000)
  })
  it('is nothing for an event that started', () => {
    expect(tellPeopleSendAt(new Date('2027-01-04T00:00:00Z'), new Date('2027-01-03T18:00:00Z'), LA)).toBeNull()
  })
})

describe('tellPeopleButtonWhen', () => {
  it('names the day', () => {
    expect(tellPeopleButtonWhen(new Date('2026-12-31T16:00:00Z'), new Date('2026-12-28T23:00:00Z'), LA)).toBe('for Thursday')
  })
})

describe('tellPeopleDraft', () => {
  it('writes a short note with the link and no em dash', () => {
    const d = tellPeopleDraft({ title: 'Sunday circle', when: 'Sunday, Jan 3, 10:00 AM', place: 'Cedar Studio', url: 'https://x.test/e', seatsLeft: 6 })
    expect(d.subject).toBe('Join us: Sunday circle')
    expect(d.body).toContain('Sunday circle is on, Sunday, Jan 3, 10:00 AM at Cedar Studio. 6 seats left.')
    expect(d.body).toContain('https://x.test/e')
    expect(d.body).not.toContain('\u2014')
  })
})

// EMAIL-145: the same sheet after a product (screen S3c).
describe('EMAIL-145 product', () => {
  it('picks the next good morning with no event to beat', () => {
    // Mon Dec 28 3 PM in LA: Tuesday 8 AM.
    const at = tellPeopleSendAt(new Date('2026-12-28T23:00:00Z'), null, LA)
    expect(at?.toISOString()).toBe('2026-12-29T16:00:00.000Z')
  })
  it('writes the shelf note with the price and link', () => {
    const d = tellPeopleProductDraft({ title: 'Clay mug', price: '$28.00', url: 'https://x.test/m' })
    expect(d.subject).toBe('Something new on the shelf')
    expect(d.body).toBe('Clay mug is here, and it is $28.00.\n\nTake a look: https://x.test/m')
  })
  it('leaves the price out of a free item', () => {
    expect(tellPeopleProductDraft({ title: 'Guide', price: null, url: 'https://x.test/g' }).body.startsWith('Guide is here.')).toBe(true)
  })
})
