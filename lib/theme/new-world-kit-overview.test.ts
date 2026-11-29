import { describe, expect, it } from 'vitest'
import { NEW_WORLD_KIT_NICHES, newWorldKit } from '@/lib/sites/kits/new-world-variants'
import { NEW_WORLD_FUNCTIONS, newWorldSectionFunction } from '@/lib/sites/new-world-functions'
import { KIT_OVERVIEW_FUNCTIONS, kitOverviewKits, kitOverviewPresets, newWorldKitOverview } from './new-world-kit-overview'

describe('the Kit Overview matrix', () => {
  it('draws twelve rows, each one a row of the live function list', () => {
    expect(KIT_OVERVIEW_FUNCTIONS).toHaveLength(12)
    const live = NEW_WORLD_FUNCTIONS.map((f) => f.id)
    for (const id of KIT_OVERVIEW_FUNCTIONS) expect(live).toContain(id)
    expect(newWorldKitOverview('general').rows.map((r) => r.id)).toEqual([...KIT_OVERVIEW_FUNCTIONS])
  })

  it('names the functions the list carries that the screen does not draw', () => {
    expect(newWorldKitOverview('general').undrawn).toEqual(NEW_WORLD_FUNCTIONS.filter((f) => !(KIT_OVERVIEW_FUNCTIONS as readonly string[]).includes(f.id)).map((f) => f.label))
  })

  it('takes each kit\'s off set from the kit itself, for every kit', () => {
    for (const niche of NEW_WORLD_KIT_NICHES) {
      const home = new Set(newWorldKit(niche).pages.find((p) => p.slug === 'home')!.blocks.map((b) => newWorldSectionFunction(b.type)))
      const o = newWorldKitOverview(niche)
      for (const r of o.rows) expect(r.on, `${niche}/${r.id}`).toBe(home.has(r.id))
      expect(o.off).toBe(kitOverviewKits().find((k) => k.niche === niche)!.off)
    }
  })

  it('gives an off row a reason and no surface', () => {
    const o = newWorldKitOverview('hosts')
    const off = o.rows.filter((r) => !r.on)
    expect(off.map((r) => r.id)).toEqual(['booking', 'services', 'plans'])
    expect(off.map((r) => r.reason)).toEqual(['Hosts does not use the Book tool.', 'Hosts does not use the Book tool.', 'Hosts carries no plans.'])
    for (const r of off) expect([r.block, r.door, r.email]).toEqual([null, null, null])
  })

  it('gives an on row its own section, a door and the email the list names', () => {
    const o = newWorldKitOverview(kitOverviewPresets().allOn!)
    expect(o.off).toBe(0)
    for (const r of o.rows) {
      const f = NEW_WORLD_FUNCTIONS.find((x) => x.id === r.id)!
      expect(f.site, r.id).toContain(r.block?.type)
      expect(JSON.stringify(r.block?.props), r.id).not.toContain('{{')
      expect(r.door?.title, r.id).toBeTruthy()
      expect(r.tab).toBe(f.space)
      expect(r.email?.type ?? null, r.id).toBe(f.email)
    }
  })

  it('has a kit for both states of the screen', () => {
    const p = kitOverviewPresets()
    expect(p.allOn).toBe('studios')
    expect(p.someOff).toBe('hosts')
  })

  it('builds the email for the register asked for', () => {
    const night = newWorldKitOverview('studios', 'night').rows.find((r) => r.id === 'booking')!.email!
    const day = newWorldKitOverview('studios', 'day').rows.find((r) => r.id === 'booking')!.email!
    expect(night.subject).toBe(day.subject)
    expect(night.html).not.toBe(day.html)
  })
})
