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

describe('taskCheckBlock', () => {
  it('never touches a lesson outside the onboarding tracks', async () => {
    expect(await taskCheckBlock({ category: 'Creator Lab' }, lesson({ key: 'C5', check: 'auto', proof: 'C5' }), emily)).toBeNull()
    expect(runProof).not.toHaveBeenCalled()
  })
  it('lets a plain lesson, a tick and an old quiz-marked lesson straight through', async () => {
    expect(await taskCheckBlock(track, { settings: null }, emily)).toBeNull()
    expect(await taskCheckBlock(track, undefined, emily)).toBeNull()
    expect(await taskCheckBlock(track, lesson({ key: 'A2', check: 'self' }), emily)).toBeNull()
    expect(await taskCheckBlock(track, lesson({ key: 'A3', check: 'quiz' }), emily)).toBeNull()
    expect(runProof).not.toHaveBeenCalled()
  })
  it('an Auto task with no proof yet is a tick', async () => {
    expect(await taskCheckBlock(track, lesson({ key: 'C16', check: 'auto', proof: 'C16' }), emily)).toBeNull()
    expect(runProof).not.toHaveBeenCalled()
  })
  it('an Auto task passes only when its proof does, for that person and their sandbox', async () => {
    runProof.mockResolvedValueOnce({ ok: false, missing: 'No weekly series in your sandbox yet.' })
    expect(await taskCheckBlock(track, lesson({ key: 'C5', check: 'auto', proof: 'C5' }), emily)).toBe('No weekly series in your sandbox yet.')
    expect(runProof).toHaveBeenCalledWith('C5', 'p1', 's1')
    runProof.mockResolvedValueOnce({ ok: true })
    expect(await taskCheckBlock(track, lesson({ key: 'C5', check: 'auto', proof: 'C5' }), emily)).toBeNull()
  })
})
