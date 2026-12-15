// LIVE-3873 (owner 2026-12-14, the live Shear Karma header). Pins the consequence: the Shear header stays with the reader in
// every state, turns solid once scrolled or opened, shows an uploaded logo light over the photograph, and keeps the admin links
// out of the page row.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const css = read('components/sites/shear-css.ts')
const header = read('components/sites/house-header.tsx')
const bad = []
if (!header.includes("data-scrolled={scrolled ? '' : undefined}") || !header.includes("data-open={mega ? '' : undefined}")) bad.push('the header does not mark scrolled and open')
if (!css.includes('.hs-header{position:fixed;left:0;right:0;top:0}') || css.includes('.hs-header{position:absolute;left:0;right:0;top:0}')) bad.push('the header over the photograph is not fixed')
if (!css.includes('.hs-header:not([data-scrolled]):not([data-open]) .hs-pill{')) bad.push('the clear bar does not turn solid when scrolled or opened')
if (!css.includes('.shk-mark:not(.shk-mark--linen):not(.shk-mark--evening){filter:')) bad.push('an uploaded logo stays dark over the photograph')
if (!css.includes('${A} .hs-nav-admin{position:fixed;')) bad.push('the admin links still sit in the page row')
if (bad.length) {
  console.error('LIVE-3873 failing:\n  ' + bad.join('\n  '))
  process.exit(1)
}
console.log('LIVE-3873 ok: the Shear header is sticky and solid when it needs to be, the logo shows, the admin strip is quiet')
