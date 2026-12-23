import { afterEach, describe, expect, it } from 'vitest'
import { controlClock, DAY, HOUR, type ControlledClock } from './clock'

let clock: ControlledClock | undefined
afterEach(() => clock?.restore())

describe('controlled clock', () => {
  it('holds still until it is moved', async () => {
    clock = controlClock('2027-03-01T10:00:00Z')
    const before = Date.now()
    await new Promise((r) => setTimeout(r, 15))
    expect(Date.now()).toBe(before)
    clock.advance(HOUR)
    expect(clock.iso()).toBe('2027-03-01T11:00:00.000Z')
    clock.set('2027-03-02T11:00:00Z')
    expect(Date.now() - before).toBe(DAY + HOUR)
  })

  it('refuses a bad date and a backwards advance', () => {
    expect(() => controlClock('not a date')).toThrow(/not a date/)
    clock = controlClock('2027-03-01T10:00:00Z')
    expect(() => clock!.advance(-1)).toThrow(/forward/)
    expect(() => clock!.advance(Number.NaN)).toThrow(/forward/)
  })

  it('gives real time back', () => {
    controlClock('2001-01-01T00:00:00Z').restore()
    expect(new Date().getUTCFullYear()).toBeGreaterThan(2020)
  })
})
