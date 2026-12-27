import { describe, expect, it } from 'vitest'
import { checksSummary, designerChecks, finalButtonLabel, tomorrowAtEight, writerChecks } from './email-writer-core'

// EMAIL-163: the phone writer's checks, summary and last button.
const good = { subject: 'The first circle of the year', body: 'Come sit with us.\n\nhttps://frequ.co/e/x', count: 214, canSend: true }

describe('phone email writer (EMAIL-163)', () => {
  it('passes all eight on a ready email', () => {
    const c = writerChecks(good)
    expect(c).toHaveLength(8)
    expect(checksSummary(c)).toEqual({ state: 'pass', line: 'All 8 passed. This is ready to send.' })
  })
  it('names what to fix: blanks, broken links, nobody to send to, email off', () => {
    const c = writerChecks({ subject: 'Hi [Your name]', body: 'See https://localhost/x', count: 0, canSend: false })
    expect(c.filter((x) => x.state === 'fix').map((x) => x.key)).toEqual(['blank', 'links', 'people', 'email-on'])
    expect(checksSummary(c).line).toBe('4 things to fix before this can go out.')
  })
  it('flags a long subject as worth a look, not a stop', () => {
    const c = writerChecks({ ...good, subject: 'x'.repeat(70) })
    expect(checksSummary(c)).toEqual({ state: 'look', line: '7 of 8 passed. You can send, and one thing would help.' })
  })
  it('says what the last button will do and to how many', () => {
    expect(finalButtonLabel({ when: null, count: 214 })).toBe('Send now, to 214 people')
    const at = new Date('2027-01-05T17:30:00Z')
    expect(finalButtonLabel({ when: at, count: 1, timeZone: 'America/Los_Angeles' })).toBe('Schedule for Tue, Jan 5, 9:30 AM, to 1 person')
  })
  it('picks 8 AM tomorrow on the device clock', () => {
    const d = tomorrowAtEight(new Date(2027, 0, 4, 22, 15).getTime())
    expect([d.getDate(), d.getHours(), d.getMinutes()]).toEqual([5, 8, 0])
  })
})

describe('designerChecks (EMAIL-173)', () => {
  it('asks for a subject and suggests a preview line', () => {
    const c = designerChecks({ subject: '', preheader: '' })
    expect(c.find((x) => x.key === 'subject')?.state).toBe('fix')
    expect(c.find((x) => x.key === 'preview')?.state).toBe('look')
    expect(checksSummary(c).state).toBe('fix')
  })
  it('passes a finished envelope', () => {
    const c = designerChecks({ subject: 'January at the house', preheader: 'Three nights, one table' })
    expect(checksSummary(c).state).toBe('pass')
  })
})
