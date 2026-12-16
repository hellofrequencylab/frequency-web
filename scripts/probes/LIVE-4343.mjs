#!/usr/bin/env node
// LIVE-4343: Celestial, the public twin of The Celestial Table, is released to every Space. It leaves the private set, is served
// when published, has a theme library entry and a share card, and lists its kit on its theme page. Fails while the theme is held back.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const fail = []
const style = read('lib/theme/site-style.ts')
const retired = style.match(/const RETIRED_FROM_PICKERS[^\n]*/)?.[0] ?? ''
if (/'celestial'/.test(retired)) fail.push('celestial is still held back in RETIRED_FROM_PICKERS')
if (/^\s*celestial: \[\],/m.test(style)) fail.push('celestial still has a private site list')
if (!/WEBSITE_THEMES_LIVE[^\n]*'Celestial'/.test(read('lib/sites/editor/state.ts'))) fail.push('a published Celestial site is not served')
if (!/id: 'celestial',/.test(read('lib/themes/library.ts'))) fail.push('no theme library entry')
if (!/card\('celestial'/.test(read('lib/themes/share-cards.ts')) || !existsSync('public/brand/theme-share/celestial.jpg')) fail.push('no share card')
if (!/CELESTIAL_KIT_INDEX/.test(read('components/frequency/site/pages/themes/frequency-theme-kit.tsx'))) fail.push('the theme page does not list its kit')
if (fail.length) {
  console.error(`LIVE-4343 FAIL:\n  ${fail.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-4343 ok: Celestial is offered to every Space, with its library entry, share card and kit')
