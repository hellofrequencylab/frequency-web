import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ save: vi.fn(), row: null as unknown, error: null as unknown, asked: [] as unknown[][] }))
vi.mock('./actions', () => ({ setRsvpStatus: h.save }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'me' }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: () => {
      const q = {
        select: () => q,
        eq: (...a: unknown[]) => { h.asked.push(a); return q },
        maybeSingle: async () => ({ data: h.row, error: h.error }),
      }
      return q
    },
  }),
}))

import { answerEvent } from './answer-actions'

beforeEach(() => { h.save.mockReset().mockResolvedValue({ data: undefined }); h.row = null; h.error = null; h.asked = [] })

describe('answerEvent', () => {
  it.each([
    [{ status: 'going', approval_status: 'none' }, 'going'],
    [{ status: 'waitlist', approval_status: 'none' }, 'waitlist'],
    [{ status: 'going', approval_status: 'pending' }, 'asked'],
  ])('says what a yes became: %o', async (row, answer) => {
    h.row = row
    expect(await answerEvent('e', 'going', 's')).toEqual({ data: answer })
    expect(h.asked).toContainEqual(['profile_id', 'me'])
  })
  it('passes a refusal on', async () => {
    h.save.mockResolvedValue({ error: 'This event is over.' })
    expect(await answerEvent('e', 'going', 's')).toEqual({ error: 'This event is over.' })
  })
  it('never claims a seat it could not read back', async () => {
    h.error = new Error('down')
    expect(await answerEvent('e', 'going', 's')).toHaveProperty('error')
  })
  it('asks a signed-out visitor to sign in', async () => {
    h.save.mockResolvedValue(undefined)
    expect(await answerEvent('e', 'going', 's')).toEqual({ error: 'Sign in to answer.' })
  })
})
