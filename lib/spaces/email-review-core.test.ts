import { describe, expect, it } from 'vitest'
import {
  filterKey,
  getsItWords,
  leftOutTotal,
  phoneGoesToWords,
  pickedInstant,
  reviewFootnote,
  sendButtonWords,
  tomorrowDay,
  usualTime,
  whenWords,
  zoneWord,
} from './email-review-core'

// Mon Dec 28 2026, 10:00 AM Pacific.
const NOW = Date.parse('2026-12-28T18:00:00Z')
const LA = 'America/Los_Angeles'

describe('Review and send words (EMAIL-193, D5 / P6)', () => {
  it('puts the usual time at 8 AM tomorrow in the Space zone', () => {
    expect(usualTime(NOW, LA).toISOString()).toBe('2026-12-29T16:00:00.000Z')
    expect(usualTime(NOW, 'Europe/London').toISOString()).toBe('2026-12-29T08:00:00.000Z')
    expect(tomorrowDay(NOW, LA)).toBe('2026-12-29')
  })

  it('reads a picked day and time in the Space zone', () => {
    expect(pickedInstant('2027-01-05', '09:30', LA)?.toISOString()).toBe('2027-01-05T17:30:00.000Z')
    expect(pickedInstant('', '09:30', LA)).toBeNull()
    expect(pickedInstant('2027-01-05', 'soon', LA)).toBeNull()
  })

  it('words the last button the way the canvas does', () => {
    expect(sendButtonWords({ when: null, count: 214, nowMs: NOW, tz: LA })).toBe('Send now, to 214 people')
    expect(sendButtonWords({ when: usualTime(NOW, LA), count: 214, nowMs: NOW, tz: LA })).toBe('Schedule for tomorrow 8:00 AM, to 214 people')
    expect(sendButtonWords({ when: usualTime(NOW, LA), count: 214, nowMs: NOW, tz: LA, phone: true })).toBe('Schedule for tomorrow, to 214 people')
    expect(sendButtonWords({ when: pickedInstant('2027-01-05', '09:30', LA), count: 1, nowMs: NOW, tz: LA })).toBe('Schedule for Tue, Jan 5, 9:30 AM, to 1 person')
    expect(whenWords(usualTime(NOW, LA), NOW, LA)).toBe('tomorrow 8:00 AM')
    expect(zoneWord(LA, NOW)).toBe('Pacific')
  })

  it('counts who gets it and who is left out', () => {
    expect(getsItWords(214)).toBe('214 people get it')
    expect(phoneGoesToWords(214, 17)).toBe('214 people get it, 17 left out')
    expect(leftOutTotal({ unsubscribed: 9, suppressed: 3, muted: 5 })).toBe(17)
  })

  it('says why the button is off', () => {
    const base = { counting: false, blocked: false, pickMissing: false, failed: false, nobody: false }
    expect(reviewFootnote(base)).toBe('You get 10 seconds to undo')
    expect(reviewFootnote({ ...base, counting: true })).toBe('A moment while we count')
    expect(reviewFootnote({ ...base, blocked: true })).toBe('Fix the checks to turn this on')
    expect(reviewFootnote({ ...base, failed: true })).toBe('Nobody has had it yet')
  })

  it('names the list a stored audience speaks for', () => {
    expect(filterKey({})).toBe('all')
    expect(filterKey({ tag: null, memberSegment: 'members' })).toBe('members')
    expect(filterKey({ tag: null, segmentId: 'abc' })).toBe('seg:abc')
    expect(filterKey({ tag: 'vip' })).toBe('tag:vip')
  })
})
