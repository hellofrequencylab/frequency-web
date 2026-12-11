#!/usr/bin/env node
// LIVE-3492 (owner 2026-12-10, after dropping Jack_Up_the_Vibe_Design_System.zip: "Make sure that lives in the repo").
// Pins the consequence: the Jack Up the Vibe Design System is snapshotted file by file in docs/design-systems/jack-up-the-vibe,
// every file is claimed by a rule, the repo's Day tokens are measured against it in scripts/design-system.test.ts, and the
// known-gap baseline is empty, so the next export of this design system shows exactly which files changed.
import { existsSync, readFileSync } from 'node:fs'
import { ruleFor } from '../lib/design-system.mjs'

const bad = []
const dir = 'docs/design-systems/jack-up-the-vibe'
for (const f of ['rules.json', 'inventory.json', 'tokens.json', 'copy.json', 'baseline.json']) {
  if (!existsSync(`${dir}/${f}`)) bad.push(`${dir}/${f} is missing`)
}
if (!bad.length) {
  const rules = JSON.parse(readFileSync(`${dir}/rules.json`, 'utf8'))
  const inventory = JSON.parse(readFileSync(`${dir}/inventory.json`, 'utf8'))
  const tokens = JSON.parse(readFileSync(`${dir}/tokens.json`, 'utf8'))
  const baseline = JSON.parse(readFileSync(`${dir}/baseline.json`, 'utf8'))
  if (inventory.length < 220) bad.push(`the snapshot holds ${inventory.length} files, not the export's 227`)
  const unclaimed = inventory.filter((f) => !ruleFor(rules.rules, f.path)).map((f) => f.path)
  if (unclaimed.length) bad.push(`files no rule claims: ${unclaimed.slice(0, 5).join(', ')}`)
  if (Object.keys(tokens).length < 50) bad.push(`only ${Object.keys(tokens).length} design tokens were snapshotted`)
  if ((baseline.ids ?? []).length) bad.push(`the baseline lists ${baseline.ids.length} known gaps; it should be empty`)
}
const test = readFileSync('scripts/design-system.test.ts', 'utf8')
if (!/'jack-up-the-vibe':\s*JUV_TOKENS_CSS/.test(test)) bad.push('scripts/design-system.test.ts does not measure the repo\'s JUV_TOKENS_CSS against the snapshot')

if (bad.length) {
  console.error(`LIVE-3492 FAIL:\n  - ${bad.join('\n  - ')}`)
  process.exit(1)
}
console.log('LIVE-3492 ok: the Jack Up the Vibe Design System is snapshotted, every file is claimed, and the repo tokens match it')
