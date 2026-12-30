import { describe, expect, it } from 'vitest'
import { paymentRedirectTarget } from './pay-redirect'

const OWN = 'https://frequencylocal.com'

describe('paymentRedirectTarget', () => {
  it('allows the OpenNode hosted checkout', () => {
    expect(paymentRedirectTarget('https://checkout.opennode.com/abc123', OWN)).toBe('https://checkout.opennode.com/abc123')
  })
  it("allows the order's own page on our site", () => {
    expect(paymentRedirectTarget(`${OWN}/orders/pay/o1?paid=1`, OWN)).toBe(`${OWN}/orders/pay/o1?paid=1`)
  })
  it('refuses any other host', () => {
    expect(paymentRedirectTarget('https://evil.example/checkout', OWN)).toBeNull()
    expect(paymentRedirectTarget('https://checkout.opennode.com.evil.example/x', OWN)).toBeNull()
  })
  it('refuses plain http to a gateway, credentials, and junk', () => {
    expect(paymentRedirectTarget('http://checkout.opennode.com/abc', OWN)).toBeNull()
    expect(paymentRedirectTarget('https://user:pw@checkout.opennode.com/abc', OWN)).toBeNull()
    expect(paymentRedirectTarget('javascript:alert(1)', OWN)).toBeNull()
    expect(paymentRedirectTarget('/orders/pay/o1', OWN)).toBeNull()
  })
})
