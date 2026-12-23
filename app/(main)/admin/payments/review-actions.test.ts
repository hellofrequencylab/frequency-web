import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recheck: vi.fn(),
  revalidatePath: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: m.revalidatePath }))
vi.mock('@/lib/admin/guard', () => ({ requireAdmin: m.requireAdmin }))
vi.mock('@/lib/billing/membership-billing-review', () => ({ recheckMembershipReview: m.recheck }))

import { recheckMembershipReviewAction } from './review-actions'

const form = (review?: string | Blob) => {
  const f = new FormData()
  if (review !== undefined) f.set('review', review)
  return f
}

describe('recheckMembershipReviewAction', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.requireAdmin.mockResolvedValue({ profileId: 'janitor' })
  })

  it('rechecks the named case for a janitor', async () => {
    const key = JSON.stringify(['space', 'member', 'sub_a', 'sub_b'])
    await recheckMembershipReviewAction(form(key))
    expect(m.requireAdmin).toHaveBeenCalledWith('janitor')
    expect(m.recheck).toHaveBeenCalledWith(key)
    expect(m.revalidatePath).toHaveBeenCalledWith('/admin/payments')
  })

  it('stops at the gate before reading the form', async () => {
    m.requireAdmin.mockRejectedValue(new Error('NEXT_REDIRECT'))
    await expect(recheckMembershipReviewAction(form('k'))).rejects.toThrow('NEXT_REDIRECT')
    expect(m.recheck).not.toHaveBeenCalled()
  })

  it.each([
    ['a missing key', form()],
    ['an empty key', form('')],
    ['an oversized key', form('x'.repeat(1001))],
    ['a file in place of the key', form(new Blob(['k']))],
  ])('does nothing for %s', async (_label, f) => {
    await recheckMembershipReviewAction(f)
    expect(m.requireAdmin).toHaveBeenCalledWith('janitor')
    expect(m.recheck).not.toHaveBeenCalled()
    expect(m.revalidatePath).not.toHaveBeenCalled()
  })
})
