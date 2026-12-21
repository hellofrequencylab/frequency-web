import { beforeEach, expect, it, vi } from 'vitest'
import { summarizeVeraMemory } from './memory-summary'

function snapshot() {
  return {
    profile_id: 'member', updated_at: '2026-12-20T01:00:00Z', interaction_count: 45,
    summary: 'Old summary', facts: { goals: ['Private test goal'] }, milestones: {}, last_summarized_at: null,
  }
}

const state = vi.hoisted(() => ({
  row: null as ReturnType<typeof snapshot> | null,
  epoch: 'initial' as string | null, granted: true, failRevision: false,
  available: vi.fn(), reserve: vi.fn(), settle: vi.fn(), hold: vi.fn(),
  quote: vi.fn(), create: vi.fn(), saved: vi.fn(),
}))
vi.mock('./accounting', () => ({
  reserveAiAttempt: state.reserve, settleAiAttempt: state.settle, holdAiAttempt: state.hold,
  AiAccountingError: Error,
}))
vi.mock('./usage', () => ({ aiAvailable: state.available, featureOverBudget: async () => false }))
vi.mock('./client', () => ({
  aiEnabled: () => true, getAnthropic: () => ({ messages: { countTokens: state.quote, create: state.create } }),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      if (table === 'vera_memory_epochs') return {
        select() { return this }, eq() { return this },
        async limit() { return { data: state.epoch ? [{ epoch: state.epoch }] : [] } },
      }
      if (table === 'consent_records') return {
        select() { return this }, eq() { return this }, order() { return this }, limit() { return this },
        async maybeSingle() { return { data: { granted: state.granted } } },
      }
      if (table !== 'ai_member_context') throw Error('Unexpected table')
      return {
        select() { return this }, order() { return this }, eq() { return this },
        async limit() { return { data: state.row ? [{ ...state.row }] : [] } },
        async maybeSingle() { return state.failRevision ? { error: { code: 'test' } } : { data: state.row } },
        update(patch: unknown) {
          state.saved(patch)
          return {
            eq() { return this },
            async select() { return { data: state.row ? [state.row] : [] } },
          }
        },
      }
    },
  }),
}))

beforeEach(() => {
  vi.resetAllMocks()
  Object.assign(state, { row: snapshot(), granted: true, epoch: 'initial', failRevision: false })
  state.available.mockResolvedValue(true)
  state.reserve.mockResolvedValue('booking')
  state.quote.mockResolvedValue({ input_tokens: 10 })
  state.create.mockResolvedValue({ content: [], usage: { input_tokens: 10, output_tokens: 2 } })
})

it.each([
  ['clear', () => { state.row = null }],
  ['correction', () => { state.row = { ...snapshot(), updated_at: '2026-12-20T01:01:00Z' } }],
  ['disable', () => { state.granted = false }],
  ['disable then enable', () => { state.epoch = 'new-choice' }],
  ['missing epoch', () => { state.epoch = null }],
  ['unreadable revision', () => { state.failRevision = true }],
] as const)('withholds queued facts from both provider calls after %s', async (_, change) => {
  state.available.mockImplementationOnce(async () => { change(); return true })
  expect(await summarizeVeraMemory()).toMatchObject({ due: 1, compressed: 0, skipped: 1 })
  expect(state.quote).not.toHaveBeenCalled()
  expect(state.reserve).not.toHaveBeenCalled()
  expect(state.create).not.toHaveBeenCalled()
  expect(state.saved).not.toHaveBeenCalled()
})

it.each(['initial', null])('summarizes only a current snapshot, epoch %s', async epoch => {
  state.epoch = epoch
  expect(await summarizeVeraMemory()).toMatchObject({ due: 1, compressed: 1, withAi: 1, errors: 0 })
  expect(state.quote).toHaveBeenCalledOnce()
  expect(state.create).toHaveBeenCalledOnce()
  expect(state.saved).toHaveBeenCalledWith(expect.objectContaining({ write_epoch: epoch }))
})

it('checks again after the shared provider switch before sending even a token count', async () => {
  state.available.mockResolvedValueOnce(true).mockImplementationOnce(async () => {
    state.row = null
    return true
  })
  expect(await summarizeVeraMemory()).toMatchObject({ skipped: 1 })
  expect(state.quote).not.toHaveBeenCalled()
  expect(state.saved).not.toHaveBeenCalled()
})

it.each(['off then on', 'erase', 'failure'])('retires a reserved attempt after %s with no paid request', async change => {
  state.reserve.mockImplementationOnce(async () => {
    if (change === 'off then on') state.epoch = 'other'
    if (change === 'erase') state.row = null
    if (change === 'failure') state.failRevision = true
    return 'booking'
  })
  expect(await summarizeVeraMemory()).toMatchObject({ skipped: 1, compressed: 0 })
  expect(state.quote).toHaveBeenCalledOnce()
  expect(state.create).not.toHaveBeenCalled()
  expect(state.settle).toHaveBeenCalledExactlyOnceWith('booking', { inputTokens: 0, outputTokens: 0 }, 0)
  expect(state.hold).not.toHaveBeenCalled()
  expect(state.saved).not.toHaveBeenCalled()
})

it('avoids writing a stale fallback even if closing the reservation fails', async () => {
  state.quote.mockImplementationOnce(async () => {
    state.row = null
    return { input_tokens: 10 }
  })
  state.settle.mockRejectedValueOnce(new Error('inert settlement failure'))
  expect(await summarizeVeraMemory()).toMatchObject({ skipped: 1, compressed: 0 })
  expect(state.create).not.toHaveBeenCalled()
  expect(state.saved).not.toHaveBeenCalled()
})

it('preserves the local fallback if the provider is unavailable while the snapshot remains current', async () => {
  state.available.mockResolvedValue(false)
  expect(await summarizeVeraMemory()).toMatchObject({ compressed: 1, withAi: 0 })
  expect(state.quote).not.toHaveBeenCalled()
  expect(state.saved).toHaveBeenCalledOnce()
})
