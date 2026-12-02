import { describe, expect, it } from 'vitest'
import { withoutRepeatedNearby } from './digest-nearby'

const base = { dispatches: [] as string[], upcomingEvents: [] as string[], nearbyEvents: ['n1'], goAgain: [] as string[] }

describe('withoutRepeatedNearby (EMAIL-097)', () => {
  it('keeps the nearby list for a member who did not get Thursday', () => {
    expect(withoutRepeatedNearby(base, false)).toEqual(base)
  })
  it('drops the nearby list for a member who got Thursday, keeping their own items', () => {
    expect(withoutRepeatedNearby({ ...base, upcomingEvents: ['mine'] }, true)).toEqual({ ...base, upcomingEvents: ['mine'], nearbyEvents: [] })
  })
  it('skips the digest when nothing of their own is left', () => {
    expect(withoutRepeatedNearby(base, true)).toBeNull()
  })
})
