// LIVE-3233: the Travel theme has its six Spotlight layouts and its Space page dressing, drawn from the owner's design export:
// the export's Spotlight sheet ported by script, the markup of ui_kits/spotlight/spotlight.js class for class, doors built from
// the Travel feature map in the export's order, no sample rows and no typed price, and the layouts kept out of every member
// Spotlight while the theme is held back.
import { readFileSync, existsSync } from 'node:fs'

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const fail = []
const sheet = read('components/spotlight/travel-kit-layouts-css.ts')
const look = read('components/spotlight/travel-kit-layouts.tsx')
const content = read('lib/spotlight/travel-kit-content.ts')
const page = read('lib/spotlight/travel-space-page.ts')
const layouts = read('lib/spotlight/layouts.ts')
const themed = read('components/spotlight/themed-space-spotlight.tsx')
const style = read('lib/theme/site-style.ts')

// The sheet is the export's, scoped and renamed, never retyped.
for (const rule of ['[data-house-theme="travel"] .sp{background:var(--tv-bg-canvas)', '[data-house-theme="travel"] .sp-door--first{border:0!important;background:var(--tv-action-primary)', '[data-house-theme="travel"] .sp-wall a:first-child{grid-column:1/-1;transform:none}', '[data-house-theme="travel"] .share--tall{width:1080px;height:1920px'])
  if (!sheet.includes(rule)) fail.push(`the Spotlight sheet does not carry the export rule ${rule}`)
if (/#[0-9a-fA-F]{3,8}\b/.test(sheet) || /var\(--(?!tv-)/.test(sheet)) fail.push('the Spotlight sheet holds a raw colour or a token outside --tv-')
// The six looks, in the export's classes.
for (const cls of ['sp tv', 'sp-id', 'sp-id--left', 'sp-doors', 'sp-door', 'sp-door--first', 'sp-wall', 'sp-story', 'sp-story__note', 'sp-cal', 'sp-shop', 'sp-links', 'sp-foot', 'tv-btn tv-btn--lg tv-btn--block'])
  if (!look.includes(cls)) fail.push(`the layouts do not draw the export class ${cls}`)
for (const l of ['card-wall', 'story', 'calendar-first', 'shop-front', 'profile']) if (!look.includes(`case '${l}'`)) fail.push(`look ${l} is not drawn`)
if (!look.includes('Next dates coming soon')) fail.push('an empty Space does not say the next dates are coming')
// Doors from the feature map, in the export's order; nothing invented.
if (!/TRAVEL_SPOTLIGHT_DOOR_ORDER\.flatMap/.test(content) || !/travelFunctionsFor\(switchedOn, has\)/.test(content)) fail.push('the doors are not built from the Travel feature map in its door order')
for (const src of [code(look), code(content), code(page)]) if (/sample/i.test(src) || /\$\d/.test(src)) fail.push('a Spotlight file draws a sample part or a typed price')
// Registered, and held back.
if (!/travel: LAYOUT_BLURBS\.map/.test(layouts) || !/travel: 'travel'/.test(layouts)) fail.push('the Travel layouts are not registered')
// LIVE-4911 (owner 2026-12-27) opened the Travel layouts to member Spotlights, drawn from the member's own parts, so the
// old "Space only" check now asks that a stored member layout is drawn by the Travel kit, never the Network Stack.
if (!/isTravelKitLayout\(theme\.layout\)/.test(read('components/spotlight/spotlight-shell.tsx'))) fail.push('a member Spotlight on a Travel layout is not drawn by the Travel kit')
if (!/PRIVATE_LAYOUT_PREFIXES = \['aiden-tyack-kit:'\]/.test(layouts)) fail.push('the first private-prefix list changed')
if (!/mayWearTheme\('travel', space\.slug\)/.test(page)) fail.push('the Spotlight content is not gated to a Space that may wear the theme')
// Released by LIVE-3245: every Space is offered the theme; its layouts stay a Space's, never a member Spotlight's (above).
if (/travel: \[/.test(style) || /RETIRED_FROM_PICKERS[^\n]*'travel'/.test(style)) fail.push('Travel is public since LIVE-3245 and must not sit on a private list')
if (!/theme === 'travel'/.test(themed) || !/TravelKitSpotlightLayout/.test(themed)) fail.push('ThemedSpaceSpotlight does not draw the Travel layouts')
// The Space page dressing: the band and the tab body only.
const skin = page.match(/export const TRAVEL_SPACE_PAGE_CSS = `([\s\S]*?)`/)?.[1] ?? ''
const sels = skin.match(/\[data-house-theme="travel"\][^{,]*/g) ?? []
if (sels.length < 10 || sels.some((s) => !/^\[data-house-theme="travel"\](\.sx-band|\.sx-body| \.sx-id)/.test(s))) fail.push('the Space page skin styles something other than the header band and the tab body')
if (/fq-|tv-sample/.test(skin)) fail.push('the Space page skin carries the mock frame tokens or the Sample label rule')

if (fail.length) {
  console.error(fail.map((f) => `✗ ${f}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3233: six Travel Spotlight looks in the export markup and sheet, doors from the feature map, no sample or typed price, drawn for a Space and (LIVE-4911) a member Spotlight; Space page skin fenced to the band and tab body')
