import { describe, expect, it, vi } from 'vitest'
vi.mock('@/app/(main)/events/admin-actions', () => ({ getCancelRefundCount: async () => 0 }))
import { cancelRefundSentence } from './cancel-refund-note'

describe('cancelRefundSentence', () => {
  it('names the number, and never claims zero when it could not count', () => {
    expect(cancelRefundSentence(1)).toMatch(/^1 paid ticket will be refunded/)
    expect(cancelRefundSentence(12)).toMatch(/^12 paid tickets will be refunded/)
    expect(cancelRefundSentence(0)).toBe('There are no paid tickets to refund.')
    expect(cancelRefundSentence(null)).toMatch(/could not count/)
  })
})
