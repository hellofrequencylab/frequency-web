import { describe, expect, it } from 'vitest'
import { asEmailStart, emailHomeView, emailStartDraft, EMAIL_STARTS } from './email-starts'

describe('Email Home (EMAIL-150)', () => {
  it('lands a bare visit on Home only when the switch is on', () => {
    expect(emailHomeView(false, {})).toBe('write')
    expect(emailHomeView(true, {})).toBe('home')
    expect(emailHomeView(true, { edit: 'abc' })).toBe('write')
    expect(emailHomeView(true, { to: 'members' })).toBe('write')
    expect(emailHomeView(true, { new: '1' })).toBe('write')
    expect(emailHomeView(true, { start: 'news' })).toBe('write')
    expect(emailHomeView(true, { view: 'all' })).toBe('write')
    expect(emailHomeView(true, { view: 'emails' })).toBe('emails')
    expect(emailHomeView(true, { view: 'results' })).toBe('results')
    expect(emailHomeView(false, { view: 'emails' })).toBe('write')
  })

  it('offers five starts with plain words and no dashes', () => {
    expect(EMAIL_STARTS.map((s) => s.label)).toEqual(['Event invite', 'News note', 'Welcome', 'Win back', 'Blank'])
    for (const { kind } of EMAIL_STARTS) {
      const d = emailStartDraft(kind, 'Cedar Studio')
      expect(`${d.subject} ${d.body}`).not.toMatch(/[\u2013\u2014]/)
    }
    expect(emailStartDraft('blank', 'Cedar Studio')).toEqual({ subject: '', body: '' })
    expect(emailStartDraft('news', 'Cedar Studio').subject).toBe('News from Cedar Studio')
  })

  it('accepts only the five start keys', () => {
    expect(asEmailStart('welcome')).toBe('welcome')
    expect(asEmailStart('nope')).toBeNull()
    expect(asEmailStart(undefined)).toBeNull()
  })
})
