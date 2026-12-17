import { describe, it, expect } from 'vitest'
import {
  personalEmailGate,
  founderFromLine,
  PERSONAL_DAILY_CAP_DEFAULT,
  inPersonalSendWindow,
  nextPersonalSendAt,
  inGmailOutreachWindow,
  nextGmailOutreachSendAt,
  normalizeDailyCap,
  normalizeDripMode,
  normalizeFromName,
  outreachFromAddress,
  pacificDayStart,
  personalCapRemaining,
  personalEmailBody,
  personalOptOutLine,
} from './drip-personal'
import { PLATFORM_POSTAL_LINE } from '@/lib/email-studio/postal'

// PERSONAL DRIP SEQUENCES (LIVE-2930), the pure rules: the Tue to Thu 8 to 10am Pacific window, the daily
// cap (30, owner ruling 2026-12-02), the outreach From address that fails closed, and the footer.

// 2026-12-01 is a Tuesday. Pacific is UTC-8 in December, so 8:00 PST = 16:00Z.
const at = (iso: string) => new Date(iso)

describe('the Gmail outreach window (EMAIL-107)', () => {
  it('is open Mon to Sat from 8:00 up to 12:00 Pacific', () => {
    expect(inGmailOutreachWindow(at('2026-11-30T16:00:00Z'))).toBe(true) // Mon 8:00
    expect(inGmailOutreachWindow(at('2026-12-04T19:59:00Z'))).toBe(true) // Fri 11:59
    expect(inGmailOutreachWindow(at('2026-12-04T20:00:00Z'))).toBe(false) // Fri 12:00
    expect(inGmailOutreachWindow(at('2026-12-05T17:00:00Z'))).toBe(true) // Sat 9:00
    expect(inGmailOutreachWindow(at('2026-12-05T20:00:00Z'))).toBe(false) // Sat 12:00
    expect(inGmailOutreachWindow(at('2026-12-06T17:00:00Z'))).toBe(false) // Sun 9:00
    expect(inGmailOutreachWindow(at('2026-11-30T15:59:00Z'))).toBe(false) // Mon 7:59
  })

  it('opens one evening only, 2026-12-16 from 18:00 up to 21:00 Pacific', () => {
    expect(inGmailOutreachWindow(at('2026-12-17T02:00:00Z'))).toBe(true) // Wed 12-16 18:00
    expect(inGmailOutreachWindow(at('2026-12-17T04:59:00Z'))).toBe(true) // Wed 12-16 20:59
    expect(inGmailOutreachWindow(at('2026-12-17T05:00:00Z'))).toBe(false) // Wed 12-16 21:00
    expect(inGmailOutreachWindow(at('2026-12-17T01:59:00Z'))).toBe(false) // Wed 12-16 17:59
    expect(inGmailOutreachWindow(at('2026-12-18T02:00:00Z'))).toBe(false) // Thu 12-17 18:00
    expect(inGmailOutreachWindow(at('2026-12-05T02:00:00Z'))).toBe(false) // Fri 12-04 18:00
  })

  it('holds Friday afternoon until Saturday 8:00, Saturday afternoon until Monday 8:00, the one-off evening on its day, and covers every hour of the personal window', () => {
    expect(nextGmailOutreachSendAt(at('2026-12-04T21:00:00Z')).toISOString()).toBe('2026-12-05T16:00:00.000Z')
    expect(nextGmailOutreachSendAt(at('2026-12-05T21:00:00Z')).toISOString()).toBe('2026-12-07T16:00:00.000Z')
    expect(nextGmailOutreachSendAt(at('2026-12-16T21:00:00Z')).toISOString()).toBe('2026-12-17T02:00:00.000Z') // Wed 12-16 13:00 -> 18:00
    expect(nextGmailOutreachSendAt(at('2026-12-17T21:00:00Z')).toISOString()).toBe('2026-12-18T16:00:00.000Z') // Thu 12-17 13:00 -> Fri 8:00
    expect(nextGmailOutreachSendAt(at('2026-12-04T17:00:00Z'), { skipToday: true }).toISOString()).toBe('2026-12-05T16:00:00.000Z') // cap spent
    for (const iso of ['2026-12-01T16:00:00Z', '2026-12-02T17:30:00Z', '2026-12-03T17:59:00Z']) {
      expect(inPersonalSendWindow(at(iso))).toBe(true)
      expect(inGmailOutreachWindow(at(iso))).toBe(true)
    }
  })
})

