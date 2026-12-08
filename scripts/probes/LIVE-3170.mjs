// LIVE-3170: the private Conscious Copper Armory theme is registered, token-complete, scoped to its own root and offered to
// the consciouscopperarmory Space only.
import { readFileSync, existsSync } from 'node:fs'

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const fail = []
const tokens = read('lib/theme/copper-armory.ts')
const css = tokens.match(/export const COPPER_ARMORY_TOKENS_CSS = `([\s\S]*?)`\n/)?.[1] ?? ''
const names = [...(tokens.match(/export const COPPER_ARMORY_TOKEN_NAMES = \[([\s\S]*?)\] as const/)?.[1] ?? '').matchAll(/"(--ca-[a-z0-9-]+)"/g)].map((m) => m[1])
const declared = new Set([...css.matchAll(/(--ca-[a-z0-9-]+)\s*:/g)].map((m) => m[1]))
const style = read('lib/theme/site-style.ts')
const skin = read('components/sites/copper-armory-css.ts')
const contract = existsSync('lib/theme/block-contract-map.json') ? JSON.parse(read('lib/theme/block-contract-map.json')) : { themes: {} }
const editor = existsSync('lib/sites/editor/theme-contract.json') ? JSON.parse(read('lib/sites/editor/theme-contract.json')) : { themes: {} }
const manifest = existsSync('lib/themes/manifests/copper-armory.manifest.json') ? JSON.parse(read('lib/themes/manifests/copper-armory.manifest.json')) : {}
const state = read('lib/sites/editor/state.ts')

if (names.length !== 122 || new Set(names).size !== 122) fail.push(`expected the 122 design tokens; found ${names.length}`)
if (names.some((n) => !declared.has(n))) fail.push('a design token is named but never declared')
for (const ref of ['--ca-grad-copper', '--ca-grad-hero-scrim', '--ca-grad-ember-glow', '--ca-shadow-button-press', '--ca-text-shadow-forged']) if (!declared.has(ref)) fail.push(`${ref} is missing`)
if (!/\[data-house-theme="copper-armory"\]\[data-ca-mode="day"\]/.test(css)) fail.push('the Day register is not drawn')
if (!/data-ca-corners="sharp"/.test(css) || !/data-ca-spacing="roomy"/.test(css)) fail.push('the corners and spacing dials are not drawn')
if (/:root\s*[,{]/.test(css)) fail.push('the token sheet leaks through :root')
if (!/'copper-armory': \['consciouscopperarmory'\]/.test(style)) fail.push('the theme is not limited to the consciouscopperarmory Space')
if (!/RETIRED_FROM_PICKERS[^\n]*'copper-armory'/.test(style)) fail.push('the theme is not private')
if (Object.keys(contract.themes['copper-armory']?.names ?? {}).length !== 45) fail.push('the block contract does not map all 45 core tokens')
if (Object.keys(contract.themes['copper-armory']?.pinned ?? {}).length !== 45) fail.push('the block contract pins are missing')
if (!editor.themes?.CopperArmory) fail.push('the editor theme contract has no CopperArmory entry')
if (manifest.id !== 'copper-armory' || manifest.offered !== false) fail.push('the manifest must name copper-armory and stay unoffered')
if (/WEBSITE_THEMES_LIVE[^\n]*CopperArmory/.test(state)) fail.push('the private theme entered the published theme allowlist')
if (!skin.includes('--ca-role-') || !skin.includes('SERVICES_CSS')) fail.push('native role blocks are not restyled through the theme')
if (fail.length) {
  console.error(fail.map((f) => `✗ ${f}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3170: 122 Copper Armory tokens (Night, Day, dials) scoped to its root, 45 core mappings pinned, private to consciouscopperarmory')
