#!/usr/bin/env node
// LIVE-3568 (owner 2026-12-11: "comb through every preview on /themes ... Make sure they are EXACT.").
// Consequence: each /themes kit's "Starter kits" number is the number of kits the editor's kit library really offers for that
// theme, and Designer opens on its own ochre. Before, New World said 13 (it has 7), Network and Temple said 8 (13 each),
// Cyber Witch said 5 (6) and Travel said 12 (one kit of twelve pages), and Designer opened on Moss.
import { readFileSync } from 'node:fs'

const data = readFileSync('components/frequency/site/pages/themes/kit-showcase/data.ts', 'utf8')
const ids = (file) => (readFileSync(file, 'utf8').match(/\{ id: '/g) ?? []).length
const travel = readFileSync('lib/sites/kits/registry.ts', 'utf8').split('export const TRAVEL_KIT_INDEX')[1].split('\n]')[0]
const want = {
  'new-world': ids('lib/sites/kits/new-world-profile-index.ts'),
  network: ids('lib/sites/kits/network-kit-profile-index.ts'),
  temple: ids('lib/sites/kits/temple-kit-profile-index.ts'),
  cyberwitch: ids('lib/sites/kits/cyberwitch-profile-index.ts'),
  designer: ids('lib/sites/kits/designer-profile-index.ts'),
  mindless: ids('lib/sites/kits/mindless-profile-index.ts'),
  travel: (travel.match(/\{ id: '/g) ?? []).length,
}
const bad = []
for (const [id, n] of Object.entries(want)) {
  const m = data.match(new RegExp(`\\{id:'${id}',label:[^\\n]*?kits:(\\d+)`))
  if (!m) bad.push(`${id}: no kits count in the showcase`)
  else if (Number(m[1]) !== n) bad.push(`${id}: the showcase says ${m[1]} starter kits, the kit library has ${n}`)
}
const designer = data.match(/\{id:'designer',[^\n]*?accents:\[\{id:'(\w+)'/)
if (!designer || designer[1] !== 'general') bad.push(`designer: the showcase opens on ${designer?.[1]}, not its ochre (general)`)
if (!/th\.kits === 1 \? 'Starter kit'/.test(readFileSync('components/frequency/site/pages/themes/kit-showcase/use-kit-showcase.ts', 'utf8'))) bad.push('one kit still reads "Starter kits"')
if (bad.length) {
  console.error(`LIVE-3568 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3568 ok: every /themes kit count matches the kit library, and Designer opens on ochre')
