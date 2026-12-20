import { beforeEach, describe, expect, it, vi } from 'vitest'

const fixture = vi.hoisted(() => ({ read: vi.fn(), gate: vi.fn(), weights: vi.fn() }))
vi.mock('@/lib/journey-plans', () => ({ getPlanById: fixture.read }))
vi.mock('@/lib/pillars', () => ({ getPillars: async () => [], pillarsById: () => new Map() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({
  from() { return this }, select() { return this }, in: fixture.weights,
}) }))
vi.mock('./quality-gate', () => ({
  qualityStandardFor: () => ({ passScore: 70, feature: 'journey-review' }),
  pendingVerdict: () => ({ status: 'pending', score: 0, reviewedAt: 'now' }),
  runQualityGate: fixture.gate,
}))
import { reviewJourneyForLibrary } from './journey-review'

const snapshot = (title: string) => ({
  plan: { id: 'j', title: 'Journey', visibility: 'public', status: 'pending', official: false },
  items: [{ practice_id: 'p', practice: { title } }],
})
const run = () => reviewJourneyForLibrary('j', 'author')

describe('rank decisions use current review inputs', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    fixture.read.mockResolvedValue(snapshot('Practice'))
    fixture.weights.mockResolvedValue({ data: [{ id: 'p', weight_class: 'light' }] })
    fixture.gate.mockResolvedValue({ status: 'approved', score: 88, feedback: ['Good'], reviewedAt: 'now' })
  })
  it('approves stable input with only one model call', async () => {
    expect((await run()).status).toBe('approved')
    expect(fixture.gate).toHaveBeenCalledTimes(1)
    expect(fixture.read).toHaveBeenCalledWith('j', { requireItemsRead: true })
  })
  it('drops stale coaching and approval when referenced practice text changes', async () => {
    fixture.read.mockResolvedValueOnce(snapshot('Earlier practice'))
    const result = await run()
    expect(result.status).toBe('pending')
    expect(result.feedback).not.toContain('Good')
  })
  it('drops approval when the second practice read fails', async () => {
    fixture.weights.mockResolvedValueOnce({ data: [{ id: 'p', weight_class: 'light' }] }).mockResolvedValue({ error: {} })
    expect((await run()).status).toBe('pending')
  })
  it('never sends a newly private Journey to the model', async () => {
    const privatePlan = snapshot('Private')
    privatePlan.plan.visibility = 'private'
    fixture.read.mockResolvedValue(privatePlan)
    expect((await run()).status).toBe('pending')
    expect(fixture.gate).not.toHaveBeenCalled()
  })
})
