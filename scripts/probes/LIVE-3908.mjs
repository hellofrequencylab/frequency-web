// LIVE-3908. Pins the consequence: a website built from role blocks leaves no holes and carries one h1. A Mosaic gallery
// with an even number of photos lets the last one take the rest of its row, and on a wide screen its rows stay even beside
// the lead photo; a Steps grid of two or four sets two columns, not three with an empty one; and a page that opens with a
// role Hero lets that Hero own the h1, with no hidden page title beside it (the Shear site's pages carried two).
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const css = read('components/sites/role-blocks-css.ts')
const page = read('components/sites/menswork-page.tsx')
const checks = [
  [css.includes(':has(> [data-part="item"]:last-child:nth-child(even)) > [data-part="item"]:last-child{grid-column:span 2}'), 'an even mosaic still strands its last photo'],
  [css.includes('[data-role="gallery"][data-variant="mosaic"] [data-part="list"]{grid-auto-rows:1fr}'), 'a wide mosaic\'s rows still run uneven beside the lead photo'],
  [css.includes('[data-role="steps"][data-variant="grid"] [data-part="list"]:has(> :nth-child(2):last-child){grid-template-columns:repeat(2,minmax(0,1fr))}'), 'two step cards still sit in three columns'],
  [read('components/sites/shear-css.ts').includes(':only-child){grid-template-columns:minmax(0,30rem);justify-content:start}'), 'a lone Shear plan card still floats in the middle, off its heading'],
  [/roleHeroLeads = first\?\.type === 'RoleHero'/.test(page) && /\|\| roleHeroLeads/.test(page), 'a page that opens with a role Hero still carries a second, hidden h1'],
]
const fails = checks.filter(([ok]) => !ok).map(([, why]) => why)
if (fails.length) {
  console.error(`LIVE-3908 failing: ${fails.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-3908 ok: role layouts leave no holes and a role Hero owns the h1')
