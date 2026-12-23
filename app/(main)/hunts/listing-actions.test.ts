import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ requireAdmin: vi.fn(), answer: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/admin/guard', () => ({ requireAdmin: mocks.requireAdmin }))
vi.mock('@/lib/hunts/moderation-store', () => ({ answerListing: mocks.answer }))

import { answerListingAction } from './listing-actions'

const HUNT = '00000000-0000-4000-8000-000000000001'
const VERSION = '00000000-0000-4000-8000-000000000002'
const form = (over: Record<string, string> = {}) => {
  const f = new FormData()
  for (const [k, v] of Object.entries({ huntId: HUNT, versionId: VERSION, answer: 'list', ...over })) f.set(k, v)
  return f
}
beforeEach(() => {
  vi.stubEnv('HUNTS_ENABLED', 'on')
  vi.stubEnv('HUNTS_AUTHORING_ENABLED', 'on')
  mocks.requireAdmin.mockResolvedValue({ profileId: 'staff' })
})
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks() })

describe('answerListingAction (LIVE-4806)', () => {
  it('records the staff member\'s answer for the edition they saw', async () => {
    await answerListingAction(form({ answer: 'keep_off' }))
    expect(mocks.requireAdmin).toHaveBeenCalledWith('admin', { staff: 'community' })
    expect(mocks.answer).toHaveBeenCalledWith('staff', { huntId: HUNT, versionId: VERSION, list: false })
  })

  it('writes nothing for anyone the staff gate turns away', async () => {
    mocks.requireAdmin.mockRejectedValue(new Error('redirect'))
    await expect(answerListingAction(form())).rejects.toThrow()
    expect(mocks.answer).not.toHaveBeenCalled()
  })

  it('writes nothing on bad input or while the switch is off', async () => {
    await answerListingAction(form({ answer: 'yes' }))
    await answerListingAction(form({ versionId: 'v1' }))
    vi.stubEnv('HUNTS_AUTHORING_ENABLED', '')
    await answerListingAction(form())
    expect(mocks.answer).not.toHaveBeenCalled()
  })
})
