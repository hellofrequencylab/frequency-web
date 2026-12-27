// LIVE-4911: a member Spotlight can wear the six Travel layouts. Fails while a stored travel-kit: layout is refused for
// members, the Travel preset carries no layout, or the public Spotlight still draws a Travel layout as the Network Stack.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const layouts = read('lib/spotlight/layouts.ts')
const priv = /const MORE_PRIVATE_LAYOUT_PREFIXES = \[([^\]]*)\]/.exec(layouts)?.[1] ?? ''
if (!priv || priv.includes("'travel-kit:'")) bad.push('travel-kit: is still a private layout prefix, so a member Spotlight cannot store it')
if (!/\{ id: 'travel', label: 'Travel', theme: surfacePreset\('travel'[^\n]*layout: 'travel-kit:stack'/.test(read('lib/spotlight/theme.ts'))) bad.push('the Travel Spotlight preset carries no Travel layout')
const shell = read('components/spotlight/spotlight-shell.tsx')
if (!/if \(isTravelKitLayout\(theme\.layout\)\) \{[\s\S]{0,600}travelMemberSpotlightContent\([\s\S]{0,400}<TravelKitSpotlightLayout /.test(shell)) bad.push('the public Spotlight does not draw a member Travel layout')
if (/isAlloyKitLayout\(theme\.layout\) \|\| isTravelKitLayout\(theme\.layout\)/.test(shell)) bad.push('a Travel layout still falls back to the Network Stack')
if (!/isTravelKitLayout\(data\.theme\.layout\) \? TRAVEL_FONT_CLASS/.test(read('app/spotlight/[handle]/page.tsx'))) bad.push('the Spotlight page does not load the Funnel faces for a Travel layout')
if (!/export function travelMemberSpotlightContent\(/.test(read('lib/spotlight/travel-kit-content.ts'))) bad.push('no member content builder')
if (bad.length) {
  console.error('LIVE-4911: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4911: member Spotlights store and draw the Travel layouts from their own parts')
