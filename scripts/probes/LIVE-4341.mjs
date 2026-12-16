#!/usr/bin/env node
// LIVE-4341: the public Celestial theme has its own editable starter site, and its sheet resolves on role blocks.
// Consequences checked: the General kit id the theme names loads a role-block kit with neutral words; the editor's kit library lists
// it on the Celestial Theme tab; the sheet carries the design's --cel-* tokens and restates the design's contract one weight above
// the role blocks' map (without it, every colour, face and gutter on a Celestial site resolves to nothing).
import { readFileSync, existsSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const kit = read('lib/sites/kits/celestial-site.ts')
const registry = read('lib/sites/kits/registry.ts')
const library = read('components/sites/editor/kit-library.tsx')
const sheet = read('components/sites/celestial-css.ts')

if (!/id: 'celestial-general'[\s\S]*?theme: 'Celestial'/.test(kit)) bad.push('no celestial-general kit wearing Celestial')
if (!/role\('RoleGatherings',[^)]*live: true/.test(kit)) bad.push('the kit does not draw the Space\'s own gatherings')
if (/Celestial Table|Encinitas|Imbolc|Beltane|Lammas|Samhain|Frequency Program/.test(kit.replace(/^\/\/.*$/gm, ''))) bad.push('the kit carries the private program\'s words')
if (!/LOADERS\['celestial-general'\]/.test(registry)) bad.push('the General kit id is not registered')
if (!/Celestial: CELESTIAL_KIT_INDEX/.test(library)) bad.push('the Celestial Theme tab lists no kit')
if (!/CT_TOKENS_CSS\.replaceAll\(PRIVATE_ROOT, CELESTIAL_ROOT\)/.test(sheet)) bad.push('the sheet leaves the design tokens out')
if (!/:is\(div,section,main,article,body\)\$\{CELESTIAL_ROOT\}\{\$\{CONTRACT_BODY\}\}/.test(sheet)) bad.push('the contract is not restated above the role blocks\' map')

if (bad.length) {
  console.error(`LIVE-4341 FAIL:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-4341 ok: Celestial has its own starter site and its sheet resolves on role blocks')
