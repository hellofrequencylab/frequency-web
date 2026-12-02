import { describe, it, expect, beforeEach, vi } from 'vitest'

// DRIP STOP RULES (LIVE-2930). A reply, a booking, a claim, an unsubscribe or a bounce stops a live drip
// enrollment with a reason. Locked here: which filters a stop target resolves to, the suppression reason
// mapping, that only live rows ('enrolled' / 'sending') are touched, and that the helper never throws.

vi.mock('@/lib/log', () => ({ log: { info: () => {}, warn: () => {}, error: () => {} }, briefError: () => 'err' }))

interface Call {
  table: string
  patch: Record<string, unknown>
  filters: [string, string, unknown][]
}
const calls: Call[] = []
let failWith: unknown = null
let throwOnFrom = false

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (throwOnFrom) throw new Error('db down')
      const call: Call = { table, patch: {}, filters: [] }
      const api: Record<string, unknown> = {
        update: (p: Record<string, unknown>) => {
          call.patch = p
          calls.push(call)
          return api
        },
        select: () => api,
        eq: (c: string, v: string) => (call.filters.push(['eq', c, v]), api),
        ilike: (c: string, v: string) => (call.filters.push(['ilike', c, v]), api),
        in: (c: string, v: string[]) => (call.filters.push(['in', c, v]), api),
        maybeSingle: async () => ({ data: table === 'contacts' ? { id: 'c-from-profile' } : null }),
        then: (resolve: (r: unknown) => unknown) =>
          Promise.resolve(resolve(failWith ? { data: null, error: failWith } : { data: [{ id: 'e1' }], error: null })),
      }
      return api
    },
  }),
}))

import { dripStopFilters, dripStopReasonForSuppression, stopDripEnrollments } from './drip-enroll'

beforeEach(() => {
  calls.length = 0
  failWith = null
  throwOnFrom = false
})

describe('dripStopFilters', () => {
  it('names nobody, stops nobody', () => {
    expect(dripStopFilters({})).toEqual([])
    expect(dripStopFilters({ contactId: 'c1' })).toEqual([]) // a contact counts only inside a Space
    expect(dripStopFilters({ email: 'not-an-address' })).toEqual([])
  })

  it('resolves the conversation, the Space contact and the lower-cased address', () => {
    expect(
      dripStopFilters({ conversationId: 'conv-1', spaceId: 'S', contactId: 'c1', email: ' Sam@Example.COM ' }),
    ).toEqual([{ conversationId: 'conv-1' }, { spaceId: 'S', contactId: 'c1' }, { spaceId: 'S', email: 'sam@example.com' }])
  })

  it('keeps a global address stop unscoped', () => {
    expect(dripStopFilters({ email: 'a@b.co' })).toEqual([{ spaceId: null, email: 'a@b.co' }])
  })
})

describe('dripStopReasonForSuppression', () => {
  it('maps bounces, complaints and everything else', () => {
    expect(dripStopReasonForSuppression('hard_bounce')).toBe('bounced')
    expect(dripStopReasonForSuppression('complaint')).toBe('complaint')
    expect(dripStopReasonForSuppression('unsubscribe')).toBe('unsubscribed')
  })
})

describe('stopDripEnrollments', () => {
  it('stops only live rows, with the reason, by conversation and by contact', async () => {
    const n = await stopDripEnrollments({ conversationId: 'conv-1', spaceId: 'S', contactId: 'c1', reason: 'replied' })
    expect(n).toBe(2)
    expect(calls.every((c) => c.table === 'space_drip_enrollments')).toBe(true)
    expect(calls.every((c) => c.patch.status === 'stopped' && c.patch.stop_reason === 'replied')).toBe(true)
    expect(calls.every((c) => c.filters.some(([k, col, v]) => k === 'in' && col === 'status' && JSON.stringify(v) === '["enrolled","sending"]'))).toBe(true)
    expect(calls[0].filters).toContainEqual(['eq', 'conversation_id', 'conv-1'])
    expect(calls[1].filters).toContainEqual(['eq', 'contact_id', 'c1'])
  })

  it('resolves a member profile to the Space contact', async () => {
    await stopDripEnrollments({ spaceId: 'S', profileId: 'p1', reason: 'booked' })
    expect(calls[0].filters).toContainEqual(['eq', 'contact_id', 'c-from-profile'])
  })

  it('matches an address exactly (LIKE wildcards escaped)', async () => {
    await stopDripEnrollments({ spaceId: 'S', email: 'a_b@x.com', reason: 'booked' })
    expect(calls[0].filters).toContainEqual(['ilike', 'email', 'a\\_b@x.com'])
    expect(calls[0].filters).toContainEqual(['eq', 'space_id', 'S'])
  })

  it('never throws, and reports 0 on a failure', async () => {
    failWith = { message: 'nope' }
    expect(await stopDripEnrollments({ conversationId: 'c', reason: 'replied' })).toBe(0)
    throwOnFrom = true
    expect(await stopDripEnrollments({ conversationId: 'c', reason: 'replied' })).toBe(0)
  })
})
