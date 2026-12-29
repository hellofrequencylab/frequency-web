import { describe, expect, it } from 'vitest'
import { onPaymentHold, paymentHoldWebsiteRefusal, PAYMENT_HOLD_WEBSITE_OFF } from './payment-hold'
import { mayWearTheme, themesForSpace } from '@/lib/theme/site-style'

const ROYAL_TEMPLE = 'e4e224aa-966d-4cda-b748-e1209a633173'

describe('payment hold (LIVE-4962)', () => {
  it('refuses publishing for a held Space and nobody else', () => {
    expect(onPaymentHold(ROYAL_TEMPLE)).toBe(true)
    expect(paymentHoldWebsiteRefusal(ROYAL_TEMPLE)).toBe(PAYMENT_HOLD_WEBSITE_OFF)
    for (const id of ['someone-else', '', null, undefined]) expect(paymentHoldWebsiteRefusal(id), String(id)).toBeNull()
  })

  it('bars Royal Temple from Temple Kit, even as the theme it wears, and leaves it open to everyone else', () => {
    expect(mayWearTheme('temple-kit', 'royaltemple', 'new-world')).toBe(false)
    expect(mayWearTheme('temple-kit', 'royaltemple', 'temple-kit')).toBe(false)
    expect(mayWearTheme('new-world', 'royaltemple', 'new-world')).toBe(true)
    expect(mayWearTheme('temple-kit', 'someone-else', 'new-world')).toBe(true)
    expect(themesForSpace('royaltemple').some((t) => t.id === 'temple-kit')).toBe(false)
    expect(themesForSpace('someone-else').some((t) => t.id === 'temple-kit')).toBe(true)
  })
})
