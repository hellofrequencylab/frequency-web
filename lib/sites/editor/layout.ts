import type { Device, SectionDisplay } from './state'
import type { Data } from '@/lib/page-editor/types'
import { isElementName, isElementPath } from '@/lib/sites/element-layout'

export const EDITABLE_GRIDS = '.mw-story,.mw-hero-inner,.mw-head,.mw-grid,.mw-photos,.mw-lists,.mw-closing,.hs-split,.hs-hero-grid,.hs-steps,.hs-facts,.hs-stats-grid,.hs-cards,.hs-band-grid,.grid'

export function sectionDeviceLayout(doc: Data, id: string, device: Device): SectionDisplay {
  const entry = doc.root.props?.websiteLayout?.[id] ?? {}
  return { ...entry.desktop, ...(device === 'desktop' ? {} : entry[device]), ...(device === 'phone' ? { placements: entry.phone?.placements ?? {}, pins: entry.phone?.pins, ...(typeof entry.desktop?.columns === 'number' ? { columns: entry.phone?.columns ?? 1 } : {}) } : {}) }
}
export function safeDataAttributes(value: string | undefined): Record<string, string> {
  const attributes: Record<string, string> = {}
  for (const token of (value ?? '').split(/\s+/)) {
    const match = /^(data-[a-z0-9-]+)=(.{0,200})$/.exec(token)
    if (match) attributes[match[1]] = match[2]
  }
  return attributes
}

// The handoff names the theme spacing scale without prescribing numeric steps.
export const SECTION_SPACING_STEPS = [0, 4, 8, 12, 16, 24, 32, 48, 64, 96, 128, 160] as const
export function snapSectionSpacing(value: number): number {
  return SECTION_SPACING_STEPS.reduce<number>((nearest, step) => Math.abs(step - value) < Math.abs(nearest - value) ? step : nearest, 0)
}
export function sectionLayoutPreset(props: Record<string, unknown>, display: SectionDisplay, preset: 'left' | 'right' | 'stacked') {
  return { props: { ...props, mediaSide: preset === 'right' ? 'right' : 'left' }, display: { ...display, columns: preset === 'stacked' ? 1 : 2, placements: {} } }
}

type ElementPlacement = NonNullable<SectionDisplay['placements']>[string]
export function dragElementPlacement(initial: ElementPlacement, deltaX: number, deltaY: number, columnStep: number, rowStep: number, resize: boolean, initialHeight: number): ElementPlacement {
  const dx = Number.isFinite(deltaX) ? Math.round(deltaX / Math.max(1, columnStep)) : 0
  const dy = Number.isFinite(deltaY) ? deltaY : 0
  if (resize) return { ...initial, span: Math.min(13 - initial.column, Math.max(1, initial.span + dx)), ...(Math.abs(dy) >= 4 || initial.height !== undefined ? { height: Math.min(1600, Math.max(40, Math.round(initialHeight + dy))) } : {}) }
  // A wide element still moves sideways (LIVE-2624): it gives up columns on the far side, down to half the grid, instead of
  // refusing to budge because it already spans the row.
  const column = Math.min(13 - Math.min(initial.span, 6), Math.max(1, initial.column + dx))
  return { ...initial, column, span: Math.min(initial.span, 13 - column), row: Math.min(100, Math.max(1, initial.row + Math.round(dy / Math.max(1, rowStep)))) }
}

