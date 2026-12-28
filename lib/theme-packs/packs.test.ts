import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { THEME_ELEMENT_PACKS, PLATFORM_PACKS, elementPackFor, packTokenCss, presetsFor, swapPackItems, packChangeLine } from './packs'
import { INFOGRAPHIC_KINDS } from '@/lib/infographics/envelope'
import { config } from '@/lib/page-editor/config'
import { infographicsCss } from '@/components/sites/infographics-css'

// ADR-1739 L1: every theme ships an element pack shaped like the package's theme-pack.json, Frequency registers as a
// platform pack, every pack item names a fallback, and a theme switch swaps theme-only pieces and lists them.

const defaults = (type: string) => {
  const c = config.components[type]
  return c ? { props: { ...(c.defaultProps ?? {}) }, keys: Object.keys(c.fields ?? {}) } : null
}

describe('element packs', () => {
  it('ships Default, Bold and Wildheart, and Frequency as the package platform pack verbatim', () => {
    expect(Object.keys(THEME_ELEMENT_PACKS).sort()).toEqual(['bold', 'frequency', 'wildheart'])
    const pkg = JSON.parse(readFileSync('design_handoff/frequency/design_handoff_element_library/assets/infographics/theme-pack.json', 'utf8'))
    expect(PLATFORM_PACKS[0]).toEqual(pkg)
    expect(elementPackFor('network')).toBeNull()
  })

  it('names a fallback on every item, and every block fallback is a real block', () => {
    for (const pack of [...Object.values(THEME_ELEMENT_PACKS), ...PLATFORM_PACKS]) {
      for (const item of pack.pack) {
        expect('fallback' in item, `${pack.theme}.${item.id}`).toBe(true)
        if (item.block) expect(config.components[item.block], item.block).toBeDefined()
        if (item.block && item.fallback) expect(config.components[item.fallback], item.fallback).toBeDefined()
      }
    }
  })

  it('offers a layout for every infographic kind and presets made of real blocks', () => {
    for (const pack of Object.values(THEME_ELEMENT_PACKS)) for (const kind of INFOGRAPHIC_KINDS) expect(pack.variants[kind]?.length, `${pack.theme} ${kind}`).toBeGreaterThan(0)
    const presets = presetsFor('wildheart')
    expect(presets.map((p) => p.id)).toEqual(['year-in-numbers', 'three-steps', 'event-schedule', 'fundraiser-goal'])
    for (const p of presets) for (const t of p.types) expect(config.components[t], t).toBeDefined()
  })

  it('fills the infographic series roles from the theme pack, and leaves a theme with none on the defaults', () => {
    expect(packTokenCss('wildheart')).toBe('.ig-fig{--ig-s1:var(--c-accent);--ig-s2:#CC8B74;--ig-s3:#A3AEDC;--ig-s4:#9DBA86;--ig-s5:#D8B35E;--ig-fill:linear-gradient(120deg,#A3AEDC,var(--c-accent) 55%,#CC8B74)}')
    expect(infographicsCss('Wildheart')).toContain('--ig-s1:var(--c-accent)')
    expect(packTokenCss('network')).toBe('')
  })

  it('swaps a Wildheart piece to its fallback on a switch to Bold, keeps what has none, and lists both', () => {
    const doc = { root: { props: {} }, content: [
      { type: 'WildheartOrnament', props: { id: 'a', variant: 'moons', tone: 'none' } },
      { type: 'WildheartSkyMap', props: { id: 'b' } },
      { type: 'InfographicStats', props: { id: 'c', items: [] } },
    ] }
    const { doc: next, changes } = swapPackItems(doc, 'bold', defaults)
    expect(next.content.map((b) => (b as { type: string }).type)).toEqual(['Divider', 'WildheartSkyMap', 'InfographicStats'])
    expect((next.content[0] as { props: Record<string, unknown> }).props).toMatchObject({ id: 'a', style: 'hairline', tone: 'none' })
    expect(changes).toEqual([{ type: 'WildheartOrnament', owner: 'Wildheart', fallback: 'Divider' }, { type: 'WildheartSkyMap', owner: 'Wildheart', fallback: null }])
    expect(packChangeLine(changes, (t) => config.components[t]?.label ?? t)).toMatch(/^2 Wildheart pieces changed: Ornament .* became Divider; .* stays as it is$/)
    // Staying on (or switching back to) Wildheart keeps its own pieces.
    expect(swapPackItems(doc, 'wildheart', defaults).changes).toEqual([])
  })
})
