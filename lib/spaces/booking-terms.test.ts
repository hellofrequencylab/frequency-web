import { describe, expect, it } from 'vitest'
import {
  BOOKING_POLICY_MAX,
  bookingPolicyPatch,
  cleanBookingPolicy,
  cleanServicePriceMode,
  parseServiceMinutes,
  parseServicePrice,
  readBookingPolicy,
  readServicePriceModes,
  serviceLengthWords,
  servicePriceInput,
  servicePriceLabel,
  servicePriceModeOf,
  servicePriceModesPatch,
} from './booking-terms'

// LIVE-3887: what a booker is told before they book. A salon's live setup needed lengths off the short list,
// a price on each service, and a booking policy.

describe('service length', () => {
  it('takes every 5 minute step in the range the server accepts', () => {
    for (const m of [5, 40, 75, 80, 105, 135, 150, 480]) expect(parseServiceMinutes(String(m)), String(m)).toBe(m)
    expect(parseServiceMinutes(75)).toBe(75)
    expect(parseServiceMinutes(' 40 ')).toBe(40)
  })

  it('refuses a length out of range, off the step, or not a whole number', () => {
    for (const raw of ['0', '4', '485', '42', '12.5', '', 'an hour', '-30', '1e2', null, undefined]) {
      expect(parseServiceMinutes(raw), String(raw)).toBeNull()
    }
  })

  it('says a length in words', () => {
    expect(serviceLengthWords(40)).toBe('40 minutes')
    expect(serviceLengthWords(60)).toBe('1 hour')
    expect(serviceLengthWords(135)).toBe('2 hours 15 minutes')
  })
})

describe('service price', () => {
  it('reads dollars as cents, and a blank or zero as no price', () => {
    expect(parseServicePrice('65')).toBe(6500)
    expect(parseServicePrice('$65.50')).toBe(6550)
    expect(parseServicePrice('1,200')).toBe(120000)
    expect(parseServicePrice('')).toBeNull()
    expect(parseServicePrice('  ')).toBeNull()
    expect(parseServicePrice('0')).toBeNull()
  })

  it('refuses a price it cannot read', () => {
    for (const raw of ['sixty', '-5', '65.555', '12 dollars', '99999999', 65]) expect(parseServicePrice(raw), String(raw)).toBeUndefined()
  })

  it('round-trips a stored price into the field', () => {
    expect(servicePriceInput(6500)).toBe('65')
    expect(servicePriceInput(6550)).toBe('65.50')
    expect(servicePriceInput(null)).toBe('')
    expect(parseServicePrice(servicePriceInput(6550))).toBe(6550)
  })

  it('labels a set price, a starting price and no price', () => {
    expect(servicePriceLabel({ priceCents: 6500 })).toBe('$65')
    expect(servicePriceLabel({ priceCents: 6500, priceMode: 'shown' })).toBe('$65')
    expect(servicePriceLabel({ priceCents: 6500, priceMode: 'from' })).toBe('From $65')
    expect(servicePriceLabel({ priceCents: null, priceMode: 'from' })).toBeNull()
    expect(servicePriceLabel({ priceCents: 0 })).toBeNull()
  })

  it('keeps the price kinds on the Space preferences, and reads an unlisted service as paid', () => {
    const patch = servicePriceModesPatch({ a: 'from', b: 'shown', c: 'paid' })
    expect(patch).toEqual({ bookingPriceModes: { a: 'from', b: 'shown' } })
    const modes = readServicePriceModes({ ...patch, other: 1 })
    expect(servicePriceModeOf(modes, 'a')).toBe('from')
    expect(servicePriceModeOf(modes, 'b')).toBe('shown')
    expect(servicePriceModeOf(modes, 'c')).toBe('paid')
    expect(readServicePriceModes({ bookingPriceModes: { a: 'free', b: 7 } })).toEqual({})
    expect(readServicePriceModes(null)).toEqual({})
    expect(cleanServicePriceMode('from')).toBe('from')
    expect(cleanServicePriceMode('anything')).toBe('paid')
  })
})

describe('booking policy', () => {
  it('keeps the owner lines, tidied and capped', () => {
    expect(cleanBookingPolicy('  Cancel 24 hours ahead.  \r\n\r\n\r\n\r\nNo-shows   pay in full. ')).toBe('Cancel 24 hours ahead.\n\nNo-shows pay in full.')
    expect(cleanBookingPolicy('x'.repeat(BOOKING_POLICY_MAX + 50))).toHaveLength(BOOKING_POLICY_MAX)
    expect(cleanBookingPolicy(12)).toBe('')
  })

  it('saves under its own key and reads back', () => {
    const patch = bookingPolicyPatch(' Cancel 24 hours ahead. ')
    expect(patch).toEqual({ bookingPolicy: 'Cancel 24 hours ahead.' })
    expect(readBookingPolicy(patch)).toBe('Cancel 24 hours ahead.')
    expect(readBookingPolicy({})).toBe('')
    expect(readBookingPolicy(null)).toBe('')
  })
})
