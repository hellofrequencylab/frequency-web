import { describe, expect, it } from 'vitest'
import { BETA_ENDS_LABEL } from './beta-notices'
import { BETA_PHASES, FOUNDING_MEMBER_COPY, LAUNCH_ON, betaPhaseOn, newSpacePlanLine, openSpaceLine, opensInHostsBeta, pacificDay } from './launch-dates'
import { doorMicrocopy } from '@/lib/marketing/funnel-config'
import { FOUNDER_BADGE_ENDS_LABEL } from '@/lib/pricing/beta'

describe('launch campaign dates', () => {
  it('the official launch follows the beta ending March 31, 2027', () => {
    expect(FOUNDING_MEMBER_COPY.endsOn).toBe('2027-03-31')
    expect(LAUNCH_ON).toBe('2027-04-01')
    expect(betaPhaseOn('2027-03-31')?.name).toBe('Creator Beta')
  })
  it('the beta and founder badge labels read the one contract', () => {
    expect(BETA_ENDS_LABEL).toBe('March 31')
    expect(FOUNDER_BADGE_ENDS_LABEL).toBe(BETA_ENDS_LABEL)
  })
  it('the recognition line names Founding Member and has no dashes', () => {
    expect(FOUNDING_MEMBER_COPY.line).toContain('Founding Member')
    expect(FOUNDING_MEMBER_COPY.line).not.toMatch(/[–—]/)
  })
  it('three beta phases close intake on Nov 30, Dec 31 and Mar 31, and the last is the one beta end', () => {
    expect(BETA_PHASES.map((p) => p.endsOn)).toEqual(['2026-11-30', '2026-12-31', '2027-03-31'])
    expect(BETA_PHASES[2].endsOn).toBe(FOUNDING_MEMBER_COPY.endsOn)
    expect(BETA_PHASES[2].endsLabel).toBe(BETA_ENDS_LABEL)
  })
  it('names the phase open on a date and none once the beta is over', () => {
    expect(betaPhaseOn('2026-11-17')?.id).toBe('early')
    expect(betaPhaseOn('2026-11-30')?.id).toBe('early')
    expect(betaPhaseOn('2026-12-08')?.id).toBe('hosts')
    expect(betaPhaseOn('2027-01-01')?.id).toBe('public')
    expect(betaPhaseOn('2027-04-01')).toBeNull()
  })
  it('phase copy has no dashes', () => {
    for (const p of BETA_PHASES) expect(`${p.name} ${p.focus} ${p.endsLabel}`).not.toMatch(/[–—]/)
  })
})

describe('the Creator Beta tag window (LIVE-2646)', () => {
  it('reads the Pacific day, not the UTC one', () => {
    expect(pacificDay(new Date('2026-12-01T07:59:00Z'))).toBe('2026-11-30')
    expect(pacificDay(new Date('2026-12-01T08:00:00Z'))).toBe('2026-12-01')
  })
  it('counts December, Pacific, and nothing else', () => {
    expect(opensInHostsBeta(new Date('2026-12-01T07:59:00Z'))).toBe(false)
    expect(opensInHostsBeta(new Date('2026-12-01T08:00:00Z'))).toBe(true)
    expect(opensInHostsBeta(new Date('2027-01-01T07:59:00Z'))).toBe(true)
    expect(opensInHostsBeta(new Date('2027-01-01T08:00:00Z'))).toBe(false)
  })
})

// LIVE-3812 (owner ruling 2026-12-14, "Support only, Spaces stay free"): opening a Space is free before and after
// the beta, and Crew is never named as its price.
describe('the open-a-Space line (LIVE-2903, LIVE-3812)', () => {
  const during = new Date('2026-12-15T12:00:00Z')
  const after = new Date('2027-04-01T12:00:00Z')
  it('says a Space is free, beta or not, and never names Crew as its price', () => {
    for (const at of [during, after]) {
      expect(openSpaceLine(at)).toBe('Open a Space free. Business is there when you start selling.')
      expect(openSpaceLine(at)).not.toMatch(/Crew/)
      expect(newSpacePlanLine(at)).toBe('Always free')
    }
  })
  it('the door microcopy reads the line, and a door of its own wins', () => {
    expect(doorMicrocopy(undefined, after)).toBe(`Free to join. ${openSpaceLine(after)}`)
    expect(doorMicrocopy('A door of its own.', after)).toBe('A door of its own.')
  })
})
