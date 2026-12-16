#!/usr/bin/env node
// HYG-272: every public theme has a launch gate (docs/THEME-LAUNCH-GATE.md) and a probe that runs it (pnpm check:theme-launch,
// scripts/theme-launch-check.mjs) over every theme on the /themes gallery. Fails while the gate or the probe is missing, or when a
// gallery theme is not in the probe's list (a theme released without the gate).
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const fail = []
if (!existsSync('docs/THEME-LAUNCH-GATE.md')) fail.push('no docs/THEME-LAUNCH-GATE.md')
if (!existsSync('scripts/theme-launch-check.mjs')) fail.push('no scripts/theme-launch-check.mjs')
if (!/"check:theme-launch": "node scripts\/theme-launch-check\.mjs"/.test(readFileSync('package.json', 'utf8'))) fail.push('no pnpm check:theme-launch')
if (!fail.length) {
  const gallery = [...readFileSync('components/frequency/site/pages/themes/kit-showcase/data.ts', 'utf8').matchAll(/^ \{id:'([\w-]+)',label:/gm)].map((m) => m[1])
  const script = readFileSync('scripts/theme-launch-check.mjs', 'utf8')
  for (const id of gallery) if (!script.includes(`gallery: '${id}'`)) fail.push(`gallery theme ${id} is not in the launch probe`)
  const run = spawnSync('node', ['scripts/theme-launch-check.mjs', '--json'], { encoding: 'utf8' })
  let rows = []
  try { rows = JSON.parse(run.stdout) } catch { fail.push(`the probe did not print JSON: ${run.stderr.slice(0, 200)}`) }
  const pieces = new Set(rows.map((r) => r.piece.split(' ')[0]))
  for (const n of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']) if (!pieces.has(n)) fail.push(`the probe has no checklist line ${n}`)
}
if (fail.length) {
  console.error(`HYG-272 FAIL:\n  ${fail.join('\n  ')}`)
  process.exit(1)
}
console.log('HYG-272 ok: the theme launch gate and its probe cover every gallery theme')
