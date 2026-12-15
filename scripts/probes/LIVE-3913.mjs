// LIVE-3913. Pins the consequence: role cards in a row line up their prices and buttons, short lists fill their row, and the
// Shear site keeps an even rhythm between plain sections. Before, on shearkarma.frequencylocal.com, plan and package prices
// sat at different heights, four packages wrapped three and one, The Journey spotlight and the two-person team sat in half
// a row, an event row had no way in, and two plain sections stacked about 250px of empty ground.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const role = read('components/sites/role-blocks-css.ts')
const shear = read('components/sites/shear-css.ts')
const checks = [
  [role.includes('[data-role="membership"] [data-part="item"]:has(> [data-part="features"]){grid-template-rows:auto 1fr auto}'), 'plan prices do not share a baseline'],
  [role.includes('[data-kind="package"]:has(> [data-part="includes"]){grid-template-rows:auto 1fr auto auto}') && role.includes('[data-kind="package"]:not(:has(> [data-part="includes"])){grid-template-rows:1fr auto auto}'), 'package prices do not share a baseline'],
  [role.includes('[data-role="booking"][data-variant="cards"] [data-part="list"]:has(> [data-part="item"]:nth-child(4):last-child){grid-template-columns:repeat(2,minmax(0,1fr))}'), 'four packages still wrap three and one'],
  [role.includes('[data-role="membership"][data-variant="spotlight"] [data-part="list"]:has(> [data-part="item"]:only-child){grid-template-columns:minmax(0,1fr)}'), 'a lone spotlight plan sits in half a row'],
  [role.includes('[data-role="people"][data-variant="grid"] [data-part="list"]:has(> [data-part="item"]:nth-child(2):last-child){grid-template-columns:repeat(2,minmax(0,1fr))}'), 'two people sit in half a row'],
  [role.includes('[data-role="gatherings"][data-variant="rows"] [data-part="item"]:has([data-part="name"] a)::after'), 'an event row has no way in'],
  [/\+\.site-doc-section \[data-role\][^{]*\{padding-block-start:calc\(var\(--sp-section\) \* \.45\)\}/.test(shear), 'plain sections still stack two full paddings'],
]
const fails = checks.filter(([ok]) => !ok).map(([, why]) => why)
if (fails.length) {
  console.error(`LIVE-3913 failing: ${fails.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-3913 ok: role cards share a baseline, short lists fill their row, and Shear sections keep an even rhythm')
