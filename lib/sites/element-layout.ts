// Named element layout (the editor's "every element moves" engine, ADR on the grid plus pinned layer ruling of 2026-11-30).
//
// A block marks the elements an author may place with `data-el="<field>"`, named after the content field the element shows
// (`title`, `lead`, `primaryLabel`, `rows.2`). The block's layout root carries `data-el-root`, and pure layout wrappers between the
// root and its elements carry `data-el-group`. When a section has a named placement for a device, its layout root becomes a
// 12-column grid, its groups open (`display: contents`) so every named element is a grid item, and each placed element takes its
// column, span, row and row span. A section with no named placement renders byte for byte as before.
//
// Names replace the older DOM index paths (`0.1.2`): an optional element that is absent, or a theme that draws the block with a
// different tree, no longer moves a placement onto the wrong element. This module is on the public render path, so it stays tiny,
// pure and free of editor code.

/** `lift` is space kept under the element, in pixels: in a section that draws its content at the bottom, it raises the element above
 *  the rest without moving them (LIVE-2625). */
export type ElementPlacement = { column: number; span: number; row: number; rowSpan?: number; height?: number; lift?: number }
/**
 * Where the opened grid's rows sit when the layout root is taller than its content (a hero that fills the screen and draws its
 * copy at the bottom). Read from where the content sat before the first move, so opening the grid never lifts it (LIVE-2623).
 */
export type ElementAlign = 'start' | 'center' | 'end'
export const cleanElementAlign = (value: unknown): ElementAlign | undefined => value === 'start' || value === 'center' || value === 'end' ? value : undefined

/** A field name, optionally with a list index: `title`, `primaryLabel`, `rows.2`. Never starts with a digit, so it can't be a DOM path. */
const ELEMENT_NAME = /^[A-Za-z][A-Za-z0-9_-]{0,40}(?:\.\d{1,3})?$/
export const isElementName = (key: string): boolean => ELEMENT_NAME.test(key)
/** The older DOM index path keys, kept readable until every section is migrated to names. */
const ELEMENT_PATH = /^\d+(?:\.\d+){0,10}$/
export const isElementPath = (key: string): boolean => ELEMENT_PATH.test(key)

/** Gaps the opened grid uses, shared by the public sheet and the editor's live preview so a drop lands where it was drawn. */
export const ELEMENT_GRID_COLUMN_GAP = 'clamp(12px,2vw,24px)'
export const ELEMENT_GRID_ROW_GAP = '16px'

const clamp = (value: unknown, low: number, high: number, fallback: number) => {
  const n = Number(value)
  return Number.isFinite(n) ? Math.min(high, Math.max(low, Math.round(n))) : fallback
}

/** One placement, clamped to the grid: 12 columns, 100 rows, a height from 40 to 1600 pixels. */
export function cleanElementPlacement(raw: unknown): ElementPlacement | null {
  if (!raw || typeof raw !== 'object') return null
  const p = raw as Record<string, unknown>
  if (!(['column', 'span', 'row'] as const).every((k) => typeof p[k] === 'number' && Number.isFinite(p[k]))) return null
  const column = clamp(p.column, 1, 12, 1)
  const placement: ElementPlacement = { column, span: clamp(p.span, 1, 13 - column, 1), row: clamp(p.row, 1, 100, 1) }
  if (typeof p.rowSpan === 'number' && Number.isFinite(p.rowSpan) && Math.round(p.rowSpan) > 1) placement.rowSpan = clamp(p.rowSpan, 1, 100, 1)
  if (typeof p.height === 'number' && Number.isFinite(p.height)) placement.height = clamp(p.height, 40, 1600, 40)
  if (typeof p.lift === 'number' && Number.isFinite(p.lift) && Math.round(p.lift) > 0) placement.lift = clamp(p.lift, 1, 1600, 1)
  return placement
}

/**
 * The sheet for one device's named placements inside one section. `scope` is the section's selector (the caller doubles its
 * class so these rules beat the block's own sheet). Empty when the device has no named placement, so an untouched section
 * gains nothing.
 */
export function namedPlacementCss(scope: string, placements: Record<string, unknown> | undefined, align?: unknown): string {
  const entries = Object.entries(placements ?? {})
    .filter(([key]) => isElementName(key))
    .map(([key, raw]) => [key, cleanElementPlacement(raw)] as const)
    .filter((entry): entry is readonly [string, ElementPlacement] => entry[1] !== null)
  if (entries.length === 0) return ''
  const root = `${scope} [data-el-root]`
  let css = `${root}{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));grid-auto-rows:auto;column-gap:${ELEMENT_GRID_COLUMN_GAP};row-gap:${ELEMENT_GRID_ROW_GAP};align-items:start;align-content:${cleanElementAlign(align) ?? 'start'}}`
  css += `${root} [data-el-group]:not([data-el] [data-el-group]){display:contents}`
  // The unplaced default stays at the root's own weight (LIVE-2620): a group's child written as `[data-el-group]>*` outranked
  // `[data-el="title"]`, so every placed element inside a copy column drew full width on its own row after the drop.
  css += `${root}>*,${root} :where([data-el-group])>*{grid-column:1/-1;grid-row:auto}`
  for (const [key, p] of entries) {
    const selector = `${scope} [data-el="${key}"]`
    const rows = p.rowSpan && p.rowSpan > 1 ? `${p.row}/span ${p.rowSpan}` : String(p.row)
    css += `${selector}{grid-column:${p.column}/span ${p.span};grid-row:${rows}${p.height ? `;height:${p.height}px;min-height:0` : ''}${p.lift ? `;margin-bottom:${p.lift}px` : ''}}`
    if (p.height) {
      // Text never clips: its height is a floor. Media fills the frame it was given.
      css += `${selector}:is(p,h1,h2,h3,h4,h5,h6,li,blockquote,a),${selector}:has(p,h1,h2,h3,h4,h5,h6,li,blockquote),${selector}:not(img,video,picture):not(:has(img,video,picture)){height:auto;min-height:${p.height}px}`
      css += `${selector}>img,${selector}>picture,${selector}>picture>img,${selector}:is(img,video){height:100%;width:100%;object-fit:cover}`
    }
  }
  return css
}

/** Named placements for a whole section, per device: desktop holds from 601 up, tablet and phone only where they were set. */
type DevicePlacements = { placements?: Record<string, unknown>; elementAlign?: unknown }
export function sectionNamedPlacementCss(scope: string, layout: { desktop?: DevicePlacements; tablet?: DevicePlacements; phone?: DevicePlacements }): string {
  const base = layout.desktop?.elementAlign
  const desktop = namedPlacementCss(scope, layout.desktop?.placements, base)
  const tablet = namedPlacementCss(scope, layout.tablet?.placements, layout.tablet?.elementAlign ?? base)
  const phone = namedPlacementCss(scope, layout.phone?.placements, layout.phone?.elementAlign ?? base)
  return `${desktop ? `@media(min-width:601px){${desktop}}` : ''}${tablet ? `@media(min-width:601px) and (max-width:1024px){${tablet}}` : ''}${phone ? `@media(max-width:600px){${phone}}` : ''}`
}