/** A drop keeps sibling dimensions; occupied tracks flow into the next available row. */
export function placeElementWithoutOverlap(placements: Record<string, ElementPlacement>, key: string, next: ElementPlacement): Record<string, ElementPlacement> {
  const result = { ...placements, [key]: { ...next } }
  // Named elements share one layout root per section, so every name is a sibling. A DOM path's siblings share its parent path.
  const named = isElementName(key)
  const parent = key.slice(0, key.lastIndexOf('.'))
  const siblings = Object.keys(result).filter((id) => id !== key && (named ? isElementName(id) : !isElementName(id) && id.slice(0, id.lastIndexOf('.')) === parent))
  const rowEnd = (p: ElementPlacement) => p.row + Math.max(1, p.rowSpan ?? 1)
  const overlaps = (a: ElementPlacement, b: ElementPlacement) => a.row < rowEnd(b) && b.row < rowEnd(a) && a.column < b.column + b.span && b.column < a.column + a.span
  for (const id of siblings) {
    if (!overlaps(result[id], result[key])) continue
    const original = result[id]
    // A sibling the drop lands on takes the row the moved element left, when it fits there (LIVE-2624): dragging a heading below
    // the line under it swaps the two instead of pushing the line further down and leaving an empty row behind.
    const vacated = placements[key]?.row
    const fits = (row: number) => !Object.entries(result).some(([other, placement]) => other !== id && (other === key || siblings.includes(other)) && overlaps({ ...original, row }, placement))
    if (vacated !== undefined && vacated !== next.row && vacated !== original.row && fits(vacated)) { result[id] = { ...original, row: vacated }; continue }
    let row = original.row + 1
    while (row <= 100 && Object.entries(result).some(([other, placement]) => other !== id && (other === key || siblings.includes(other)) && overlaps({ ...original, row }, placement))) row++
    if (row > 100) return { ...placements }
    result[id] = { ...original, row }
  }
  return result
}

/**
 * Reads a starting placement for every named element from where it is drawn now, so the first drag never jumps. Rows are the
 * distinct top edges (within `tolerance` pixels); an element spans every row that starts before its bottom edge, so a tall
 * booking card beside a stack of copy keeps its height. `left` and `top` are relative to the grid's content box.
 */
export function measureElementPlacements(items: { key: string; left: number; top: number; width: number; height: number }[], unit: number, gap: number, tolerance = 8): Record<string, ElementPlacement> {
  const starts: number[] = []
  for (const top of items.map((item) => item.top).sort((a, b) => a - b)) if (!starts.length || top - starts[starts.length - 1] > tolerance) starts.push(top)
  const step = Math.max(1, unit)
  const result: Record<string, ElementPlacement> = {}
  for (const item of items) {
    const rowIndex = Math.max(0, starts.findIndex((start) => Math.abs(start - item.top) <= tolerance))
    const bottom = item.top + item.height
    const rowSpan = Math.max(1, starts.filter((start, index) => index >= rowIndex && start < bottom - tolerance).length)
    const column = Math.min(12, Math.max(1, Math.round(item.left / step) + 1))
    // Never narrower than drawn (LIVE-2623): a heading that fills its line would wrap if its span rounded down.
    const span = Math.min(13 - column, Math.max(1, Math.ceil((item.width + gap) / step - 0.02)))
    result[item.key] = { column, span, row: Math.min(100, rowIndex + 1), ...(rowSpan > 1 ? { rowSpan: Math.min(100, rowSpan) } : {}) }
  }
  return result
}

/** DOM placement paths belong to a rendered theme; named placements travel with the content, and other authored settings survive. */
export function resetDocumentPlacements(doc: Data): Data {
  const layout = doc.root.props?.websiteLayout
  if (!layout) return doc
  let changed = false
  const next = Object.fromEntries(Object.entries(layout as Record<string, Partial<Record<Device, SectionDisplay>>>).map(([id, entry]) => [id, !entry || typeof entry !== 'object' ? entry : Object.fromEntries(Object.entries(entry).map(([device, display]) => {
    if (!display || !display.placements || !Object.keys(display.placements).some(isElementPath)) return [device, display]
    changed = true
    const { placements, ...retained } = display
    const kept = Object.fromEntries(Object.entries(placements).filter(([key]) => !isElementPath(key)))
    return [device, Object.keys(kept).length ? { ...retained, placements: kept } : retained]
  }))]))
  return changed ? { ...doc, root: { ...doc.root, props: { ...doc.root.props, websiteLayout: next } } } : doc
}
