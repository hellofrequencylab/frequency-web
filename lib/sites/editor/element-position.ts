// The Position and size panel (LIVE-2600 phase 2, ADR-1998): the numbers behind a drag, for the one element the owner picked on
// the canvas or in Layers. Pure: the inspector reads a box from the section's placements for this device and writes the next
// placements back through the same section display the canvas drag writes, so the panel and a drag never disagree.
import { cleanElementPlacement, isElementName, type ElementPlacement } from '@/lib/sites/element-layout'
import { cleanElementPins, type ElementPin } from '@/lib/sites/element-pins'
import { placeElementWithoutOverlap } from './layout'
import type { SectionDisplay } from './state'

export type ElementBoxField = 'column' | 'span' | 'row' | 'rowSpan' | 'height'

/** The element's placement on this device, or null while the section has none yet (the first drag measures the whole section). */
export function elementBox(display: SectionDisplay, name: string): ElementPlacement | null {
  const placements = display.placements ?? {}
  if (!Object.keys(placements).some(isElementName)) return null
  const own = cleanElementPlacement(placements[name])
  if (own) return own
  // A named sibling is placed but this one is not (it was absent when the section was measured): it starts full width on the
  // first free row, which is where the opened grid draws it today.
  const last = Object.entries(placements).filter(([key]) => isElementName(key)).map(([, raw]) => cleanElementPlacement(raw)).reduce((end, p) => p ? Math.max(end, p.row + (p.rowSpan ?? 1)) : end, 1)
  return { column: 1, span: 12, row: Math.min(100, last) }
}

/** One field changed in the panel. Clamped to the grid, and siblings it lands on move down a row, as a drop does. Null = no change. */
export function setElementBox(display: SectionDisplay, name: string, field: ElementBoxField, value: number | undefined): SectionDisplay | null {
  const current = elementBox(display, name)
  if (!current || !isElementName(name)) return null
  const raw: Record<string, unknown> = { ...current }
  if (value === undefined) delete raw[field]
  else raw[field] = value
  // Moving the column keeps the span inside the grid; widening keeps the column.
  if (field === 'column' && typeof value === 'number') raw.span = Math.min(current.span, 13 - Math.max(1, Math.min(12, Math.round(value))))
  const next = cleanElementPlacement(raw)
  if (!next || JSON.stringify(next) === JSON.stringify(current)) return null
  const placements = Object.fromEntries(Object.entries(display.placements ?? {}).map(([key, p]) => [key, p as ElementPlacement]))
  return { ...display, placements: placeElementWithoutOverlap(placements, name, next) }
}

/** Pins the element over the section at an anchor (the pinned layer, LIVE-2600 phase 3), or puts it back in the grid (null). */
export function setElementPin(display: SectionDisplay, name: string, pin: ElementPin | null): SectionDisplay {
  const pins = { ...(display.pins ?? {}) }
  const clean = pin && isElementName(name) ? cleanElementPins({ [name]: pin })?.[name] : undefined
  if (clean) pins[name] = clean
  else delete pins[name]
  const { pins: _old, ...rest } = display
  return Object.keys(pins).length ? { ...rest, pins } : rest
}
