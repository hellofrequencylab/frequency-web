import { describe, it, expect } from 'vitest'
import { NEW_ACCOUNT_WINDOW_MS, headedIntoInduction, isNewAccount } from './new-account'

// SCAN-1361: the first-account setup runs once, for a new account, and leaves /join to the induction.
describe('isNewAccount', () => {
  const now = Date.parse('2026-11-27T22:00:00Z')
  it('counts an account made in the last day', () => {
    expect(isNewAccount('2026-11-27T21:59:00Z', now)).toBe(true)
  })
  it('does not count a returning member', () => {
    expect(isNewAccount(new Date(now - NEW_ACCOUNT_WINDOW_MS).toISOString(), now)).toBe(false)
    expect(isNewAccount('2026-09-01T00:00:00Z', now)).toBe(false)
  })
  it('refuses a missing, broken or future date', () => {
    expect(isNewAccount(null, now)).toBe(false)
    expect(isNewAccount('not a date', now)).toBe(false)
    expect(isNewAccount('2026-11-28T22:00:00Z', now)).toBe(false)
  })
})

describe('headedIntoInduction', () => {
  it('matches /join and its funnels', () => {
    expect(headedIntoInduction('/join')).toBe(true)
    expect(headedIntoInduction('/join?seq=hosts')).toBe(true)
    expect(headedIntoInduction('/join/profile')).toBe(true)
  })
  it('leaves every other landing to the setup', () => {
    expect(headedIntoInduction('/feed')).toBe(false)
    expect(headedIntoInduction('/joinery')).toBe(false)
    expect(headedIntoInduction('/launch/start')).toBe(false)
  })
})
