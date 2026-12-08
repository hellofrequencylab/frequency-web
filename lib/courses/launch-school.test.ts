import { describe, expect, it } from 'vitest'
import { LAUNCH_COUNT_FLOOR, shownLaunchCount } from './launch-school'
import { trackFor } from './tracks'

describe('Launch School', () => {
  it('hides the count until it reaches the floor', () => {
    expect(shownLaunchCount(null)).toBeNull()
    expect(shownLaunchCount(0)).toBeNull()
    expect(shownLaunchCount(LAUNCH_COUNT_FLOOR - 1)).toBeNull()
    expect(shownLaunchCount(LAUNCH_COUNT_FLOOR)).toBe(LAUNCH_COUNT_FLOOR)
    expect(shownLaunchCount(Number.NaN)).toBeNull()
  })

  it('puts both launch courses on the Launch School shelf', () => {
    expect(trackFor({ slug: 'launch-101', category: 'Creator Lab' })).toBe('launch')
    expect(trackFor({ slug: 'launch-102', category: 'Creator Lab' })).toBe('launch')
    expect(trackFor({ slug: 'the-business-of-community-101', category: 'Creator Lab' })).toBe('business')
  })
})
