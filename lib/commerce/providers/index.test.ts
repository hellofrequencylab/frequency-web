import { afterEach, describe, expect, it, vi } from 'vitest'
import { routeCart } from './index'

afterEach(() => vi.unstubAllEnvs())

describe('routeCart (LIVE-4982)', () => {
  it('sends an ordinary cart to Stripe', () => {
    expect(routeCart([{ health_line: false }, {}])).toEqual({ ok: true, provider: 'stripe' })
  })
  it('never sends a health-line item to Stripe, even with the switch off', () => {
    const r = routeCart([{ health_line: true }])
    expect(r.ok).toBe(false)
  })
  it('refuses a cart that mixes health-line and ordinary items', () => {
    vi.stubEnv('HEALTH_LINE_PAYMENTS_ENABLED', '1')
    expect(routeCart([{ health_line: true }, { health_line: false }], ['nmi']).ok).toBe(false)
  })
  it('uses the Space own gateway when the switch is on, card first', () => {
    vi.stubEnv('HEALTH_LINE_PAYMENTS_ENABLED', '1')
    expect(routeCart([{ health_line: true }], ['opennode', 'nmi'])).toEqual({ ok: true, provider: 'nmi' })
    expect(routeCart([{ health_line: true }], ['opennode'])).toEqual({ ok: true, provider: 'opennode' })
    expect(routeCart([{ health_line: true }], []).ok).toBe(false)
  })
})
