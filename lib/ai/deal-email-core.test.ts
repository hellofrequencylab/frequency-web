import { describe, expect, it } from 'vitest'
import { dealEmailPrompt, emailInNotes, notesForVera, gradePasses, gradePrompt, parseDealEmail, parseGrade } from './deal-email-core'

const facts = {
  title: 'Breath & Sound by the Sea',
  contactName: 'Mara',
  source: 'found_event',
  stage: 'Lead',
  notes: 'Claim link: https://frequencylocal.com/events/claim/abc\nGoal: coffee or call.',
  senderName: 'Daniel',
  spaceName: 'Frequency',
  callLink: 'https://frequencylocal.com/call',
}

describe('dealEmailPrompt', () => {
  it('carries the deal, the lead source and the notes, and no call link on a first note', () => {
    const p = dealEmailPrompt({ ...facts, template: { subject: 'your event', body: 'Hey Mara: https://frequencylocal.com/q/abc', who: 'An organizer', firstTouch: true } })
    expect(p).toContain('Deal: Breath & Sound by the Sea')
    expect(p).toContain('Their name: Mara')
    expect(p).toContain('claim link')
    // The one link rides the base note as a short link; the raw claim link in the notes is ours, not hers.
    expect(p).toContain('https://frequencylocal.com/q/abc')
    expect(p).not.toContain('https://frequencylocal.com/events/claim/abc')
    expect(p).not.toContain('Call link')
    expect(p).toContain('Who they are: An organizer')
    expect(p).toContain('Sender: Daniel at Frequency')
  })

  it('offers the call link only on a follow-up, and hands back the reasons on a retry', () => {
    const p = dealEmailPrompt({ ...facts, template: { subject: 's', body: 'b', who: 'w', firstTouch: false } }, ['It never asks a question.'])
    expect(p).toContain('Call link: https://frequencylocal.com/call')
    expect(p).toContain('- It never asks a question.')
  })

  it("hands Vera their own page when we read it", () => {
    expect(dealEmailPrompt({ ...facts, website: { url: 'https://babacoffee.com/', title: 'Baba Coffee', text: 'Open mic Thursdays' } })).toContain('Open mic Thursdays')
  })
})

describe('parseDealEmail', () => {
  it('reads a JSON answer and a fenced one', () => {
    expect(parseDealEmail('{"subject":"Coffee?","body":"Hi Mara","detail_source":"Open mic"}')).toEqual({ subject: 'Coffee?', body: 'Hi Mara', detailSource: 'Open mic' })
    expect(parseDealEmail('```json\n{"subject":"Coffee?","body":"Hi"}\n```')).toEqual({ subject: 'Coffee?', body: 'Hi', detailSource: null })
    expect(parseDealEmail('{"hold":"Nothing true to say"}')).toEqual({ hold: 'Nothing true to say' })
  })

  it('takes the em dashes out', () => {
    expect(parseDealEmail('{"subject":"Your events — a thought","body":"Hi — there"}')).toEqual({ subject: 'Your events, a thought', body: 'Hi, there', detailSource: null })
  })

  it('refuses anything that is not a subject and a body', () => {
    expect(parseDealEmail('Sure, here is an email')).toBeNull()
    expect(parseDealEmail('{"subject":"","body":"x"}')).toBeNull()
    expect(parseDealEmail('["a"]')).toBeNull()
  })
})

describe('emailInNotes', () => {
  it('finds the card email in the notes', () => {
    expect(emailInNotes('Local photographer.\nEmail: Evelyn@RevereImagery.com\nWeb: x')).toBe('evelyn@revereimagery.com')
    expect(emailInNotes('No email here')).toBeNull()
    expect(emailInNotes(null)).toBeNull()
  })
})

describe('dealEmailPrompt with an outreach template (LIVE-2840)', () => {
  it('hands Vera the template as the base to personalise', () => {
    const p = dealEmailPrompt({ ...facts, template: { subject: 'Your event is on the calendar', body: 'Hi Mara,\n\n[Add one line about them]', who: 'w', firstTouch: true } })
    expect(p).toContain('Base template (personalise it, keep the ask and links):')
    expect(p).toContain('Subject: Your event is on the calendar')
    expect(p).toContain('[Add one line about them]')
  })
})

describe('the second read (LIVE-2980)', () => {
  const C = ['a', 'b'] as const
  it('reads a grade, and passes only with nothing at 0 and the total cleared', () => {
    const g = parseGrade('{"scores":{"a":2,"b":1},"fixes":["Say where you found them."]}', C)
    expect(g).toEqual({ scores: { a: 2, b: 1 }, total: 3, fixes: ['Say where you found them.'] })
    expect(gradePasses(g!, C, 3)).toBe(true)
    expect(gradePasses(g!, C, 4)).toBe(false)
    expect(gradePasses(parseGrade('{"scores":{"a":2,"b":0}}', C)!, C, 1)).toBe(false)
  })
  it('refuses a grade that is missing a score or out of range', () => {
    expect(parseGrade('{"scores":{"a":2}}', C)).toBeNull()
    expect(parseGrade('{"scores":{"a":3,"b":1}}', C)).toBeNull()
    expect(parseGrade('nope', C)).toBeNull()
  })
  it('hands the grader the draft and what we know', () => {
    const p = gradePrompt({ subject: 'hi', body: 'Hi Robert' }, 'vinyl nights')
    expect(p).toContain('vinyl nights')
    expect(p).toContain('Hi Robert')
  })
})

describe('the notes Vera reads', () => {
  it('drops our own bookkeeping: FlowWeb lines, claim links and "unclaimed" (the Yoga Fits Me draft, 2026-12-02)', () => {
    const notes = `Found by FlowWeb (hunt: Hosts, region: north-county-sd).
Organization: Yoga Fits Me (Jennifer Butler)
Goal: a free 10-minute walkthrough (Creator Beta).
Unclaimed events on Frequency:
- Full Moon Sound Bath & Cacao Ceremony (unclaimed). Claim link: https://frequencylocal.com/events/claim/abcDEF123
Teaches restorative yoga and sound healing.`
    const out = notesForVera(notes)
    expect(out).toContain('Full Moon Sound Bath & Cacao Ceremony')
    expect(out).toContain('Teaches restorative yoga and sound healing.')
    expect(out).toContain('Organization: Yoga Fits Me (Jennifer Butler)')
    expect(out).not.toMatch(/unclaimed|claim link|flowweb|goal:|frequencylocal\.com/i)
    expect(dealEmailPrompt({ title: 'Jennifer Butler (Yoga Fits Me)', notes, senderName: 'Daniel Tyack', spaceName: 'Frequency' } as never)).not.toMatch(/unclaimed/i)
  })
})
