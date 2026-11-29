import { describe, expect, it } from 'vitest'
import {
  FOLLOW_UP_DELAY_MS, FOLLOW_UP_NOTE_MAX, FOLLOW_UP_STALE_MS, bookAgainUrl, cleanFollowUpNote, followUpPreferencesPatch,
  followUpRunAt, followUpSkipReason, readFollowUpSettings,
} from './booking-follow-up'

const END = '2026-12-01T18:00:00Z'
const after = (ms: number) => Date.parse(END) + ms

describe('the follow-up after a session (BOOK-020)', () => {
  it('is on with no note until the owner says otherwise', () => {
    expect(readFollowUpSettings(null)).toEqual({ enabled: true, note: '' })
    expect(readFollowUpSettings({ bookingFollowUp: 'garbage' })).toEqual({ enabled: true, note: '' })
    expect(readFollowUpSettings({ bookingFollowUp: { enabled: false, note: '  See you   soon ' } })).toEqual({ enabled: false, note: 'See you soon' })
  })

  it('saves only its own key, with a tidy capped note', () => {
    const patch = followUpPreferencesPatch({ enabled: true, note: 'x'.repeat(FOLLOW_UP_NOTE_MAX + 50) })
    expect(Object.keys(patch)).toEqual(['bookingFollowUp'])
    expect(readFollowUpSettings(patch).note).toHaveLength(FOLLOW_UP_NOTE_MAX)
    expect(cleanFollowUpNote(42)).toBe('')
  })

  it('runs a couple of hours after the session ends', () => {
    expect(followUpRunAt(END)?.getTime()).toBe(after(FOLLOW_UP_DELAY_MS))
    expect(followUpRunAt('garbage')).toBeNull()
  })

  it('sends only for a finished, confirmed, attended session with the switch on', () => {
    const base = { status: 'confirmed', endsAt: END, enabled: true, noShow: false, now: after(FOLLOW_UP_DELAY_MS) }
    expect(followUpSkipReason(base)).toBeNull()
    expect(followUpSkipReason({ ...base, status: 'cancelled' })).toBe('not_confirmed')
    expect(followUpSkipReason({ ...base, now: after(-60_000) })).toBe('not_over')
    expect(followUpSkipReason({ ...base, now: after(FOLLOW_UP_STALE_MS + 1) })).toBe('stale')
    expect(followUpSkipReason({ ...base, enabled: false })).toBe('off')
    expect(followUpSkipReason({ ...base, noShow: true })).toBe('no_show')
  })

  it('books the same service again', () => {
    expect(bookAgainUrl('https://x.test/spaces/a/book', 'svc-1')).toBe('https://x.test/spaces/a/book?service=svc-1')
    expect(bookAgainUrl('https://x.test/book?ref=1', 'svc 1')).toBe('https://x.test/book?ref=1&service=svc%201')
    expect(bookAgainUrl('https://x.test/book', null)).toBe('https://x.test/book')
  })
})
