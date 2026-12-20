import { beforeEach, describe, expect, it, vi } from 'vitest'

const gate = vi.hoisted(() => ({
  actor: vi.fn(), canEdit: vi.fn(), publish: vi.fn(), begin: vi.fn(), save: vi.fn(), review: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: gate.actor, getCallerProfile: async () => ({ id: 'author', community_role: 'guide' }) }))
vi.mock('@/lib/journeys/authoring', () => ({ canEditJourney: gate.canEdit }))
vi.mock('@/lib/journeys/publish-gate', () => ({ checkJourneyPublish: async () => ({ ok: true }) }))
vi.mock('@/lib/journeys/publish-ready', () => ({ checkJourneyReadyToPublish: async () => ({ ok: true }) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({
  from() { return this }, select() { return this }, eq() { return this },
  maybeSingle: async () => ({ data: { slug: 'example' } }),
}) }))
vi.mock('@/lib/journey-plans', () => ({
  beginVeraReview: gate.begin, applyVeraReview: gate.save,
  publishPlan: gate.publish, setPlanStatus: async () => ({ ok: true }),
}))
vi.mock('@/lib/ai/journey-review', () => ({ reviewJourneyForLibrary: gate.review }))
vi.mock('@/lib/ai/journey-edit', () => ({}))
vi.mock('@/lib/quests', () => ({}))
vi.mock('@/lib/core/load-capabilities', () => ({}))
vi.mock('@/lib/spaces/store', () => ({}))
vi.mock('@/lib/spaces/operated', () => ({}))
vi.mock('@/lib/crm/free-program-consent', () => ({}))
vi.mock('@/lib/journeys/paid', () => ({}))
vi.mock('@/lib/journeys/free-enrol-gate', () => ({}))
import { setJourneyVisibility, submitJourneyForReview } from './actions'

const verdict = { status: 'approved', score: 88, feedback: ['Review notes'], reviewedAt: 'now' }
const ticket = { requestId: 'attempt', revision: 'revision' }

describe('Journey rank action receipts', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    gate.actor.mockResolvedValue('author')
    gate.canEdit.mockResolvedValue(true)
    gate.publish.mockResolvedValue({ ok: true, official: false })
    gate.begin.mockResolvedValue(ticket)
    gate.review.mockResolvedValue(verdict)
    gate.save.mockResolvedValue({ ok: true })
  })
  it('only returns the persisted verdict to the current editor', async () => {
    expect(await submitJourneyForReview('j')).toEqual({ data: { review: verdict } })
    expect(gate.review).toHaveBeenCalledWith('j', 'author')
    expect(gate.save).toHaveBeenCalledWith('j', verdict, ticket)
  })
  it('never calls Vera if the initial write has no receipt', async () => {
    gate.begin.mockResolvedValue(null)
    expect(await submitJourneyForReview('j')).toHaveProperty('error')
    expect(gate.review).not.toHaveBeenCalled()
    expect(gate.save).not.toHaveBeenCalled()
  })
  it.each(['changed actor', 'revoked role'])('withholds verdict on %s during review', async (reason) => {
    gate.review.mockImplementation(async () => {
      if (reason === 'changed actor') gate.actor.mockResolvedValue('other')
      else gate.canEdit.mockResolvedValue(false)
      return verdict
    })
    expect(await submitJourneyForReview('j')).toHaveProperty('error')
    expect(gate.save).not.toHaveBeenCalled()
  })
  it('does not echo approval or storage details on refused writes', async () => {
    gate.save.mockResolvedValue({ ok: false, error: 'raw database details' })
    expect(await submitJourneyForReview('j')).toEqual({ error: expect.stringContaining('try again') })
  })
  it('separates publication success from rank failure', async () => {
    gate.save.mockRejectedValue(new Error('offline'))
    expect(await setJourneyVisibility('j', 'public')).toEqual({ data: {
      status: 'approved', next: '/journeys/example/launch', review: null, reviewError: expect.stringContaining('try again'),
    } })
  })
  it('leaves official season rank alone', async () => {
    gate.publish.mockResolvedValue({ ok: true, official: true })
    expect(await setJourneyVisibility('j', 'public')).toEqual({ data: {
      status: 'approved', next: '/journeys/example/launch', review: null,
    } })
    expect(gate.begin).not.toHaveBeenCalled()
  })
})
