import { describe, expect, it } from 'vitest'
import { newWorldConformance, newWorldConformanceReport } from './new-world-conformance'

// BLD-214D: the acceptance screen's ten checks, measured live for the register under test.
describe('New World conformance report, the acceptance screen', () => {
  const night = newWorldConformanceReport('night')
  const day = newWorldConformanceReport('day')

  it('numbers the ten checks 01 to 10 in the screen order, on both registers', () => {
    for (const r of [night, day]) {
      expect(r.checks.map((c) => c.no)).toEqual(['01', '02', '03', '04', '05', '06', '07', '08', '09', '10'])
      expect(r.checks[0]!.name).toBe('Contrast')
      expect(r.checks[9]!.name).toBe('Dial change repaints fast')
    }
  })

  it('fails Day contrast on the contract pair that is under 4.5:1 and draws it', () => {
    const c = day.checks[0]!
    expect(c.result).toBe('fail')
    expect(c.specimen).toMatchObject({ fgToken: '--th-muted', bgToken: '--th-bg', fg: '#7C766F', bg: '#F7F6F3' })
    expect(day.headline).toEqual(['One check', 'fails.'])
    expect(day.tone).toBe('danger')
  })

  it('holds Night contrast and says the browser checks are not checked, never passed', () => {
    expect(night.checks[0]!.result).toBe('pass')
    expect(night.checks.filter((c) => c.result === 'skip').map((c) => c.id)).toEqual(['height', 'empty-states', 'reset', 'repaint'])
    expect(night.status).toBe('6 passing, 4 not checked')
    expect(night.exception).toMatch(/^White button labels on Night Tide measure/)
  })

  it('agrees with the live invariants and writes no em dash', () => {
    const live = Object.fromEntries(newWorldConformance().map((r) => [r.id, r.result]))
    for (const c of night.checks.slice(1)) expect(c.result).toBe(live[c.id] === 'ruled' ? 'pass' : live[c.id])
    for (const r of [night, day]) expect(JSON.stringify(r)).not.toMatch(/—|Midnight/)
  })
})
