#!/usr/bin/env node
// LIVE-3845 (owner 2026-12-14: "Create the Space and build out a theme called Shear"). Pins the consequence: Shear is a registered
// private theme worn only by the Space `shear-karma` and released for publishing; its tokens are the "Shear Karma" design system's,
// line for line, under the `--shk-` prefix and scoped to [data-house-theme="shear"] (never :root); the skin draws the design's
// signature (film grain, the arch, the forest band over the leaf texture); the editor loads its faces. The public render, the
// lockup and the release for publishing are LIVE-3844's.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const style = read('lib/theme/site-style.ts')
if (!/\bshear: \['shear-karma'\]/.test(style)) bad.push('the theme is not offered to the Space `shear-karma` alone (PRIVATE_THEME_SITES)')
if (!/RETIRED_FROM_PICKERS[^\n]*'shear'/.test(style)) bad.push('the theme is not private (RETIRED_FROM_PICKERS)')
const tokens = read('lib/theme/shear.ts')
for (const [name, value] of [['bg', '#F6F3EC'], ['primary', '#556650'], ['accent', '#94573F'], ['deep', '#15211A'], ['ink', '#1F261C'], ['nightBg', '#121711']]) {
  if (!new RegExp(`\\b${name}: "${value}"`).test(tokens)) bad.push(`${name} is not the design system's ${value}`)
}
if (/:root/.test(tokens)) bad.push('the Shear token sheet declares on :root')
const skin = read('components/sites/shear-css.ts')
if (!skin.includes('clip-path:var(--shk-arch)')) bad.push('the skin never draws the arch')
if (!skin.includes('var(--shk-leaf)')) bad.push('the forest band never carries the leaf texture')
if (!skin.includes('background-image:var(--shk-grain)')) bad.push('the grounds carry no film grain')
if (/#[0-9a-f]{3,8}\b/i.test(skin.replace(/\/\/[^\n]*/g, ''))) bad.push('the skin spells a colour instead of reading a token')
if (!/SHEAR_FONT_CLASS/.test(read('components/sites/editor/editor-page.tsx'))) bad.push('the editor preview never loads the theme faces')
if (!/theme === 'Shear'/.test(read('components/sites/editor/canvas.tsx'))) bad.push('the editor canvas never wears the Shear skin')
if (!/\bShear: 'Shear'/.test(read('lib/sites/editor/theme-drafts.ts'))) bad.push('the editor does not name the theme')
if (!read('lib/theme/mega-theme.ts').includes("{ id: 'shear', editor: 'Shear', site: 'shear' }")) bad.push('no Mega Theme entry')
if (!existsSync('lib/themes/manifests/shear.manifest.json')) bad.push('no manifest')
for (const f of ['photos/hero-knit-portrait.webp', 'photos/golden-hour-profile.webp', 'photos/leaf-blades.webp']) if (!existsSync(`public/sites/shear/${f}`)) bad.push(`missing public/sites/shear/${f}`)

if (bad.length) {
  console.error(`LIVE-3845 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3845 ok: Shear is a private theme on the shear-karma Space with the design system\'s tokens, faces, grain, arch and forest band')
