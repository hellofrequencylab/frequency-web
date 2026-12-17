import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const runProof = vi.fn()
vi.mock('./proofs', () => ({ hasProof: (k: string | undefined) => k === 'C5', runProof: (...a: unknown[]) => runProof(...a) }))
vi.mock('./task-context', () => ({ loadTaskPerson: async (_id: string, handle: string | null) => ({ handle, sandboxSlug: 'sandbox-emily', sandboxSpaceId: 's1' }) }))

import { TEAM_ONBOARDING_CATEGORY } from './contract'
import { taskCheckBlock } from './task-gate'

const emily = { id: 'p1', handle: 'emily' }
const track = { category: TEAM_ONBOARDING_CATEGORY }
const lesson = (onboarding: Record<string, unknown>) => ({ settings: { onboarding } })

beforeEach(() => runProof.mockReset())

const sec = (key: string, proof?: string) => ({ key, title: `Section ${key}`, tourHref: '', ...(proof ? { proof } : {}) })

describe('taskCheckBlock', () => {
  it('never touches a lesson outside the onboarding tracks', async () => {
    expect(await taskCheckBlock({ category: 'Creator Lab' }, lesson({ key: '2.2', check: 'auto', sections: [sec('C5', 'C5')] }), emily)).toBeNull()
    expect(runProof).not.toHaveBeenCalled()
  })
  it('lets a plain lesson, a tick and an old quiz-marked lesson straight through', async () => {
    expect(await taskCheckBlock(track, { settings: null }, emily)).toBeNull()
    expect(await taskCheckBlock(track, undefined, emily)).toBeNull()
    expect(await taskCheckBlock(track, lesson({ key: '1.2', check: 'self', sections: [sec('A3')] }), emily)).toBeNull()
    expect(await taskCheckBlock(track, lesson({ key: '1.2', check: 'quiz', sections: [sec('A3')] }), emily)).toBeNull()
    expect(runProof).not.toHaveBeenCalled()
  })
  it('an Auto block whose sections have no proof yet is a tick', async () => {
    expect(await taskCheckBlock(track, lesson({ key: '2.4', check: 'auto', sections: [sec('C16', 'C16')] }), emily)).toBeNull()
    expect(runProof).not.toHaveBeenCalled()
  })
  it('an Auto block passes only when every proven section does, and names the section that is missing', async () => {
    const block = lesson({ key: '2.2', check: 'auto', sections: [sec('C16', 'C16'), sec('C5', 'C5'), sec('C6')] })
    runProof.mockResolvedValueOnce({ ok: false, missing: 'No weekly series in your sandbox yet.' })
    expect(await taskCheckBlock(track, block, emily)).toBe('Section C5: No weekly series in your sandbox yet.')
    expect(runProof).toHaveBeenCalledWith('C5', 'p1', 's1')
    runProof.mockResolvedValueOnce({ ok: true })
    expect(await taskCheckBlock(track, block, emily)).toBeNull()
    expect(runProof).toHaveBeenCalledTimes(2)
  })
})
