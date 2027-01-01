import { describe, it, expect } from 'vitest'
import { bocYearNudge } from './boc-year-nudge'

// The Today card for the course push (owner 2026-12-16): a Space owner without a Founding Year sees it until the end of
// March 31 in Pacific, and never after, never on Collective, never once the Year is held.
const DEC = Date.parse('2026-12-20T18:00:00Z')
const space = { slug: 'shearkarma', plan: 'free' }

describe('bocYearNudge', () => {
  it('names the date, the Year price and the course price in December', () => {
    const card = bocYearNudge(space, false, DEC)
    expect(card?.title).toBe('Join before February 4 for the live course')
    expect(card?.body).toContain('$441')
    expect(card?.body).toContain('$398')
    expect(card?.href).toBe('/spaces/shearkarma/settings/billing?plan=business&period=year')
  })

  it('switches the promise at midnight Pacific before the first session', () => {
    const cutoff = Date.parse('2027-02-04T08:00:00Z')
    expect(bocYearNudge(space, false, cutoff - 1)?.title).toContain('before February 4')
    expect(bocYearNudge(space, false, cutoff)?.body).toContain('recordings and a seat in the next live run')
  })

  it('still shows on the last evening of March 31 in Pacific, and is gone at midnight', () => {
    expect(bocYearNudge(space, false, Date.parse('2027-04-01T06:59:00Z'))).not.toBeNull()
    expect(bocYearNudge(space, false, Date.parse('2027-04-01T07:00:00Z'))).toBeNull()
  })

  it('stays away from a Space that holds a Founding Year or a Collective plan', () => {
    expect(bocYearNudge(space, true, DEC)).toBeNull()
    expect(bocYearNudge({ slug: 'x', plan: 'collective' }, false, DEC)).toBeNull()
    expect(bocYearNudge({ slug: 'x', plan: 'nonprofit_collective' }, false, DEC)).toBeNull()
    expect(bocYearNudge({ slug: 'x', plan: 'network' }, false, DEC)).toBeNull()
  })
})
