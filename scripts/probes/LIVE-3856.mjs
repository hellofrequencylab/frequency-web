#!/usr/bin/env node
// LIVE-3856 (owner 2026-12-14: "We need a better way to show products in these pages", then "Offerings block, all themes").
// Pins the consequence: the shared Offerings block has a Service menu layout every theme draws (grouped sections, chips that
// jump to each, a price over the details and a button on every row), it takes a real menu's length, and the Shear site's
// Salon, Spa and Healing pages use it.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const role = JSON.parse(read('lib/blocks/roles/offerings.role.json') || '{}')
if (role.variants?.menu?.label !== 'Service menu') bad.push('the Offerings block has no Service menu layout')
if ((role.slots?.required?.items?.max ?? 0) < 40) bad.push('the Offerings block cannot take a real menu (40 rows)')
if (!role.slots?.required?.items?.item?.group) bad.push('a row has no group word to file it under')
const tsx = read('components/page-editor/blocks/roles.tsx')
if (!/function OfferingsMenu/.test(tsx) || !/data-part="jump"/.test(tsx) || !/data-part="group-title"/.test(tsx)) bad.push('the block draws no grouped menu with jump chips')
const css = read('components/sites/role-blocks-css.ts')
for (const part of ['jump', 'groups', 'group', 'group-title', 'aside']) if (!css.includes(`[data-variant="menu"] [data-part="${part}"]`)) bad.push(`the shared sheet does not style the menu's ${part}`)
const kit = read('lib/sites/kits/shear-site.ts')
if ((kit.match(/serviceMenu\(/g) ?? []).length < 3) bad.push('the Shear pages do not use the Service menu')

if (bad.length) {
  console.error(`LIVE-3856 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3856 ok: every theme can show services as a grouped Service menu')
