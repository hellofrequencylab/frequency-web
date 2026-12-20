import { beforeEach, describe, expect, it, vi } from 'vitest'
import { draftLink, recoverChat, veraTopic, type RecoveryReason } from './recovery'
import { summarizeOutcomes } from './outcomes'
import { recordQuality } from './outcome-store'
import { runVeraTurn } from './loop'
import { runConciergeTurn } from './turn'

const state = vi.hoisted(() => ({
  allow: true,
  insert: vi.fn(),
  readTickets: vi.fn(async () => 'SYNTHETIC_TICKET'),
  live: vi.fn(),
}))
vi.mock('@/lib/ai', () => ({ aiEnabled: () => true }))
vi.mock('@/lib/log', () => ({ log: { warn: vi.fn() } }))
vi.mock('@/lib/ai/vera/agent-claude', () => ({ runVeraClaudeTurn: state.live }))
vi.mock('@/lib/consent/consent', () => ({ hasConsent: async () => state.allow }))
vi.mock('@/lib/ai/memory', () => ({ getMemberContext: async () => ({ summary: 'SYNTHETIC_DIGEST' }) }))
vi.mock('@/lib/support/store', () => ({ supportSummaryForVera: state.readTickets }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => ({ insert: state.insert }) }) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({
  auth: { getUser: async () => ({ data: { user: { id: 'auth' } } }) },
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: {
    id: 'member', community_role: 'member', web_role: 'none', membership_tier: 'free',
  } }) }) }) }),
}) }))
beforeEach(() => {
  state.allow = true
  vi.clearAllMocks()
  state.insert.mockResolvedValue({ error: null })
  state.live.mockResolvedValue({ reply: 'Here you go.', proposals: [], suggestions: [] })
})
describe('Vera help and recovery', () => {
  for (const reason of ['disabled', 'budget', 'rate', 'daily', 'error'] as RecoveryReason[]) {
    it('F1 gives a real calendar route on ' + reason, async () => {
      state.live.mockImplementationOnce(async input => { input.onUnavailable(reason); return null })
      const answer = await runConciergeTurn('chat', 'Move my calendar booking?')
      expect(answer).toMatchObject({ stage: 'chat', done: false, proposals: [], recovery: reason })
      expect(answer.message).toContain('/events/calendar')
      expect(answer.message).toContain('/support')
      expect(answer.message).not.toMatch(/you're set/i)
    })
  }
  it('never offers a stale onboarding confirmation when the first question fails', async () => {
    state.live.mockResolvedValueOnce(null)
    expect((await runConciergeTurn('greet', 'Find a practice')).message).toContain('/practices')
    const learn = await runVeraTurn({ stage: 'learn', memberText: 'weekends' })
    expect(learn.source).toBe('deterministic')
    expect(learn.message).not.toContain("I'll remember")
    expect(learn.proposals[0].tool).toBe('remember_fact')
  })
  it('offers real structured draft starters without implying a saved draft', async () => {
    expect(draftLink('Help me create a circle')).toContain('/circles/new')
    expect(draftLink('Draft an event')).toContain('/events/new')
    expect(draftLink('Make a new practice')).toContain('/practices/new')
    expect(draftLink('Find a Circle')).toBe('')
    expect((await runConciergeTurn('chat', 'Draft an event')).message).toContain('/events/new')
    expect(recoverChat('Contact support', 'rate').message).toContain('/support')
    expect(veraTopic('I want a human')).toBe('support')
    expect((await runConciergeTurn('chat', 'I need a human')).message).toContain('/support')
  })
  it('does not include prior tickets by default or when opted out', async () => {
    await runConciergeTurn('chat', 'Create a circle')
    expect(state.readTickets).not.toHaveBeenCalled()
    state.allow = false
    await runConciergeTurn('chat', 'Read my support tickets')
    expect(state.live.mock.calls.at(-1)?.[0]).toMatchObject({ supportSummary: '', allowHistory: false, memberContext: null })
    expect(state.readTickets).not.toHaveBeenCalled()
    state.allow = true
    await runConciergeTurn('chat', 'Read my support tickets')
    expect(state.readTickets).toHaveBeenCalledOnce()
  })
})
describe('review signals', () => {
  it('stores only structured counts without profile or text, and checks consent', async () => {
    state.allow = false
    expect(await recordQuality('member', 'incorrect', 'event')).toBe(false)
    expect(state.insert).not.toHaveBeenCalled()
    state.allow = true
    expect(await recordQuality('member', 'incorrect', 'event')).toBe(true)
    expect(state.insert).toHaveBeenCalledWith({ kind: 'vera_quality_v1', surface: 'vera', props: { result: 'incorrect', topic: 'event', version: 1 } })
    state.insert.mockResolvedValueOnce({ error: { message: 'unavailable' } })
    expect(await recordQuality('member', 'helpful', 'circle')).toBe(false)
  })
  it('separates feedback, recovery, proposed actions and actual confirmations', () => {
    expect(summarizeOutcomes([{ props: { result: 'outdated', topic: 'event' } }, { props: { result: 'incorrect', topic: 'PRIVATE' } }]).reasons)
      .toEqual([['Out of date · event', 1], ['Wrong information', 1]])
    const counts = summarizeOutcomes(['answer','proposed','refused','helpful','incorrect','error','unknown','toString'].map(result => ({props:{result}})))
    expect(counts).toMatchObject({ answers: 1, proposals: 1, confirmed: 0, refused: 1, helpful: 1, issues: 1, recovery: 1 })
  })
})
