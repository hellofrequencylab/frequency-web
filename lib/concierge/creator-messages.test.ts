import { describe, expect, it } from 'vitest'
import {
  CONCIERGE_DISCLOSURE,
  CONCIERGE_SIGNATURE,
  bookedMessage,
  followUpMessage,
  handoffMessage,
  introMessage,
  newTimesMessage,
  slotLabel,
} from './creator-messages'

const TZ = 'America/Los_Angeles'
const URL = 'https://frequencylocal.com/spaces/danieltyack/book?service=x'
const who = { firstName: 'Ada', eventTitle: 'Sunset Sound Bath' }
const slots = [{ startsAt: '2026-12-03T18:00:00Z' }, { startsAt: '2026-12-04T21:30:00Z' }]

function all() {
  return [
    introMessage(who, slots, TZ, URL),
    followUpMessage('day2', who, slots, TZ, URL),
    followUpMessage('day5', who, slots, TZ, URL),
    followUpMessage('deadline', who, slots, TZ, URL),
    newTimesMessage(who, slots, TZ, URL),
    bookedMessage(who, slots[0].startsAt, TZ),
    handoffMessage(who),
  ]
}

describe('creator concierge messages', () => {
  it('labels a time in Pacific', () => {
    expect(slotLabel('2026-12-03T18:00:00Z', TZ)).toBe('Thu, Dec 3 at 10:00 AM')
  })

  it('numbers the offered times and links the booking page', () => {
    const m = introMessage(who, slots, TZ, URL)
    expect(m.subject).toBe('Sunset Sound Bath is yours on Frequency')
    expect(m.body).toContain('1. Thu, Dec 3 at 10:00 AM')
    expect(m.body).toContain('2. Fri, Dec 4 at 1:30 PM')
    expect(m.body).toContain('Pacific time')
    expect(m.body).toContain(URL)
  })

  it('falls back to the booking link when there are no open times', () => {
    expect(introMessage(who, [], TZ, URL).body).toContain(`Pick any time that suits you here: ${URL}`)
  })

  it('greets without a name', () => {
    expect(handoffMessage({ firstName: null, eventTitle: 'X' }).body.startsWith('Hi there,')).toBe(true)
  })

  it('signs every message and carries the disclosure', () => {
    for (const m of all()) {
      expect(m.body).toContain(CONCIERGE_SIGNATURE)
      expect(m.body).toContain(CONCIERGE_DISCLOSURE)
    }
  })

  it('keeps follow-ups on the same thread subject', () => {
    for (const m of all().slice(1)) expect(m.subject).toBe('Re: Sunset Sound Bath is yours on Frequency')
  })

  it('writes no em dashes', () => {
    for (const m of all()) expect(`${m.subject}\n${m.body}`).not.toContain('—')
  })
})
