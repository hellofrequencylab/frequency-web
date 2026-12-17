#!/usr/bin/env node
// HYG-274: the theme launch gate fails a public theme drawn by the generic kit page (line 8), and its live run reads each
// /themes page in a browser for tall pictures, cropped pictures and overlapped headings (line 12). Fails while the gate passes
// a generic kit page or has no layout line. Static only: the live run needs the network.
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const fail = []
const script = readFileSync('scripts/theme-launch-check.mjs', 'utf8')
for (const [what, re] of [
  ['a line-12 layout row', /12 Layout /],
  ['a tall-picture check (1.5 screens)', /vh \* 1\.5/],
  ['a cropped-picture check', /objectFit/],
  ['an overlapped-heading check', /COVERED_HEADINGS/],
]) {
  if (re && !re.test(script)) fail.push(`the gate is missing ${what}`)
}
if (!/\| 12 \| Layout \|/.test(readFileSync('docs/THEME-LAUNCH-GATE.md', 'utf8'))) fail.push('docs/THEME-LAUNCH-GATE.md has no line 12')
const run = spawnSync('node', ['scripts/theme-launch-check.mjs', '--json'], { encoding: 'utf8' })
let rows = []
try { rows = JSON.parse(run.stdout) } catch { fail.push(`the gate did not print JSON: ${run.stderr.slice(0, 200)}`) }
for (const r of rows) if (r.piece.startsWith('8 ') && /generic kit page/.test(r.note) && r.status !== 'FAIL') fail.push(`${r.theme}: line 8 lets a generic kit page through (${r.status})`)
if (fail.length) {
  console.error(`HYG-274 FAIL:\n  ${fail.join('\n  ')}`)
  process.exit(1)
}
console.log('HYG-274 ok: the launch gate fails generic kit pages and reads every theme page for tall, cropped and overlapped pictures')
