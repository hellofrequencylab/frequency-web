// Layers per element (LIVE-2678, LIVE-2600 phase 2): the website editor's Layers rail, canvas and inspector point at the same
// element. Every block names its elements after the field they show (`data-el`, lib/sites/element-layout.ts), so one name is
// enough to find the element on the canvas, its row in the rail and its field in the inspector:
//
//   rail row  ──click──▶  canvas element is lit and scrolled into view, inspector scrolls to its field
//   canvas element  ──click──▶  rail row is lit and scrolled into view, inspector scrolls to its field
//
// Editor only: never imported by a public route.

import { isElementName } from '@/lib/sites/element-layout'

/** One named element of a section, as the Layers rail lists it. `depth` counts the named elements it sits inside. */
export type LayerElement = { name: string; label: string; depth: number; kind: 'text' | 'picture' | 'action' }

type FieldLabels = Record<string, { label?: string } | undefined> | undefined

/** A readable name for an element, from the block's field labels: `rows.2` reads "Rows 3", `primaryLabel` "Primary label". */
export function elementLabel(name: string, fields?: FieldLabels): string {
  const [field, index] = name.split('.')
  const base = fields?.[field]?.label ?? field.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase())
  return index === undefined ? base : `${base} ${Number(index) + 1}`
}

/** What the element is, for its icon in the rail: a picture, a button or link, or words. */
export function elementKind(name: string): LayerElement['kind'] {
  const field = name.split('.')[0]
  if (/image|photo|picture|media|video|logo|avatar|gallery|map|sigil|ornament/i.test(field)) return 'picture'
  if (/cta|button|href|link|label$|action/i.test(field)) return 'action'
  return 'text'
}

/** The inspector field an element shows: `title` is the title field, `rows.2` the third row of the rows list. */
export function elementFocus(name: string): { field: string; path: number[] } {
  const [field, index] = name.split('.')
  return index === undefined ? { field, path: [] } : { field, path: [Number(index)] }
}

const CHROME = '.we-micro,.we-section-label,.we-layout-handles,.we-tag,.we-pin,.we-spacing-handle,.we-insert'

/** Every named element a section draws, in reading order, each name once (the first one drawn wins). */
export function sectionElements(section: Element, fields?: FieldLabels): LayerElement[] {
  const seen = new Set<string>()
  const out: LayerElement[] = []
  for (const node of Array.from(section.querySelectorAll('[data-el]'))) {
    const name = node.getAttribute('data-el') ?? ''
    if (!isElementName(name) || seen.has(name) || node.closest(CHROME)) continue
    seen.add(name)
    let depth = 0
    for (let parent = node.parentElement; parent && parent !== section; parent = parent.parentElement) if (parent.hasAttribute('data-el')) depth++
    out.push({ name, label: elementLabel(name, fields), depth, kind: elementKind(name) })
  }
  return out
}

/** The element a section draws under a name, or null. */
export function findElement(section: Element, name: string): HTMLElement | null {
  return Array.from(section.querySelectorAll<HTMLElement>('[data-el]')).find((node) => node.getAttribute('data-el') === name && !node.closest(CHROME)) ?? null
}

/** The innermost named element a click landed in, inside its section; null for the section's own space or its chrome. */
export function elementAt(target: EventTarget | null, section: Element): string | null {
  const start = target as Element | null
  if (!start?.closest) return null
  // A move handle sits inside the element it moves, so it picks that element; the section's own controls pick nothing.
  const chrome = start.closest(CHROME)
  if (chrome && !chrome.closest('[data-el]')) return null
  const node = start.closest('[data-el]')
  const name = node?.getAttribute('data-el') ?? ''
  return node && section.contains(node) && isElementName(name) ? name : null
}

type Item = { type?: unknown; props?: { id?: unknown } & Record<string, unknown> }
const isItem = (value: unknown): value is Item => !!value && typeof value === 'object' && typeof (value as Item).type === 'string' && !!(value as Item).props && typeof (value as Item).props === 'object'

/** The page section (a top-level block) that holds a block, so a block picked inside a column scrolls its section into view. */
export function sectionIdFor(content: readonly unknown[], id: string): string | null {
  const holds = (item: Item): boolean => item.props?.id === id || Object.values(item.props ?? {}).some((value) => Array.isArray(value) && value.some((child) => isItem(child) && holds(child)))
  for (const item of content) if (isItem(item) && holds(item)) return typeof item.props?.id === 'string' ? item.props.id : null
  return null
}

/** Two element lists are the same list (so the rail is not redrawn for nothing). */
export function sameElements(a: readonly LayerElement[], b: readonly LayerElement[]): boolean {
  return a.length === b.length && a.every((el, i) => el.name === b[i].name && el.label === b[i].label && el.depth === b[i].depth)
}
