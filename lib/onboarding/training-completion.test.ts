import { beforeEach, describe, expect, it, vi } from 'vitest'
import { completeTraining } from './training'

const m = vi.hoisted(() => ({ from: vi.fn(), award: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: m.from }) }))
vi.mock('@/lib/gems', () => ({ awardGems: m.award }))
vi.mock('./curriculum-store', () => ({}))
vi.mock('./training-curriculum', () => ({ TRAINING: { host: { reward: 10 } } }))

beforeEach(() => vi.clearAllMocks())

function setup(error = false) {
  let status = 'assigned'
  const update = {
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    maybeSingle: async () => {
      if (error) return { data: null, error: { message: 'unavailable' } }
      if (status === 'completed') return { data: null }
      status = 'completed'
      return { data: { role: 'host' } }
    },
  }
  m.from.mockReturnValue({ update: () => update })
  return update
}

describe('Role training completion', () => {
  it('pays only the successful conditional update', async () => {
    const query = setup()
    expect(await Promise.all([completeTraining('p', 'host'), completeTraining('p', 'host')])).toEqual([true, false])
    expect(query.eq).toHaveBeenCalledWith('profile_id', 'p')
    expect(query.eq).toHaveBeenCalledWith('role', 'host')
    expect(query.in).toHaveBeenCalledWith('status', ['assigned', 'started'])
    expect(m.award).toHaveBeenCalledTimes(1)
  })
  it('neither rewards nor claims success for a failed write', async () => {
    setup(true)
    expect(await completeTraining('p', 'host')).toBe(false)
    expect(m.award).not.toHaveBeenCalled()
  })
})
