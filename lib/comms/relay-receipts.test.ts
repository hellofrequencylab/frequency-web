import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { assignConciergeQuestion, runRelayAssignment } from './relay-recovery'
import { restoreInquiries } from './relay-receipts'
const mocks = vi.hoisted(() => ({
  insert: vi.fn(), remove: vi.fn(), intake: vi.fn(), enqueue: vi.fn(), rpc: vi.fn(),
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({
  rpc: mocks.rpc, from: () => ({ insert: mocks.insert, delete: mocks.remove }),
}) }))
vi.mock('@/lib/queue/outbox', () => ({ enqueue: mocks.enqueue }))
vi.mock('./relay-inquiry', () => ({ intakeRelayInquiry: mocks.intake }))
const input = { spaceId: 'east', contactId: 'visitor', inquiryId: 'submission', email: 'visitor@example.test', question: 'Parking?' }
beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('CONCIERGE_SPACE_IDS', 'east')
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  mocks.insert.mockResolvedValue({ error: null })
  const chain = { eq: vi.fn().mockReturnThis(), error: null }
  mocks.remove.mockReturnValue(chain)
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

it('retains the original question when both assignment and outbox fail and preserves the pilot gate', async () => {
  mocks.intake.mockResolvedValue(null)
  mocks.enqueue.mockRejectedValue(Error('offline'))
  await assignConciergeQuestion(input)
  expect(mocks.insert).toHaveBeenCalledWith({ space_id: 'east', contact_id: 'visitor', inquiry_id: 'submission',
    email: input.email, question: input.question })
  expect(mocks.insert.mock.invocationCallOrder[0]).toBeLessThan(mocks.intake.mock.invocationCallOrder[0]!)
  expect(mocks.remove).not.toHaveBeenCalled()
  mocks.rpc.mockResolvedValueOnce({error:{}}).mockResolvedValueOnce({error:null})
  expect(await restoreInquiries()).toBe(false)
  expect(await restoreInquiries()).toBe(true)
  expect(mocks.rpc).toHaveBeenCalledWith('recover_relay_inquiries')
  vi.stubEnv('CONCIERGE_SPACE_IDS', 'west')
  await expect(runRelayAssignment(input)).rejects.toMatchObject({ terminalQueueFailure:true })
  expect(mocks.intake).toHaveBeenCalledTimes(1)
})
it.each([true,false])('clears only after a confirmed assignment or queue receipt (%s)', async assigned => {
  mocks.intake.mockResolvedValue(assigned ? 'thread' : null)
  mocks.enqueue.mockResolvedValue({enqueued:true})
  await assignConciergeQuestion(input)
  expect(mocks.enqueue).toHaveBeenCalledTimes(assigned ? 0 : 1)
  expect(mocks.remove).toHaveBeenCalledTimes(1)
  expect(mocks.remove.mock.results[0]!.value.eq.mock.calls).toEqual([
    ['space_id','east'],['contact_id','visitor'],['inquiry_id','submission'],
  ])
})
it('never clears another request’s receipt when a duplicate key is presented', async () => {
  mocks.insert.mockResolvedValue({error:{code:'23505'}})
  mocks.intake.mockResolvedValue('thread')
  await assignConciergeQuestion(input)
  expect(mocks.remove).not.toHaveBeenCalled()
})
