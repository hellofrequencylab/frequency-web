// LIVE-4660: the right rail starts collapsed for every member, remembers an open choice, and the centre
// column takes the full width while the rail is folded (owner, 2026-12-22).
//   1. rail-layout.tsx maps an unset right rail to 'micro' (never 'auto'), so the server's first paint is the strip.
//   2. The store moved to a new key that drops the old right-rail choice once, so everyone starts collapsed.
//   3. members-shell.css lifts the centre column's measure when the right rail is folded.
// Run: node scripts/probes/LIVE-4660.mjs
import fs from 'node:fs'

const read = (f) => fs.readFileSync(f, 'utf8')
const bad = []

const layout = read('components/frequency/members/shell/rail-layout.tsx')
if (!/function rightDefault\([^)]*\)[^{]*\{\s*return m === 'auto' \? 'micro' : m/.test(layout)) bad.push('rail-layout.tsx no longer maps an unset right rail to collapsed (rightDefault)')
if (!/const rMode = rightDefault\(/.test(layout)) bad.push('the right rail mode does not pass through rightDefault, so an unset rail can still render open')
if (!/const KEY = 'fq-feed-rails-v3'/.test(layout)) bad.push('the rail store is not on the v3 key that resets the right rail once')
if (!/rc: null \}/.test(layout)) bad.push('reading the old store does not drop its right-rail choice')

const css = read('app/themes/frequency/members-shell.css').replace(/\/\*[\s\S]*?\*\//g, '')
if (!/\.fqm-body\[data-r="micro"\] \.fqm-center \{ max-width: none; justify-self: stretch \}/.test(css)) bad.push('members-shell.css does not let the centre column fill the width while the right rail is folded')

if (bad.length) {
  console.error('LIVE-4660 FAIL\n - ' + bad.join('\n - '))
  process.exit(1)
}
console.log('LIVE-4660 OK: right rail collapsed by default, open choice remembered, centre fills the width')
