import { describe, expect, it } from 'vitest'
import { comingUpWhen, emailAppHref, emailAppTabOf, emailNeedsCount, emailTabHref, needsLine, spaceInitial } from './email-app-core'

describe('email app core (EMAIL-190)', () => {
  it('addresses each place, Home at the root', () => {
    expect(emailAppHref('hq')).toBe('/spaces/hq/email')
    expect(emailAppHref('hq', 'results')).toBe('/spaces/hq/email/results')
  })
  it('lights the place a path is in, Home for anything else', () => {
    expect(emailAppTabOf('/spaces/hq/email')).toBe('home')
    expect(emailAppTabOf('/spaces/hq/email/sequences/abc')).toBe('sequences')
    expect(emailAppTabOf('/spaces/hq/email/nope')).toBe('home')
  })
  it('sends a place not built yet to its old page', () => {
    expect(emailTabHref('hq', 'home')).toBe('/spaces/hq/email')
    expect(emailTabHref('hq', 'emails')).toBe('/spaces/hq/settings/email?view=emails')
    expect(emailTabHref('hq', 'sequences')).toBe('/spaces/hq/settings/automation')
  })
  it('counts what needs the owner and says it plainly', () => {
    expect(emailNeedsCount({ waiting: 0, failed: null })).toBe(0)
    expect(emailNeedsCount({ waiting: 3, failed: { id: 'x' } })).toBe(2)
    expect(needsLine(0)).toBe('Nothing needs you')
    expect(needsLine(1)).toBe('1 needs you')
    expect(needsLine(3)).toBe('3 need you')
    expect(spaceInitial(' cedar ')).toBe('C')
  })
  it('words a coming-up time like the canvas', () => {
    const now = Date.parse('2027-01-04T12:00:00Z')
    expect(comingUpWhen('2027-01-05T16:00:00Z', 'UTC', now)).toBe('Tue 4:00 PM')
    expect(comingUpWhen('2027-01-05T16:00:00Z', 'UTC', now, true)).toBe('Tue 4 PM')
    expect(comingUpWhen('2027-01-20T16:00:00Z', 'UTC', now)).toBe('Jan 20 4:00 PM')
  })
})
