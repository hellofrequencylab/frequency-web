import { describe, it, expect, vi, beforeEach } from 'vitest'

// SEC-067: two taps on one event claim link. Both read the event as unclaimed; the claim write is
// compare-and-set (host_id and claimed_at still null), and the tap whose write matched NO row lost
// the race. It must return null before any side effect (series, circle membership, poster bonus,
// notices) runs for an event that is not theirs. Aikido AI code audit 2026-12-28, split from SEC-061.

vi.mock('server-only', () => ({}))

let writeWins = true
// SEC-079: the event's token at the moment of the claim write (a regenerated link changes it).
let currentToken = 'tok'
const sideEffects: string[] = []

const EVENT = {
  id: 'ev-1', title: 'Sunrise swim', slug: 'sunrise-swim', host_id: null, claimed_at: null, removed_at: null,
  scope_type: 'circle', scope_id: 'circle-1', posted_by_profile_id: 'poster-1', status: 'published',
  parent_event_id: null, space_id: null, organizer_name: null, details: {}, visibility: 'public',
}

function chain(table: string) {
  let op: 'select' | 'update' | 'upsert' = 'select'
  let tokenFilter: string | null = null
  const api: Record<string, unknown> = {}
  const self = () => api
  Object.assign(api, {
    select: () => api,
    update: () => {
      op = 'update'
      return api
    },
    upsert: () => {
      op = 'upsert'
      sideEffects.push(`upsert:${table}`)
      return api
    },
    eq: (col: string, val: unknown) => {
      if (col === 'claim_token') tokenFilter = String(val)
      return api
    },
    is: self, neq: self, in: self, not: self, order: self, limit: self,
    maybeSingle: async () => ({ data: table === 'events' ? EVENT : null, error: null }),
    then: (resolve: (v: unknown) => unknown) => {
      if (op === 'update' && table === 'events') {
        const tokenStill = tokenFilter === null || tokenFilter === currentToken
        return Promise.resolve(resolve({ data: writeWins && tokenStill ? [{ id: 'ev-1' }] : [], error: null }))
      }
      return Promise.resolve(resolve({ data: [], error: null }))
    },
  })
  return api
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => chain(t) }) }))
vi.mock('./claim-trust', () => ({
  isValidClaim: async () => {
    sideEffects.push('trust')
    return { valid: true, reason: null }
  },
}))
vi.mock('@/lib/engagement/events', () => ({
  recordEngagementEvent: async () => {
    sideEffects.push('engagement')
    return { recorded: true }
  },
}))
vi.mock('@/lib/zaps', () => ({ awardZapsForAction: async () => sideEffects.push('zaps') }))
vi.mock('@/lib/achievements', () => ({ recordStreakActivity: async () => {}, processGamificationEvent: async () => {} }))
vi.mock('./claim-concierge', () => ({ onEventClaimed: async () => sideEffects.push('concierge') }))
vi.mock('@/lib/library/event-loom', () => ({
  resolveProfileLoomSpaceId: async () => null,
  copyImageToLoom: async () => sideEffects.push('loom'),
}))

const { claimEvent } = await import('./event-drafts')

beforeEach(() => {
  writeWins = true
  currentToken = 'tok'
  sideEffects.length = 0
})

describe('claimEvent — two taps on one link (SEC-067)', () => {
  it('the tap whose claim write matched no row gets null and runs no side effect', async () => {
    writeWins = false
    expect(await claimEvent('claimer-2', 'tok')).toBeNull()
    expect(sideEffects).toEqual([])
  })

  it('the tap that won the write claims the event', async () => {
    const res = await claimEvent('claimer-1', 'tok')
    expect(res?.slug).toBe('sunrise-swim')
    expect(sideEffects).toContain('upsert:memberships')
  })
})

describe('claimEvent — a link regenerated mid-claim (SEC-079)', () => {
  it('a tap on the revoked link that raced the regeneration gets null and runs no side effect', async () => {
    currentToken = 'tok-new'
    expect(await claimEvent('claimer-1', 'tok')).toBeNull()
    expect(sideEffects).toEqual([])
  })
})
