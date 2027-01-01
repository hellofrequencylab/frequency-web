import { describe, it, expect } from 'vitest'
import { BOC_CREDIT_CENTS, bocCreditOpen, creditedYearCents } from './boc-credit'

describe('Business of Community credit toward a Founding Year', () => {
  it('takes the $398 course price off the Year', () => {
    expect(BOC_CREDIT_CENTS).toBe(39800)
    expect(creditedYearCents(44100)).toBe(4300)
    expect(creditedYearCents(99000)).toBe(59200)
  })

  it('never makes the Year free', () => {
    expect(creditedYearCents(30000)).toBe(100)
  })

  it('closes at the end of January 31 Pacific', () => {
    expect(bocCreditOpen(Date.parse('2027-02-01T07:59:59Z'))).toBe(true)
    expect(bocCreditOpen(Date.parse('2027-02-01T08:00:00Z'))).toBe(false)
  })
})