describe('the send window', () => {
  it('is open Tue to Thu from 8:00 up to 10:00 Pacific', () => {
    expect(inPersonalSendWindow(at('2026-12-01T16:00:00Z'))).toBe(true) // Tue 8:00
    expect(inPersonalSendWindow(at('2026-12-03T17:59:00Z'))).toBe(true) // Thu 9:59
    expect(inPersonalSendWindow(at('2026-12-01T18:00:00Z'))).toBe(false) // Tue 10:00
    expect(inPersonalSendWindow(at('2026-12-01T15:59:00Z'))).toBe(false) // Tue 7:59
    expect(inPersonalSendWindow(at('2026-12-04T16:30:00Z'))).toBe(false) // Fri 8:30
    expect(inPersonalSendWindow(at('2026-11-30T16:30:00Z'))).toBe(false) // Mon 8:30
  })

  it('follows daylight time (8:00 PDT = 15:00Z in July)', () => {
    expect(inPersonalSendWindow(at('2027-07-06T15:00:00Z'))).toBe(true) // Tue 8:00 PDT
    expect(inPersonalSendWindow(at('2027-07-06T14:59:00Z'))).toBe(false)
  })

  it('sends now inside the window', () => {
    const now = at('2026-12-02T16:30:00Z')
    expect(nextPersonalSendAt(now).toISOString()).toBe(now.toISOString())
  })

  it('waits for the same morning, the next window day, or the next Tuesday', () => {
    expect(nextPersonalSendAt(at('2026-12-01T12:00:00Z')).toISOString()).toBe('2026-12-01T16:00:00.000Z') // Tue 4am
    expect(nextPersonalSendAt(at('2026-12-01T19:00:00Z')).toISOString()).toBe('2026-12-02T16:00:00.000Z') // Tue 11am
    expect(nextPersonalSendAt(at('2026-12-03T19:00:00Z')).toISOString()).toBe('2026-12-08T16:00:00.000Z') // Thu 11am
    expect(nextPersonalSendAt(at('2026-12-05T20:00:00Z')).toISOString()).toBe('2026-12-08T16:00:00.000Z') // Sat
  })

  it('skips today when asked (cap spent, or the contact already had one)', () => {
    expect(nextPersonalSendAt(at('2026-12-02T16:30:00Z'), { skipToday: true }).toISOString()).toBe('2026-12-03T16:00:00.000Z')
    expect(nextPersonalSendAt(at('2026-12-03T16:30:00Z'), { skipToday: true }).toISOString()).toBe('2026-12-08T16:00:00.000Z')
  })

  it('spreads held steps inside the window, never past its close', () => {
    const t = nextPersonalSendAt(at('2026-12-01T12:00:00Z'), { jitterMs: 45 * 60_000 })
    expect(t.toISOString()).toBe('2026-12-01T16:45:00.000Z')
    const capped = nextPersonalSendAt(at('2026-12-01T12:00:00Z'), { jitterMs: 5 * 3_600_000 })
    expect(inPersonalSendWindow(capped)).toBe(true)
  })

  it('starts the day count at Pacific midnight', () => {
    expect(pacificDayStart(at('2026-12-02T07:30:00Z')).toISOString()).toBe('2026-12-01T08:00:00.000Z')
    expect(pacificDayStart(at('2026-12-02T16:30:00Z')).toISOString()).toBe('2026-12-02T08:00:00.000Z')
  })
})

