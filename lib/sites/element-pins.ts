// The pinned layer (LIVE-2600 phase 3, ADR-1998 "grid plus pinned layer"). A badge, a sticker or a caption that should sit OVER
// the section instead of in its grid is pinned to one of nine anchors (a corner, an edge's middle or the centre) with a
// percentage offset, so it keeps its place as the section grows or shrinks. Stored beside the grid placements, per device, in
// `websiteLayout[section][device].pins`. Like element-layout.ts this is on the public render path: tiny, pure, CSS only.

export const PIN_ANCHORS = ['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right'] as const
export type PinAnchor = (typeof PIN_ANCHORS)[number]
/** `x` and `y` are percent of the section: inward from the anchored edge, or off the middle on a centred axis (-50 to 50). */
export type ElementPin = { anchor: PinAnchor; x: number; y: number }

const NAME = /^[A-Za-z][A-Za-z0-9_-]{0,40}(?:\.\d{1,3})?$/
const percent = (value: unknown, low: number, high: number) => { const n = Number(value); return Number.isFinite(n) ? Math.min(high, Math.max(low, Math.round(n * 10) / 10)) : 0 }
const centredX = (anchor: PinAnchor) => anchor === 'top' || anchor === 'center' || anchor === 'bottom'
const centredY = (anchor: PinAnchor) => anchor === 'left' || anchor === 'center' || anchor === 'right'

export function cleanElementPin(raw: unknown): ElementPin | null {
  if (!raw || typeof raw !== 'object') return null
  const p = raw as Record<string, unknown>
  if (!(PIN_ANCHORS as readonly unknown[]).includes(p.anchor)) return null
  const anchor = p.anchor as PinAnchor
  return { anchor, x: centredX(anchor) ? percent(p.x, -50, 50) : percent(p.x, 0, 90), y: centredY(anchor) ? percent(p.y, -50, 50) : percent(p.y, 0, 90) }
}

/** Cleans a device's pins: names only, at most 20 per section. */
export function cleanElementPins(raw: unknown): Record<string, ElementPin> | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const pins = Object.entries(raw as Record<string, unknown>).filter(([key]) => NAME.test(key)).slice(0, 20).flatMap(([key, value]) => { const pin = cleanElementPin(value); return pin ? [[key, pin] as const] : [] })
  return pins.length ? Object.fromEntries(pins) : undefined
}

function pinRule(selector: string, { anchor, x, y }: ElementPin): string {
  const horizontal = centredX(anchor) ? `left:calc(50% + ${x}%)` : anchor.endsWith('right') ? `right:${x}%` : `left:${x}%`
  const vertical = centredY(anchor) ? `top:calc(50% + ${y}%)` : anchor.startsWith('bottom') ? `bottom:${y}%` : `top:${y}%`
  const shift = centredX(anchor) && centredY(anchor) ? 'translate(-50%,-50%)' : centredX(anchor) ? 'translateX(-50%)' : centredY(anchor) ? 'translateY(-50%)' : 'none'
  return `${selector}{position:absolute;${horizontal};${vertical};transform:${shift};z-index:2;margin:0;max-width:calc(100% - ${Math.abs(x)}%);grid-column:auto;grid-row:auto}`
}

/** One device's pins inside one section. The section becomes the positioning box. Empty when nothing is pinned. */
function pinCss(scope: string, pins: Record<string, unknown> | undefined): string {
  const clean = cleanElementPins(pins)
  if (!clean) return ''
  return `${scope}{position:relative}` + Object.entries(clean).map(([key, pin]) => pinRule(`${scope} [data-el="${key}"]`, pin)).join('')
}

type DevicePins = { pins?: Record<string, unknown> }
/** Pins for a whole section, per device, on the same breakpoints as the grid placements. Tablet inherits desktop; phone pins only
 *  where a phone pin was set, so a badge never lands on top of a stacked phone layout by surprise. */
export function sectionPinCss(scope: string, layout: { desktop?: DevicePins; tablet?: DevicePins; phone?: DevicePins }): string {
  const desktop = pinCss(scope, layout.desktop?.pins)
  const tablet = pinCss(scope, layout.tablet?.pins)
  const phone = pinCss(scope, layout.phone?.pins)
  return `${desktop ? `@media(min-width:601px){${desktop}}` : ''}${tablet ? `@media(min-width:601px) and (max-width:1024px){${tablet}}` : ''}${phone ? `@media(max-width:600px){${phone}}` : ''}`
}
