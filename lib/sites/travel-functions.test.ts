import { describe, expect, it } from 'vitest'
import { travelBlocks } from '@/components/page-editor/blocks/travel'
import { TRAVEL_FUNCTIONS, TRAVEL_SPACE_TABS, TRAVEL_SPOTLIGHT_DOOR_ORDER, travelFunctionsFor, travelSectionFunction } from './travel-functions'

// LIVE-3231: one function list names every surface a Travel function shows up on, and each website block it names is a real
// block of the family, in a layout the block offers.

const layouts = (type: string): string[] => ((travelBlocks[type].fields as { variant?: { options?: { value: string }[] } }).variant?.options ?? []).map((o) => o.value)

describe('the Travel functions', () => {
  it('names each function once, with real blocks, a Space tab and no em dash', () => {
    expect(new Set(TRAVEL_FUNCTIONS.map((f) => f.id)).size).toBe(TRAVEL_FUNCTIONS.length)
    for (const f of TRAVEL_FUNCTIONS) {
      expect(f.site.length, f.id).toBeGreaterThan(0)
      for (const entry of f.site) {
        const [type, variant] = entry.split(':')
        expect(travelBlocks, `${f.id} draws ${type}`).toHaveProperty(type)
        if (variant) expect(layouts(type), `${f.id} draws ${entry}`).toContain(variant)
      }
      expect(f.space, f.id).not.toBe('')
      expect(`${f.label} ${f.door ?? ''} ${f.why ?? ''}`, f.id).not.toMatch(/—/)
    }
  })

  it('gives each website block to at most one function, and says "What\'s happening"', () => {
    const entries = TRAVEL_FUNCTIONS.flatMap((f) => f.site)
    expect(new Set(entries).size).toBe(entries.length)
    expect(TRAVEL_SPACE_TABS[0]).toBe("What's happening")
    expect(JSON.stringify([TRAVEL_FUNCTIONS, TRAVEL_SPACE_TABS])).not.toMatch(/What's On/i)
  })

  it('orders the Spotlight doors by functions that have a door', () => {
    for (const id of TRAVEL_SPOTLIGHT_DOOR_ORDER) {
      const f = TRAVEL_FUNCTIONS.find((x) => x.id === id)
      expect(f, id).toBeDefined()
      expect(f!.door, id).toBeTruthy()
    }
  })

  it('keeps a function only with its rows, and a switched one only with its switch too', () => {
    const none = travelFunctionsFor(() => false, () => false).map((f) => f.id)
    expect(none).toEqual(TRAVEL_FUNCTIONS.filter((f) => f.on === 'always' && f.needs === null).map((f) => f.id))
    expect(none).not.toContain('hosts')
    const rowsOnly = travelFunctionsFor(() => false, () => true).map((f) => f.id)
    expect(rowsOnly).toEqual(TRAVEL_FUNCTIONS.filter((f) => f.on === 'always').map((f) => f.id))
    const switchOnly = travelFunctionsFor(() => true, (need) => need === 'plans').map((f) => f.id)
    expect(switchOnly).toContain('alumni')
    expect(switchOnly).not.toContain('shop')
    expect(travelFunctionsFor(() => true, () => true)).toHaveLength(TRAVEL_FUNCTIONS.length)
  })

  it('reads a block back to its function, by layout where a function names one', () => {
    expect(travelSectionFunction('TravelTrips')).toBe('trips')
    expect(travelSectionFunction('TravelRooms')).toBe('rooms')
    expect(travelSectionFunction('TravelRooms', 'tiers')).toBe('rooms')
    expect(travelSectionFunction('TravelRooms', 'deposit')).toBe('deposit')
    expect(travelSectionFunction('TravelHero')).toBeUndefined()
  })
})
