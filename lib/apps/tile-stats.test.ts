import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }))
vi.mock('@/lib/practice-streak', () => ({ getPracticeStreak: async () => ({ current: 0 }) }))
import { weekly } from './tile-stats'
import { artFor } from '@/components/frequency/site/pages/tools/app-art'

const now = Date.parse('2026-12-30T12:00:00Z')
const daysAgo = (d: number) => new Date(now - d * 864e5).toISOString()

describe('weekly', () => {
  it('buckets the last eight weeks oldest first and drops older or future stamps', () => {
    expect(weekly([daysAgo(1), daysAgo(2), daysAgo(8), daysAgo(55), daysAgo(70), daysAgo(-1), null, 'nope'], now))
      .toEqual([1, 0, 0, 0, 0, 0, 1, 2])
  })
})

describe('artFor', () => {
  it('gives every app its own drawing and every built-in tool a sibling drawing', () => {
    expect(artFor('events')).toBe('events')
    expect(artFor('chat')).toBe('messages')
    expect(artFor('orders')).toBe('shop')
    expect(artFor('listen')).toBe('audio')
  })
})
