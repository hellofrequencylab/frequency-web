#!/usr/bin/env node
// SCAN-1629: Launch Your Business opens on the same kicker chip as the quick builders (name + plan line), and the
// chip's style lives in the sheet both builder families load, so it looks the same on every builder.
import { readFileSync } from 'node:fs'

const studio = readFileSync('components/frequency/site/pages/create-space/create-space-studio.tsx', 'utf8')
const shared = readFileSync('components/frequency/site/pages/create-space/create-space.css', 'utf8')
const quick = readFileSync('components/frequency/site/pages/feature-builder/feature-studio.tsx', 'utf8')
const bad = []
if (!/<span className="fb-kicker"><FqIcon name="space" size=\{14\} \/>\{LAUNCH_BUSINESS\.name\}<b>\{newSpacePlanLine\(\)\}<\/b><\/span>/.test(studio)) bad.push('Launch Your Business has no builder kicker chip')
if (!/^\.fb-kicker\{/m.test(shared)) bad.push('the kicker style is not in the shared builder sheet (create-space.css)')
if (!/import '\.\.\/create-space\/create-space\.css'/.test(quick)) bad.push('the quick builders no longer load the shared sheet')
if (!/className="fb-kicker"/.test(quick)) bad.push('the quick builders lost their kicker')
if (bad.length) {
  console.error(`SCAN-1629: ${bad.length} gap(s):\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('SCAN-1629: every builder opens on the same kicker chip.')
