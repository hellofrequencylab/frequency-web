#!/usr/bin/env node
// LIVE-3860 (owner 2026-12-15: "We need a better way to display a bunch of products or services."). Pins the consequence: a
// Space with six or more listed offerings shows them as a compact, grouped menu (one hairline row per service with its length
// and price, a heading per `group`, jump chips when there is more than one group) instead of a wall of identical cards; short
// lists keep the cards; an offering's `group` is stored, parsed and editable; the section carries ONE Book action when the
// Space takes bookings.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const data = read('lib/spaces/profile-data.ts')
if (!/export const OFFERINGS_MENU_AT = 6\b/.test(data)) bad.push('no menu threshold at six offerings')
if (!/export function groupOfferings/.test(data)) bad.push('offerings are never grouped')
if (!/const group = str\(row\.group\)/.test(data)) bad.push('an offering group is never parsed')
const menu = read('components/page-editor/blocks/offerings-menu.tsx')
if (!/groupOfferings\(/.test(menu)) bad.push('the menu does not group')
if (!/href=\{`#offerings-\$\{g\.key\}`\}/.test(menu)) bad.push('the menu has no jump chips')
if (!/formatServiceDuration\(/.test(menu) || !/formatServicePrice\(/.test(menu)) bad.push('menu rows drop length or price')
const block = read('components/page-editor/blocks/profile.tsx')
if (!/offeringsLayout\(shown\.length\) === 'menu'/.test(block)) bad.push('the offerings block never switches to the menu')
if (!/label="Book a service"/.test(block)) bad.push('no single Book action on the offerings section')
if (!/bookHref=\{data\.booking\?\.enabled/.test(read('components/widgets/space-profile/offerings.tsx'))) bad.push('the Space page never passes its booking door')
if (!/path: 'group', label: 'group'/.test(read('lib/studio/entities/space.ts'))) bad.push('an operator cannot set an offering group')
if (bad.length) {
  console.error(`LIVE-3860 FAIL:\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-3860 ok: long offering lists render as a grouped menu with one Book action')
