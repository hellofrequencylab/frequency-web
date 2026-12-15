#!/usr/bin/env node
// LIVE-3852 (owner 2026-12-14: "make sure every element is fully programmed into the theme kit"). Pins the consequence: a published
// Shear website is served (WEBSITE_THEMES_LIVE) and drawn by its own skin, faces and lockup on the public render (site page and chrome:
// the transparent wreath, the forest footer laid out in the design's columns, the quiet credit), and the Space `shearkarma` can take the
// designed nine-page site `shear-site`, built only from role blocks, with the design's ServiceMenu rows (no art plate, clay prices).
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
if (!/WEBSITE_THEMES_LIVE[^\n]*'Shear'/.test(read('lib/sites/editor/state.ts'))) bad.push('a published Shear website is not served (WEBSITE_THEMES_LIVE)')
const page = read('components/sites/site-page.tsx')
if (!/shearSite \? SHEAR_FONT_CLASS/.test(page)) bad.push('the public render never loads the Shear faces')
if (!/theme: 'shear'/.test(page)) bad.push('the public render never wears the Shear skin')
const chrome = read('components/sites/site-chrome.tsx')
if (!/<ShearLogo/.test(chrome)) bad.push('the site chrome never draws the Shear lockup')
if (!/shk \? 'shk-footer-ground'/.test(chrome)) bad.push('the footer never takes the forest ground')
const css = read('components/sites/shear-css.ts')
if (!/shk-footer-ground \.hs-footer-top\{[^}]*grid-template-columns/.test(css)) bad.push('the footer columns are not laid out')
if (!/data-variant="list"\] \[data-part="art"\]\{display:none\}/.test(css)) bad.push('the ServiceMenu rows still draw an art plate')
for (const f of ['shear-karma-mark-ink.webp', 'shear-karma-mark-sand.webp']) if (!existsSync(`public/sites/shear/logo/${f}`)) bad.push(`missing public/sites/shear/logo/${f}`)
const kit = read('lib/sites/kits/shear-site.ts')
if (!/LOADERS\['shear-site'\]/.test(read('lib/sites/kits/registry.ts'))) bad.push('the site kit is not registered')
for (const slug of ['home', 'salon', 'spa', 'healing', 'collective', 'gatherings', 'memberships', 'story', 'visit']) if (!kit.includes(`slug: '${slug}'`)) bad.push(`the site kit has no ${slug} page`)
if (/—|!/.test(kit.replace(/!==?|\/\/[^\n]*/g, ''))) bad.push('the site kit breaks the house voice (an em dash or an exclamation mark)')
if (!/export const SHEAR_CARE_NOTE/.test(read('lib/theme/shear.ts'))) bad.push('no care note beside healing')

if (bad.length) {
  console.error(`LIVE-3852 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3852 ok: Shear websites are served in their own skin, lockup and footer, with the nine designed pages')
