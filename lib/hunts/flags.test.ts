import { afterEach, describe, expect, it } from 'vitest'
import { HUNT_EXPANSIONS, HUNT_SWITCH_KEYS, huntSwitchOn } from './flags'
import type { HuntSwitch } from './flags'

const NAMES = Object.keys(HUNT_SWITCH_KEYS) as HuntSwitch[]

afterEach(() => {
  for (const key of Object.values(HUNT_SWITCH_KEYS)) delete process.env[key]
})

describe('Hunt switches', () => {
  it('are all off when nothing is set', () => {
    for (const n of NAMES) expect(huntSwitchOn(n)).toBe(false)
  })

  it('treat blank and unknown spellings as off', () => {
    process.env.HUNTS_ENABLED = ''
    expect(huntSwitchOn('enabled')).toBe(false)
    process.env.HUNTS_ENABLED = 'yes'
    expect(huntSwitchOn('enabled')).toBe(false)
  })

  it('accept 1, true and on', () => {
    for (const v of ['1', 'true', 'ON']) {
      process.env.HUNTS_ENABLED = v
      expect(huntSwitchOn('enabled')).toBe(true)
    }
  })

  it('keep a child off while its parent is off', () => {
    process.env.HUNTS_CLAIMS_ENABLED = '1'
    process.env.HUNTS_REWARDS_ENABLED = '1'
    process.env.HUNTS_AUTHORING_ENABLED = '1'
    process.env.HUNTS_WORKER_ENABLED = '1'
    for (const n of NAMES) expect(huntSwitchOn(n)).toBe(false)
  })

  it('opens the reward rung only through enabled and claims', () => {
    process.env.HUNTS_ENABLED = '1'
    process.env.HUNTS_REWARDS_ENABLED = '1'
    expect(huntSwitchOn('rewards')).toBe(false)
    process.env.HUNTS_CLAIMS_ENABLED = '1'
    expect(huntSwitchOn('rewards')).toBe(true)
  })

  it('opens commerce only through enabled, and independently of claims', () => {
    process.env.HUNTS_COMMERCE_ENABLED = '1'
    expect(huntSwitchOn('commerce')).toBe(false)
    process.env.HUNTS_ENABLED = '1'
    expect(huntSwitchOn('commerce')).toBe(true)
    expect(huntSwitchOn('claims')).toBe(false)
  })

  // FH-048T (owner ruling 2026-11-29: "All seven"): each expansion opens and closes alone.
  describe('expansion switches', () => {
    const PARENT_KEYS: Record<(typeof HUNT_EXPANSIONS)[number], string[]> = {
      teams: ['HUNTS_ENABLED', 'HUNTS_CLAIMS_ENABLED'],
      branches: ['HUNTS_ENABLED', 'HUNTS_CLAIMS_ENABLED'],
      editions: ['HUNTS_ENABLED', 'HUNTS_AUTHORING_ENABLED'],
      partners: ['HUNTS_ENABLED', 'HUNTS_AUTHORING_ENABLED'],
      gifts: ['HUNTS_ENABLED', 'HUNTS_COMMERCE_ENABLED'],
      sponsors: ['HUNTS_ENABLED', 'HUNTS_COMMERCE_ENABLED'],
      passes: ['HUNTS_ENABLED', 'HUNTS_COMMERCE_ENABLED'],
    }

    it('there are seven, each with a variable of its own', () => {
      expect([...HUNT_EXPANSIONS].sort()).toEqual(['branches', 'editions', 'gifts', 'partners', 'passes', 'sponsors', 'teams'])
      expect(new Set(HUNT_EXPANSIONS.map((e) => HUNT_SWITCH_KEYS[e])).size).toBe(7)
      for (const e of HUNT_EXPANSIONS) expect(HUNT_SWITCH_KEYS[e]).toMatch(/^HUNTS_[A-Z]+_ENABLED$/)
    })

    it.each([...HUNT_EXPANSIONS])('%s stays off with every rung above it on, until its own variable is set', (name) => {
      for (const key of PARENT_KEYS[name]) process.env[key] = '1'
      expect(huntSwitchOn(name)).toBe(false)
      process.env[HUNT_SWITCH_KEYS[name]] = '1'
      expect(huntSwitchOn(name)).toBe(true)
      // And it opens nothing else: every other expansion is still off.
      for (const other of HUNT_EXPANSIONS) if (other !== name) expect(huntSwitchOn(other)).toBe(false)
    })

    it.each([...HUNT_EXPANSIONS])('%s set alone opens nothing', (name) => {
      process.env[HUNT_SWITCH_KEYS[name]] = '1'
      for (const n of NAMES) expect(huntSwitchOn(n)).toBe(false)
    })

    it('an expansion goes dark with its parent rung, whatever its own variable says', () => {
      for (const e of HUNT_EXPANSIONS) for (const key of [...PARENT_KEYS[e], HUNT_SWITCH_KEYS[e]]) process.env[key] = '1'
      for (const e of HUNT_EXPANSIONS) expect(huntSwitchOn(e)).toBe(true)
      delete process.env.HUNTS_COMMERCE_ENABLED
      expect((['gifts', 'sponsors', 'passes'] as const).map(huntSwitchOn)).toEqual([false, false, false])
      expect((['teams', 'branches', 'editions', 'partners'] as const).map(huntSwitchOn)).toEqual([true, true, true, true])
    })
  })
})
