import { expect, it } from 'vitest'
import { dealsForReview } from './deal-review'
const now = new Date('2026-12-20T19:00:00Z')
const row = { id: 'one', title: 'Workshop', owner: null, expected_close_date: null, status: 'open' as const, closed_at: null, updated_at: '2026-12-06T19:00:00Z' }
it('lists past closes first, then open deals untouched at least 14 full days', () => {
  const results = dealsForReview([
    row,
    { ...row, id: 'old', updated_at: '2026-12-01T00:00:00Z' },
    { ...row, id: 'fresh', updated_at: '2026-12-06T19:00:01Z' },
    { ...row, id: 'due', expected_close_date: '2026-12-12', updated_at: now.toISOString() },
    { ...row, id: 'today', expected_close_date: '2026-12-20', updated_at: now.toISOString() },
    { ...row, id: 'won', status: 'won' },
    { ...row, id: 'lost', status: 'lost', expected_close_date: '2026-01-01' },
    { ...row, id: 'closed', closed_at: now.toISOString() },
    { ...row, id: 'unknown', updated_at: 'invalid' },
  ], now)
  expect(results.map(r => r.deal.id)).toEqual(['due', 'old', 'one'])
  expect(results[2].reason).toBe('Deal unchanged for 14 days')
})
