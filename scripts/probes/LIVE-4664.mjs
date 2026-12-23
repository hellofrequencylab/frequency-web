// LIVE-4664: the light member look, first polish pass (owner 2026-12-22, "improve the light theme design").
// Edges are a step firmer (hairline 12%, strong 26%), every member search box draws its field (the .fqm-find
// rules load with the shell, not only on the Marketplace listing), and Discover / course prose links carry
// an underline as well as colour.
// Run: node scripts/probes/LIVE-4664.mjs
import fs from 'node:fs'

const read = (f) => fs.readFileSync(f, 'utf8')
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '')
const bad = []
const alias = strip(read('app/themes/frequency.css'))
// On the member shell's skin wrapper, never :root: Space websites keep the export edges (block-contract-map.json pin).
const day = alias.match(/:root\[data-design="frequency"\]:not\(\.dark\) \[data-skin\]:not\([^)]*\)[^{]*\{[^}]*\}/)
if (!day || !/--fq-border-hair:\s*rgba\(30, 27, 24, \.12\)/.test(day[0]) || !/--fq-border-strong:\s*rgba\(30, 27, 24, \.26\)/.test(day[0]))
  bad.push('the member skin wrapper does not firm the hairline to 12% and the strong edge to 26%')
const ui = strip(read('app/themes/frequency/members-ui.css'))
if (!/\[data-kit="members"\] \.fqm-find\{height:44px;[^}]*background:var\(--fq-surface-raised\)/.test(ui)) bad.push('members-ui.css (loaded with the shell) does not draw the .fqm-find field')
if (/\.fqm-find\{height:44px/.test(strip(read('app/themes/frequency/members-b.css')))) bad.push('the .fqm-find field still lives in members-b.css, which Settings never loads')
if (!/\.dd-prose a\{[^}]*text-decoration:underline/.test(strip(read('app/themes/frequency/site-discover.css')))) bad.push('prose links have no underline')
if (bad.length) {
  console.error('LIVE-4664 FAIL\n - ' + bad.join('\n - '))
  process.exit(1)
}
console.log('LIVE-4664 OK: firmer edges, a search field on every member page, underlined prose links')
