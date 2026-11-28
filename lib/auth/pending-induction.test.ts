import { describe, it, expect } from 'vitest'
import { PENDING_INDUCTION_LANDING, isPendingInductionNext, pendingInductionLanding } from './pending-induction'

// SCAN-1363: a /join link opened in another browser still finishes the induction.
describe('isPendingInductionNext', () => {
  it('matches the beta entry hop, with or without its destination', () => {
    expect(isPendingInductionNext('/join/complete')).toBe(true)
    expect(isPendingInductionNext('/join/complete?to=%2Fon-air')).toBe(true)
  })
  it('leaves the builders and everything else unstamped', () => {
    expect(isPendingInductionNext('/launch/claim')).toBe(false)
    expect(isPendingInductionNext('/join/completed')).toBe(false)
    expect(isPendingInductionNext('/feed')).toBe(false)
  })
})

describe('pendingInductionLanding', () => {
  const now = Date.parse('2026-11-28T18:00:00Z')
  const fresh = '2026-11-28T17:00:00Z'
  it('sends a flagged new account to the fixed finisher path', () => {
    expect(pendingInductionLanding({ created_at: fresh, user_metadata: { pending_induction: true } }, now)).toBe(PENDING_INDUCTION_LANDING)
  })
  it('only honours a literal true, never a path', () => {
    expect(pendingInductionLanding({ created_at: fresh, user_metadata: { pending_induction: '//evil.com' } }, now)).toBeNull()
    expect(pendingInductionLanding({ created_at: fresh, user_metadata: {} }, now)).toBeNull()
  })
  it('ignores a flag left on a returning member', () => {
    expect(pendingInductionLanding({ created_at: '2026-10-01T00:00:00Z', user_metadata: { pending_induction: true } }, now)).toBeNull()
  })
})
