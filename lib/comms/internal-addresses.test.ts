import { describe, expect, it } from 'vitest'
import { isInternalAddress } from './internal-addresses'

describe('isInternalAddress', () => {
  it('catches our own inboxes, plus-addressed and dotted variants', () => {
    expect(isInternalAddress('danieltyack@gmail.com')).toBe(true)
    expect(isInternalAddress('DanielTyack+commstest@gmail.com')).toBe(true)
    expect(isInternalAddress('daniel.tyack@googlemail.com')).toBe(true)
    expect(isInternalAddress('hellofrequencylab@gmail.com')).toBe(true)
  })
  it('catches our own domains and their subdomains', () => {
    expect(isInternalAddress('daniel@danieltyack.com')).toBe(true)
    expect(isInternalAddress('hello@hi.frequencylocal.com')).toBe(true)
  })
  it('leaves real people alone', () => {
    expect(isInternalAddress('hi@happybluemarble.com')).toBe(false)
    expect(isInternalAddress('searae4u@gmail.com')).toBe(false)
    expect(isInternalAddress('someone@notfrequencylocal.com')).toBe(false)
    expect(isInternalAddress(null)).toBe(false)
    expect(isInternalAddress('not-an-email')).toBe(false)
  })
})
