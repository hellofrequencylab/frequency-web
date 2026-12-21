// BOOK-035: a booker's phone answer is checked at booking and reaches the owner as a tap-to-call link,
// beside the guest's email, in the bookings list and the owner's booking emails.
import { describe, expect, it } from 'vitest'
import { isCallableNumber, isPhoneAnswer, telHref } from '@/lib/spaces/booking-format'
import { parseQuestions } from '@/lib/spaces/booking'

describe('BOOK-035 phone answers', () => {
  it('accepts a full number in any common shape and refuses a short or empty one', () => {
    expect(isCallableNumber('(760) 555-0134')).toBe(true)
    expect(isCallableNumber('+44 20 7946 0958')).toBe(true)
    expect(isCallableNumber('555-01')).toBe(false)
    expect(isCallableNumber('call me')).toBe(false)
  })

  it('turns a typed number into a tel: link, keeping a leading +', () => {
    expect(telHref('(760) 555-0134')).toBe('tel:7605550134')
    expect(telHref('+44 20 7946 0958')).toBe('tel:+442079460958')
    expect(telHref('nope')).toBeNull()
  })

  it('knows a phone answer by its id or its label', () => {
    expect(isPhoneAnswer({ id: 'phone', label: 'Best number' })).toBe(true)
    expect(isPhoneAnswer({ id: 'q1', label: 'Phone number' })).toBe(true)
    expect(isPhoneAnswer({ id: 'q2', label: 'What would you like to focus on?' })).toBe(false)
  })

  it('keeps a phone question as phone when a service is read back', () => {
    expect(parseQuestions([{ id: 'phone', label: 'Phone number', type: 'phone', required: true }])).toEqual([
      { id: 'phone', label: 'Phone number', type: 'phone', required: true },
    ])
    expect(parseQuestions([{ id: 'x', label: 'Odd', type: 'weird' }])[0]!.type).toBe('short')
  })
})
