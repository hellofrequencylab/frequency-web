import { describe, expect, it } from 'vitest'
import { dealEmailPrompt, emailInNotes, parseDealEmail } from './deal-email-core'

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
    const p = dealEmailPrompt({ ...facts, template: { subject: 'your event', body: 'Hi Mara', who: 'An organizer', firstTouch: true } })
    expect(p).toContain('Deal: Breath & Sound by the Sea')
    expect(p).toContain('Their name: Mara')
    expect(p).toContain('claim link')
    expect(p).toContain('https://frequencylocal.com/events/claim/abc')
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
