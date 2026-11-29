import { describe, expect, it } from 'vitest'
import { appendOffer, offerTimeLabel, offerTimeUrl, offerTimesText, pickOfferTimes } from './offer-times'

const LA = 'America/Los_Angeles'
const at = (iso: string) => ({ startsAt: iso })
// Dec 2026 in Los Angeles is UTC-8: 18:00Z is 10:00 AM.
const slots = [
  at('2026-12-03T18:00:00.000Z'),
  at('2026-12-03T19:00:00.000Z'),
  at('2026-12-03T22:00:00.000Z'),
  at('2026-12-04T18:00:00.000Z'),
  at('2026-12-07T23:00:00.000Z'),
  at('2026-12-08T18:00:00.000Z'),
]

describe('offer open times in a conversation (BOOK-022)', () => {
  it('offers the first open time on each of the next three open days', () => {
    expect(pickOfferTimes(slots, LA).map((s) => s.startsAt)).toEqual([
      '2026-12-03T18:00:00.000Z',
      '2026-12-04T18:00:00.000Z',
      '2026-12-07T23:00:00.000Z',
    ])
  })

  it('fills from the same day, spaced out, when fewer than three days are open', () => {
    expect(pickOfferTimes(slots.slice(0, 3), LA).map((s) => s.startsAt)).toEqual(['2026-12-03T18:00:00.000Z', '2026-12-03T22:00:00.000Z'])
    expect(pickOfferTimes([at('2026-12-03T18:00:00.000Z')], LA)).toHaveLength(1)
    expect(pickOfferTimes([], LA)).toEqual([])
    expect(pickOfferTimes([at('nope')], LA)).toEqual([])
  })

  it('counts days in the booking zone, not in UTC', () => {
    // 9 PM Thursday and 9 AM Friday in Los Angeles are the same UTC day; they are two days to the person.
    const two = [at('2026-12-04T05:00:00.000Z'), at('2026-12-04T17:00:00.000Z')]
    expect(pickOfferTimes(two, LA)).toHaveLength(2)
  })

  it('says each time in the booking zone and links straight to it', () => {
    expect(offerTimeLabel('2026-12-03T18:00:00.000Z', LA)).toBe('Thu, Dec 3, 10:00 AM PST')
    expect(offerTimeUrl('https://x.test/spaces/a/book', '2026-12-03T18:00:00.000Z', 'svc-1')).toBe(
      'https://x.test/spaces/a/book?service=svc-1&at=2026-12-03T18%3A00%3A00.000Z',
    )
    expect(offerTimeUrl('https://x.test/spaces/a/book', '2026-12-03T18:00:00.000Z', null)).toBe('https://x.test/spaces/a/book?at=2026-12-03T18%3A00%3A00.000Z')
  })

  it('writes the whole block from the slots, with no dash characters', () => {
    const text = offerTimesText({ slots, timeZone: LA, bookUrl: 'https://x.test/spaces/a/book', serviceId: 'svc-1', serviceName: 'Intro call' })
    expect(text?.split('\n')).toEqual([
      'Here are three open times for Intro call:',
      'Thu, Dec 3, 10:00 AM PST: https://x.test/spaces/a/book?service=svc-1&at=2026-12-03T18%3A00%3A00.000Z',
      'Fri, Dec 4, 10:00 AM PST: https://x.test/spaces/a/book?service=svc-1&at=2026-12-04T18%3A00%3A00.000Z',
      'Mon, Dec 7, 3:00 PM PST: https://x.test/spaces/a/book?service=svc-1&at=2026-12-07T23%3A00%3A00.000Z',
      'Tap a time to book it. Every open time is here: https://x.test/spaces/a/book?service=svc-1',
    ])
    expect(text).not.toMatch(/[–—]/)
  })

  it('words one or two times plainly, and offers nothing when nothing is open', () => {
    const one = offerTimesText({ slots: slots.slice(0, 1), timeZone: LA, bookUrl: 'https://x.test/b', serviceId: null, serviceName: null })
    expect(one?.split('\n')[0]).toBe('Here is the next open time:')
    expect(one).toContain('Every open time is here: https://x.test/b')
    expect(offerTimesText({ slots: slots.slice(0, 3), timeZone: LA, bookUrl: 'https://x.test/b', serviceId: null, serviceName: null })?.split('\n')[0]).toBe('Here are two open times:')
    expect(offerTimesText({ slots: [], timeZone: LA, bookUrl: 'https://x.test/b', serviceId: null, serviceName: null })).toBeNull()
  })

  it('adds the block under what the owner wrote and never changes their words', () => {
    expect(appendOffer('Hi Sam, yes we can.  \n', 'TIMES')).toBe('Hi Sam, yes we can.\n\nTIMES')
    expect(appendOffer('', 'TIMES')).toBe('TIMES')
  })
})