describe('the daily cap', () => {
  it('defaults to 30 and never goes above 30', () => {
    expect(PERSONAL_DAILY_CAP_DEFAULT).toBe(30)
    expect(normalizeDailyCap(null)).toBe(30)
    expect(normalizeDailyCap('nope')).toBe(30)
    expect(normalizeDailyCap(0)).toBe(30)
    expect(normalizeDailyCap(12)).toBe(12)
    expect(normalizeDailyCap(500)).toBe(30)
  })

  it('counts down and never goes negative', () => {
    expect(personalCapRemaining(0, null)).toBe(30)
    expect(personalCapRemaining(19, 20)).toBe(1)
    expect(personalCapRemaining(20, 20)).toBe(0)
    expect(personalCapRemaining(45, 20)).toBe(0)
  })
})

describe('the outreach From address (fails closed)', () => {
  it('is null when unset or malformed, so personal steps hold', () => {
    expect(outreachFromAddress(undefined)).toBeNull()
    expect(outreachFromAddress('')).toBeNull()
    expect(outreachFromAddress('   ')).toBeNull()
    expect(outreachFromAddress('not a domain')).toBeNull()
  })

  it('takes a bare domain or a full address', () => {
    expect(outreachFromAddress('hi.frequencylocal.com')).toBe('hello@hi.frequencylocal.com')
    expect(outreachFromAddress('Daniel@Hi.FrequencyLocal.com')).toBe('daniel@hi.frequencylocal.com')
  })
})

describe('mode, From name and body', () => {
  it('reads anything unknown as marketing', () => {
    expect(normalizeDripMode('personal')).toBe('personal')
    expect(normalizeDripMode(undefined)).toBe('marketing')
    expect(normalizeDripMode('PERSONAL')).toBe('marketing')
  })

  it('cleans the From name', () => {
    expect(normalizeFromName('  Daniel Tyack ')).toBe('Daniel Tyack')
    expect(normalizeFromName('Daniel <x@y.z>\r\nBcc: a')).toBe('Daniel x@y.z Bcc: a')
    expect(normalizeFromName('   ')).toBeNull()
    expect(normalizeFromName(7)).toBeNull()
  })

  it('ends every personal email with the friendly way out, then the postal line', () => {
    const url = 'https://frequencylocal.com/unsubscribe?s=1&e=sam%40x.test&t=abc'
    const out = personalEmailBody('Hi Sam,\n\nSaw your sound bath.  ', url)
    expect(out.startsWith('Hi Sam,\n\nSaw your sound bath.')).toBe(true)
    expect(out.endsWith(`${personalOptOutLine(url)}\n\n--\n${PLATFORM_POSTAL_LINE}`)).toBe(true)
    expect(personalOptOutLine(url)).toContain('reply "no thanks" or unsubscribe here')
    expect(personalOptOutLine(url)).toContain(url)
    expect(personalOptOutLine(url)).not.toMatch(/UNSUBSCRIBE|spam/)
  })
})

describe('personalEmailGate (LIVE-2991)', () => {
  it('holds when the Space email switch is off, so nobody is stopped for good', () => {
    expect(personalEmailGate({ functionAvailable: true, switchOn: false })).toBe('hold')
  })
  it('stops when the plan has no email at all', () => {
    expect(personalEmailGate({ functionAvailable: false, switchOn: true })).toBe('stop')
  })
  it('sends when both are on', () => {
    expect(personalEmailGate({ functionAvailable: true, switchOn: true })).toBe('send')
  })
})

describe('founderFromLine (LIVE-2992)', () => {
  it('sends founder outreach as Daniel Tyack on the outreach address', () => {
    expect(founderFromLine('hi.frequencylocal.com')).toBe('Daniel Tyack <hello@hi.frequencylocal.com>')
  })
  it('is null when the outreach domain is unset, so callers hold', () => {
    expect(founderFromLine('')).toBeNull()
    expect(founderFromLine(undefined)).toBeNull()
  })
})
