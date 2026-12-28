import type { Config } from '@/lib/page-editor/types'
import type { FqIconName } from '@/components/frequency/icon'
import { THEME_FAMILY_CATEGORIES } from '@/lib/page-editor/palette-scope'
import { INFOGRAPHIC_KIND_META, kindOfType, type InfographicKind } from '@/lib/infographics/envelope'
import { presetsFor } from '@/lib/theme-packs/packs'
import { SMART_KINDS, smartKindOfType } from '@/lib/infographics/smart'
import { editorBlockMeta } from './block-meta'

// THE ADD PANEL'S TABS (ADR-1739 L2, the Theme Element Library). The website editor's Add tab used to be
// one long list. It now opens on tabs named for what the owner wants to add: Sections, Elements, Live
// data, Infographics, This theme. This is NOT a second registry: every item still comes from the palette
// the registry derives (derivePickerGroups, already scoped to the surface and theme), and the tab is read
// off the item's registry category. Other themes' family blocks never reach here because the palette has
// already dropped them. The Saved tab waits for saved blocks (L5), so it is not offered yet.
// PURE: no React, no editor state.

export type AddTab = 'Sections' | 'Elements' | 'Live data' | 'Infographics' | 'This theme'
const ADD_TABS: readonly AddTab[] = ['Sections', 'Elements', 'Live data', 'Infographics', 'This theme']

type Item = { type: string; label: string; disabled?: boolean; reason?: string }
type Group<T extends Item> = { key: string; title: string; items: T[] }

/** One tab of the Add panel: its registry groups (captions kept) and, on Infographics, the theme's presets. */
export interface AddPanelTab<T extends Item> { tab: AddTab; groups: Group<T>[] }

function tabOf(config: Config, key: string, type: string): AddTab {
  if (key === 'infographics' || key === 'smart') return 'Infographics'
  if (THEME_FAMILY_CATEGORIES.includes(key)) return 'This theme'
  const group = editorBlockMeta(config, type).group
  return group === 'Live' ? 'Live data' : group === 'Content' || group === 'Media' ? 'Elements' : 'Sections'
}

/** The palette's groups sorted into the Add panel's tabs, each block once, in registry order. Inside Sections,
 *  Elements and Live data the captions stay the design's (Sections, Content, Live, Media); Infographics and This
 *  theme keep the registry category's title. Empty tabs drop out, so a theme with no family blocks shows no
 *  "This theme" tab. */
export function addPanelTabs<T extends Item>(config: Config, groups: readonly Group<T>[]): AddPanelTab<T>[] {
  const out = new Map<AddTab, Map<string, Group<T>>>(ADD_TABS.map((tab) => [tab, new Map()]))
  const seen = new Set<string>()
  for (const group of groups) for (const item of group.items) {
    if (seen.has(item.type)) continue
    seen.add(item.type)
    const tab = tabOf(config, group.key, item.type)
    const caption = tab === 'Infographics' || tab === 'This theme' ? { key: group.key, title: group.title } : { key: editorBlockMeta(config, item.type).group, title: editorBlockMeta(config, item.type).group }
    const captions = out.get(tab)!
    if (!captions.has(caption.key)) captions.set(caption.key, { ...caption, items: [] })
    captions.get(caption.key)!.items.push(item)
  }
  return ADD_TABS.filter((tab) => out.get(tab)!.size > 0).map((tab) => ({ tab, groups: [...out.get(tab)!.values()] }))
}

/** What each infographic kind is good for, and its icon, for the Infographics tab's rows (help center table). */
const KIND_ROW: Record<InfographicKind, { icon: FqIconName; line: string }> = {
  stats: { icon: 'chart', line: 'A few headline figures' },
  steps: { icon: 'arrow', line: 'How something works, up to six steps' },
  timeline: { icon: 'clock', line: 'A schedule or a day, top to bottom' },
  comparison: { icon: 'check', line: 'Ways to join, side by side' },
  meter: { icon: 'goal', line: 'Progress toward a goal' },
  bar: { icon: 'chart', line: 'One number per month, week or group' },
  donut: { icon: 'circle', line: 'How a whole splits into parts' },
  iconList: { icon: 'tip', line: 'Short points, each with an icon' },
  pictogram: { icon: 'user', line: 'A count shown as icons' },
  quote: { icon: 'message', line: 'One line someone said' },
}

/** The smart elements' icon by what they read: the calendar or the Circles. */
const SMART_ICON = { weeks: 'streak', months: 'event', circles: 'circle' } as const

/** The Infographics tab's row for a block type, or null for any other block. */
export function infographicRow(type: string): { icon: FqIconName; line: string; label: string } | null {
  const kind = kindOfType(type)
  if (kind) return { ...KIND_ROW[kind], label: INFOGRAPHIC_KIND_META[kind].label }
  const smart = smartKindOfType(type)
  return smart ? { icon: SMART_ICON[SMART_KINDS[smart].binding], line: SMART_KINDS[smart].line, label: SMART_KINDS[smart].label } : null
}

/** The theme's presets that this palette can add whole: every block in it is offered and none is at its cap. */
export function addablePresets<T extends Item>(theme: string | null | undefined, tabs: readonly AddPanelTab<T>[]): { id: string; label: string; types: string[] }[] {
  const offered = new Set(tabs.flatMap((t) => t.groups.flatMap((g) => g.items.filter((i) => !i.disabled).map((i) => i.type))))
  return presetsFor(theme).filter((p) => p.types.length > 0 && p.types.every((type) => offered.has(type)))
}
