#!/usr/bin/env node
// LIVE-4340 (owner 2026-12-16: "duplicate themes with the full kit, available in the theme store"; Celestial is the public twin
// of The Celestial Table). Pins the consequence in code: a theme `celestial` exists in every registry a site reads, its website
// skin is the private design re-rooted (never a copy, never a change to the private theme), and The Celestial Table stays private.
import { readFileSync } from 'node:fs'

const r = (p) => readFileSync(p, 'utf8')
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
const bad = []

const style = code(r('lib/theme/site-style.ts'))
if (!/\|\s*'celestial'\s*$/m.test(style.match(/export type SiteThemeId = [^\n]+/)?.[0] ?? '') && !/'celestial'\s*(\||$)/.test(style.match(/export type SiteThemeId = [^\n]+/)?.[0] ?? '')) bad.push('SiteThemeId has no celestial')
if (!/id: 'celestial',\s*label: 'Celestial'/.test(style)) bad.push('Celestial has no theme definition')
if (!/v === 'celestial'(?!-)/.test(style)) bad.push('isSiteThemeId refuses celestial')
if (!/'celestial-table': \['celestial-table'\]/.test(style)) bad.push('The Celestial Table is no longer private to its Space')
if (!/id: 'celestial', editor: 'Celestial', site: 'celestial'/.test(code(r('lib/theme/mega-theme.ts')))) bad.push('Celestial is not a Mega Theme')

const skin = code(r('components/sites/celestial-css.ts'))
if (!/CT_CSS\.replaceAll\(PRIVATE_ROOT, CELESTIAL_ROOT\)/.test(skin)) bad.push('the Celestial skin is not the private design re-rooted')
if (!/celestial: FREQUENCY_PAGE_CSS \+ CELESTIAL_CSS/.test(code(r('components/sites/site-skin-css.ts')))) bad.push('the website skins have no Celestial')
const page = code(r('components/sites/site-page.tsx'))
if (!/theme: 'celestial' as const/.test(page)) bad.push('a Celestial website wears no skin')
if (!/Celestial: celestial/.test(code(r('components/sites/presentation/index.ts')))) bad.push('Celestial has no role layouts')
if (!/"Celestial": \{/.test(r('lib/sites/editor/theme-contract.json'))) bad.push('the editor has no Celestial tokens')

if (bad.length) {
  console.error(`LIVE-4340 FAIL:\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-4340 ok: Celestial is registered as the public twin of The Celestial Table')
