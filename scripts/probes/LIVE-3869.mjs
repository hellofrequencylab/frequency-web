#!/usr/bin/env node
// LIVE-3869 (owner 2026-12-14, on the live Shear Karma site, the links running under the wreath and the Book pill). Pins the
// consequence: the Shear NavBar lays its pages in a row only where ten or more of them fit (1600px and up); narrower, they fold
// behind the menu button, and the row can never spill past its own column.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const css = existsSync('components/sites/shear-css.ts') ? readFileSync('components/sites/shear-css.ts', 'utf8') : ''
if (!css.includes('@media (min-width:1600px){${A} .hs-pill{grid-template-columns:auto minmax(0,1fr) auto;grid-template-areas:"logo nav cta"}')) bad.push('the pages lay in a row where ten of them cannot fit')
if (!css.includes('@media (max-width:1599px){${A} .hs-menu{display:block}')) bad.push('narrower windows have no menu button')
if (!/\.hs-nav\{[^}]*min-width:0;max-width:100%;overflow:hidden\}/.test(css)) bad.push('the row can spill under the wreath and the Book pill')

const role = existsSync('components/sites/role-blocks-css.ts') ? readFileSync('components/sites/role-blocks-css.ts', 'utf8') : ''
if (!role.includes('[data-role="hero"][data-variant="full"]>[data-part="inner"]{position:static!important}')) bad.push('in the editor the full hero photograph shrinks to a band')

if (bad.length) {
  console.error(`LIVE-3869 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3869 ok: the Shear NavBar never runs its pages under the wreath or the Book pill')
