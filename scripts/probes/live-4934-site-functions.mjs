// LIVE-4934: every theme's starter pages are built from the Space's features (12-08 Theme Kit handoff: "Lift
// lib/sites/new-world-functions.ts into a theme-neutral map that every kit's starter pages read"). Fails when the neutral map
// or its resolver and cut are missing, when New World keeps its own copy of the tools, needs or sections, when applyKit
// cannot cut a kit by the Space's rows, or when the website editor does not hand the Space's rows to the kit it applies.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const map = read('lib/sites/site-functions.ts')
if (!map) bad.push('no theme-neutral map at lib/sites/site-functions.ts')
for (const name of ['siteSectionFunction', 'siteFunctionsFor', 'cutPageToFunctions', 'spaceSiteHas']) if (!new RegExp(`export function ${name}[<(]`).test(map)) bad.push(`the map has no ${name}`)
if (!/\{ id: 'give',/.test(map) || !/'RoleShop'/.test(map) || !/TRAVEL_FUNCTIONS/.test(map)) bad.push('the map does not cover give, the role blocks and the Travel rows')
const nw = read('lib/sites/new-world-functions.ts')
if (!/from '@\/lib\/sites\/site-functions'/.test(nw) || /site: \['NewWorld/.test(nw) || /NEW_WORLD_NEEDS[^=]*= \{ posts:/.test(nw)) bad.push('New World keeps its own copy of the function map')
if (!/cutPageToFunctions/.test(read('lib/sites/kits/new-world-variants.ts'))) bad.push('the New World kit does not cut through the shared map')
const apply = read('lib/sites/kits/apply.ts')
if (!/export function cutKitToSpace\(/.test(apply) || !/space\?: SiteHasRows/.test(apply)) bad.push('applyKit cannot cut a kit by the Space\'s rows')
if (!/siteHas \}\}/.test(read('components/sites/editor/editor-page.tsx'))) bad.push('the website editor does not read what the Space carries')
if (!/metadata\?\.siteHas as SiteHasRows/.test(read('components/sites/editor/shell.tsx'))) bad.push('Apply kit in the builder ignores the Space\'s rows')
if (!existsSync('lib/sites/kits/site-functions-kits.test.ts')) bad.push('no test runs every kit builder through the cut')
if (bad.length) { console.error('LIVE-4934: ' + bad.join(' | ')); process.exit(1) }
console.log('LIVE-4934 ok: every kit\'s starter pages read the theme-neutral site function map and the Space\'s rows')
