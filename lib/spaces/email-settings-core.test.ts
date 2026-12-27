import { describe, expect, it } from 'vitest'
import { EMAIL_SAFETY_RULES, emailOffLine, turnOffQuestion } from './email-settings-core'

describe('email settings core (EMAIL-155)', () => {
  it('asks before turning email off, naming what stops', () => {
    expect(turnOffQuestion(3, 3)).toBe('Turn email off for this Space? 3 scheduled emails and 3 sequences stop now. Nobody loses their place, and you can turn it back on any time.')
    expect(turnOffQuestion(1, 0)).toContain('1 scheduled email stop now.')
    expect(turnOffQuestion(0, 0)).toContain('Nothing new goes out.')
  })

  it('says what waits while email is off', () => {
    expect(emailOffLine(3)).toBe('Nothing goes out, and 3 sequences are waiting where they are. People keep their place.')
    expect(emailOffLine(1)).toContain('1 sequence is waiting')
    expect(emailOffLine(0)).toBe('Nothing goes out. People keep their place.')
  })

  it('names the guards that always hold, in plain words', () => {
    expect(EMAIL_SAFETY_RULES.map((r) => r.title)).toContain('Always left out')
    for (const r of EMAIL_SAFETY_RULES) expect(`${r.title} ${r.detail}`).not.toMatch(/\u2014|\u2013/)
  })
})
