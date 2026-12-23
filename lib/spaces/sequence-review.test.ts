import { beforeEach, expect, it, vi } from 'vitest'
import { createSpaceSequence, previewSequenceAudience, startSequenceForAudience } from './automation'

const state = vi.hoisted(() => ({
  manager: true, segment: true, previewFailure: false, subject: 'Welcome', person: 'one',
  save: vi.fn(), enroll: vi.fn(), resolve: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'owner' }))
vi.mock('./store', () => ({ getSpaceById: async () => ({ id: 'studio' }) }))
vi.mock('./entitlements', () => ({ getSpaceCapabilities: async () => ({ canEditProfile: state.manager }) }))
vi.mock('./automation-access', () => ({ spaceAutomationAllowed: async () => true }))
vi.mock('./drip-enroll', () => ({ enrollContactsInSequence: state.enroll }))
vi.mock('./audiences', async importOriginal => ({
  ...await importOriginal<typeof import('./audiences')>(),
  resolveAudience: state.resolve,
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (name: string) => {
      const filters = new Map<string, string>()
      const api = {
        select: () => api,
        eq: (key: string, value: string) => { filters.set(key, value); return api },
        insert: (rows: unknown[]) => { state.save(rows); return api },
        maybeSingle: async () => ({
          data: name === 'space_segments'
            ? (filters.get('space_id') === 'studio' && state.segment ? { id: 'saved' } : null)
            : { id: 'seq', enabled: true, mode: 'personal', daily_cap: 8, audience: { segmentId: 'saved' } },
          error: null,
        }),
        order: async () => ({
          data: [{ id: 'step', step_order: 1, enabled: true, delay_hours: 24, subject: state.subject, body: 'Private body' },
            { id: 'skip', enabled: false, subject: 'Skip me' }],
          error: state.previewFailure ? new Error('offline') : null,
        }),
      }
      return api
    },
  }),
}))
beforeEach(() => {
  vi.resetAllMocks()
  Object.assign(state, { manager: true, segment: true, previewFailure: false, person: 'one', subject: 'Welcome' })
  state.resolve.mockImplementation(async () => [{ contactId: state.person, email: state.person + '@example.test' }])
  state.enroll.mockResolvedValue({ enrolled: 1 })
})

it('retains the operator’s saved segment instead of widening to everyone and rejects missing segments', async () => {
  const input = { name: 'Practice', audience: { segmentId: 'saved' } }
  expect(await createSpaceSequence('studio', input)).toEqual({ data: { id: 'seq' } })
  expect(state.save.mock.calls[0]?.[0][0].audience).toEqual({ segmentId: 'saved' })
  state.segment = false
  expect(await createSpaceSequence('studio', input)).toHaveProperty('error')
  expect(state.save).toHaveBeenCalledOnce()
})
it('reviews active steps and the matching count without revealing contacts, starting or sending', async () => {
  const review = await previewSequenceAudience('studio', 'seq')
  expect(state.resolve).toHaveBeenCalledWith('studio', { segmentId: 'saved' }, true)
  expect(review).toMatchObject({ data: { count: 1, mode: 'personal', cap: 8, steps: [{ subject: 'Welcome', delayHours: 24 }] } })
  expect(JSON.stringify(review)).not.toMatch(/example.test|Private body|Skip me/)
  expect(state.enroll).not.toHaveBeenCalled()
  if ('error' in review) throw Error(review.error)
  expect(await startSequenceForAudience('studio', 'seq', review.data.revision)).toEqual({ data: { enrolled: 1 } })
})
it.each(['contact', 'step', 'role', 'offline'])('blocks a stale, revoked or incomplete review (%s)', async change => {
  const review = await previewSequenceAudience('studio', 'seq')
  if ('error' in review) throw Error(review.error)
  if (change === 'contact') state.person = 'two'
  if (change === 'step') state.subject = 'Edited'
  if (change === 'role') state.manager = false
  if (change === 'offline') state.previewFailure = true
  expect(await startSequenceForAudience('studio', 'seq', review.data.revision)).toHaveProperty('error')
  expect(state.enroll).not.toHaveBeenCalled()
})
