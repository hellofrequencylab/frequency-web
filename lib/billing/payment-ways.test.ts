import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
vi.mock('./stripe', () => ({ stripe: null }))
import { paymentWaysFromCapabilities } from './payment-ways'

describe('paymentWaysFromCapabilities (LIVE-4987)', () => {
  it('shows every way off when there is no account', () => {
    expect(paymentWaysFromCapabilities(null).every((w) => !w.on)).toBe(true)
    expect(paymentWaysFromCapabilities(null)).toHaveLength(7)
  })
  it('shows a way on only when its capability is active', () => {
    const ways = paymentWaysFromCapabilities({ card_payments: 'active', cashapp_payments: 'inactive', klarna_payments: 'active' })
    const on = ways.filter((w) => w.on).map((w) => w.key)
    expect(on).toEqual(['card', 'klarna'])
  })
  it('names ways the way a buyer says them', () => {
    expect(paymentWaysFromCapabilities(null).map((w) => w.label)).toContain('Cash App Pay')
  })
})
