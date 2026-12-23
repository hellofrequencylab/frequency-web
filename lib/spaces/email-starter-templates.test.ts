import { describe, it, expect } from 'vitest'
import { STARTER_EMAIL_TEMPLATES, parseTextTemplate, unfilledBlank } from './email-starter-templates'

describe('starter email templates (LIVE-2684)', () => {
  it('ships starters with unique ids, a subject and a body, and no em dashes', () => {
    expect(STARTER_EMAIL_TEMPLATES.length).toBeGreaterThanOrEqual(5)
    expect(new Set(STARTER_EMAIL_TEMPLATES.map((t) => t.id)).size).toBe(STARTER_EMAIL_TEMPLATES.length)
    for (const t of STARTER_EMAIL_TEMPLATES) {
      expect(t.subject.trim()).not.toBe('')
      expect(t.body.trim()).not.toBe('')
      expect(`${t.name}${t.when}${t.subject}${t.body}`).not.toMatch(/—/)
    }
  })

  it('reads a Subject line, else a Markdown heading, and keeps paragraphs', () => {
    expect(parseTextTemplate('Subject: Hello\n\nFirst.\n\n\n\nSecond.')).toEqual({ subject: 'Hello', body: 'First.\n\nSecond.' })
    expect(parseTextTemplate('\n# Big news\nBody here')).toEqual({ subject: 'Big news', body: 'Body here' })
    expect(parseTextTemplate('Just a body\r\nline two')).toEqual({ subject: '', body: 'Just a body\nline two' })
  })
})

describe('unfilledBlank (LIVE-4735)', () => {
  it('finds a starter blank left in, and leaves an owner’s own brackets alone', () => {
    expect(unfilledBlank('Hello', 'See you soon,\n[Your name]')).toBe('[Your name]')
    expect(unfilledBlank('[Free] class', 'Come along.')).toBeNull()
  })
})
