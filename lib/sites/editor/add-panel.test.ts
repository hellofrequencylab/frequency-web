import { describe, expect, it } from 'vitest'
import { config as pageEditorConfig } from '@/lib/page-editor/config'
import { derivePickerGroups } from '@/components/page-editor/mobile/data-ops'
import { addablePresets, addPanelTabs, infographicRow } from './add-panel'

const tabsFor = (theme: string) => addPanelTabs(pageEditorConfig, derivePickerGroups(pageEditorConfig, undefined, 'website', theme))
const typesIn = (tabs: ReturnType<typeof tabsFor>, tab: string) => tabs.find((t) => t.tab === tab)?.groups.flatMap((g) => g.items.map((i) => i.type)) ?? []

describe('Add panel tabs (ADR-1739 L2)', () => {
  it('sorts the website palette into Sections, Elements, Live data and Infographics, each block once', () => {
    const tabs = tabsFor('Frequency')
    expect(tabs.map((t) => t.tab).slice(0, 4)).toEqual(['Sections', 'Elements', 'Live data', 'Infographics'])
    const all = tabs.flatMap((t) => t.groups.flatMap((g) => g.items.map((i) => i.type)))
    expect(new Set(all).size).toBe(all.length)
    expect(typesIn(tabs, 'Infographics')).toEqual(expect.arrayContaining(['InfographicStats', 'InfographicQuote']))
    expect(typesIn(tabs, 'Infographics')).toHaveLength(16)
    expect(typesIn(tabs, 'Infographics')).toEqual(expect.arrayContaining(['SmartStreakArc', 'SmartWeave']))
  })

  it('shows a theme family only on its own theme, under This theme', () => {
    expect(typesIn(tabsFor('Wildheart'), 'This theme').some((t) => t.startsWith('Wildheart'))).toBe(true)
    expect(tabsFor('Frequency').some((t) => t.groups.some((g) => g.items.some((i) => i.type.startsWith('Wildheart'))))).toBe(false)
  })

  it('names each infographic row and leaves other blocks alone', () => {
    expect(infographicRow('InfographicMeter')).toMatchObject({ label: 'Goal meter', icon: 'goal' })
    expect(infographicRow('Hero')).toBeNull()
  })

  it('offers the ready-made sets whose blocks the palette can add', () => {
    const presets = addablePresets('frequency', tabsFor('Frequency'))
    expect(presets.map((p) => p.id)).toEqual(expect.arrayContaining(['year-in-numbers', 'fundraiser-goal']))
    expect(presets.find((p) => p.id === 'year-in-numbers')?.types).toEqual(['InfographicStats', 'InfographicBar', 'InfographicQuote'])
    expect(addablePresets('frequency', [])).toEqual([])
  })
})
