#!/usr/bin/env node
// LIVE-3869 (owner 2026-12-14, on the live Shear Karma site, the links running under the wreath and the Book pill; then "Create a
// mega menu to sort all that out"). Pins the consequence: the Shear pages sort into a mega menu (Services and About panels,
// Gatherings and Memberships plain), four items sit in the bar, narrower windows fold them behind the menu button, and the row can
// never spill past its own column.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const css = existsSync('components/sites/shear-css.ts') ? readFileSync('components/sites/shear-css.ts', 'utf8') : ''
if (!css.includes('@media (max-width:999px){${A} .hs-menu{display:block}')) bad.push('narrower windows have no menu button')
const chrome = existsSync('components/sites/shear-chrome.tsx') ? readFileSync('components/sites/shear-chrome.tsx', 'utf8') : ''
if (!chrome.includes('export function shearNavLinks') || !chrome.includes("label: 'Services'") || !chrome.includes("label: 'About'")) bad.push('the pages are not sorted into the mega menu')
if (!/shkLinks \?\? links/.test(existsSync('components/sites/site-chrome.tsx') ? readFileSync('components/sites/site-chrome.tsx', 'utf8') : '')) bad.push('the header does not draw the Shear mega menu')
if (!css.includes('${A} .hs-mega-panel{')) bad.push('the mega panel is not in the Shear skin')
if (!/\.hs-nav\{[^}]*min-width:0;max-width:100%;overflow:hidden\}/.test(css)) bad.push('the row can spill under the wreath and the Book pill')

const role = existsSync('components/sites/role-blocks-css.ts') ? readFileSync('components/sites/role-blocks-css.ts', 'utf8') : ''
if (!role.includes('[data-role="hero"][data-variant="full"]>[data-part="inner"]{position:static!important}')) bad.push('in the editor the full hero photograph shrinks to a band')

if (bad.length) {
  console.error(`LIVE-3869 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3869 ok: the Shear NavBar never runs its pages under the wreath or the Book pill')
