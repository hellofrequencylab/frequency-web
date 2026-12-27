import { describe, expect, it } from 'vitest'
import { emailAskPrompt, normalizeAsk, parseEmailAsk, EMAIL_ASK_SYSTEM } from './email-ask-core'

describe('Vera drafts from a sentence (EMAIL-152)', () => {
  it('bounds the ask and refuses an empty one', () => {
    expect(normalizeAsk('  ')).toBeNull()
    expect(normalizeAsk(42)).toBeNull()
    expect(normalizeAsk('Invite regulars to Sunday circle')).toBe('Invite regulars to Sunday circle')
    expect((normalizeAsk('x'.repeat(900)) ?? '').length).toBe(400)
  })

  it('gives Vera only the facts, and forbids inventing', () => {
    const p = emailAskPrompt({ spaceName: 'Cedar Studio', about: null, ask: 'Invite people to Sunday', events: [{ title: 'Sunday circle', when: 'Sun Jan 4, 10:00 AM', url: 'https://x/events/sunday' }] })
    expect(p).toContain('Request: Invite people to Sunday')
    expect(p).toContain('Event: Sunday circle, Sun Jan 4, 10:00 AM, https://x/events/sunday')
    expect(EMAIL_ASK_SYSTEM).toMatch(/Never invent/)
  })

  it('drops answers with dashes, placeholders or bad JSON, and adds no link', () => {
    expect(parseEmailAsk('{"subject":"Come Sunday","body":"We would love to see you."}')).toEqual({ subject: 'Come Sunday', body: 'We would love to see you.' })
    expect(parseEmailAsk('{"subject":"Come \u2014 Sunday","body":"x"}')).toBeNull()
    expect(parseEmailAsk('{"subject":"Hi {{name}}","body":"x"}')).toBeNull()
    expect(parseEmailAsk('not json')).toBeNull()
  })
})
