// LIVE-4944: every theme ships an element pack (ADR-1739 L1). Fails when Default, Bold or Wildheart has no pack, when the
// Frequency platform pack is not the design package's file, when a pack item names no fallback, when the infographic
// sheet ignores the pack's series, when a theme manifest does not point at its pack, or when a theme switch in the
// website editor does not swap theme-only pieces and list them.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
for (const id of ['frequency', 'bold', 'wildheart']) {
  const raw = read(`lib/theme-packs/themes/${id}.json`)
  if (!raw) { bad.push(`${id} ships no element pack`); continue }
  const pack = JSON.parse(raw)
  if (!Array.isArray(pack.tokens?.series) || pack.tokens.series.length !== 5) bad.push(`${id} has no 5-colour series`)
  if (!Array.isArray(pack.pack) || pack.pack.some((i) => !('fallback' in i))) bad.push(`${id} has a pack item with no fallback`)
  if (!read(`lib/themes/manifests/${id}.manifest.json`).includes(`"source": "lib/theme-packs/themes/${id}.json"`)) bad.push(`${id} manifest does not point at its pack`)
}
const platform = read('lib/theme-packs/platform/frequency.json')
const pkg = read('design_handoff/frequency/design_handoff_element_library/assets/infographics/theme-pack.json')
if (!platform || JSON.stringify(JSON.parse(platform)) !== JSON.stringify(JSON.parse(pkg))) bad.push('Frequency platform pack is not the package file')
if (!/packTokenCss\(id\)/.test(read('components/sites/infographics-css.ts'))) bad.push('infographic sheet ignores the pack series')
const shell = read('components/sites/editor/shell.tsx')
if (!/swapPackItems\(item\.doc, t\.id, packDefaults\)/.test(shell) || !/packChangeLine\(changes/.test(shell)) bad.push('theme switch does not swap and list theme-only pieces')
if (bad.length) {
  console.error('LIVE-4944: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4944: Default, Bold and Wildheart ship element packs, Frequency is the platform pack, a theme switch swaps and lists theme-only pieces')
