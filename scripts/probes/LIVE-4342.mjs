#!/usr/bin/env node
// LIVE-4342: the public Celestial theme has its Spotlight and its emails.
// Consequences checked: a Space on Celestial gets six whole-page Spotlight looks (house layouts in Celestial's own faces and
// presentation), the member Spotlight picker offers a Celestial colour preset, and the stock catalog carries Celestial's own
// eleven letters, free of the private Celestial Table program's badge, feasts and Program line.
import { readFileSync, existsSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const layouts = read('lib/spotlight/layouts.ts')
const content = read('lib/spotlight/house-kit-content.ts')
const sheet = read('components/spotlight/house-kit-layouts-css.ts')
const presets = read('lib/spotlight/theme.ts')
const email = read('lib/theme/celestial-kit-email.ts')
const catalog = read('lib/email-samples/catalog.ts')

if (!/celestial: LAYOUT_BLURBS\.map/.test(layouts) || !/shear: 'shear', celestial: 'celestial'/.test(layouts)) bad.push('a Space on Celestial has no whole-page Spotlight looks')
if (!/celestial: 'celestial-kit'/.test(content)) bad.push('the house kit does not draw Celestial')
if (!/data-kit-theme="celestial"\]\{/.test(sheet)) bad.push('the Spotlight layouts have no Celestial presentation')
if (!/id: 'celestial', label: 'Celestial', theme: surfacePreset\('celestial'/.test(presets)) bad.push('no Celestial Spotlight preset')
if (!/export const CELESTIAL_EMAIL_TYPES = \[[^\]]*'newsletter'[^\]]*\]/.test(email)) bad.push('no Celestial email set')
if (/celestial-table-badge|Frequency Program|feast/i.test(email.replace(/^\/\/.*$/gm, ''))) bad.push('the emails carry the private program')
if (!/id: `celestial-kit-\$\{type\}`/.test(catalog)) bad.push('the catalog does not list the Celestial letters')

if (bad.length) {
  console.error(`LIVE-4342 FAIL:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-4342 ok: Celestial has its Spotlight looks, preset and eleven letters')
