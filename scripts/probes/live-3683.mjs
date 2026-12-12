#!/usr/bin/env node
// LIVE-3683: Crew gets 1 editable QR code (owner ruling 2026-12-12), and /features stops promising Crew a
// custom domain. One floor map feeds the cap a Crew owner's free Space hits and the number the /pricing
// Crew column shows; help no longer promises a "locked rate". Runs the QR cap tests.
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const read = (f) => readFileSync(f, 'utf8')
const bad = []
if (!/CREW_SPACE_METER_FLOORS[^=]*=\s*\{\s*space_qr: 1,/.test(read('lib/pricing/meter-limits.ts'))) bad.push('no Crew floor of 1 editable QR code')
const codes = read('lib/qr/space-codes.ts')
if (!/export async function spaceCodeCap/.test(codes) || !/crewLift/.test(codes)) bad.push('the QR cap ignores Crew')
if (!/column\.id === 'crew' \? CREW_SPACE_METER_FLOORS\[feature\]/.test(read('lib/pricing/pricing-grid.ts'))) bad.push('the /pricing Crew column ignores the Crew floor')
if (!/spaceCodeCap\(/.test(read('app/(main)/spaces/[slug]/settings/qr/qr-body.tsx'))) bad.push('the QR studio shows the plan cap, not the Crew cap')
const features = read('components/frequency/site/pages/features/features-data.ts')
if (!/id: 'f-domain'[^\n]*tier: 'Business'/.test(features)) bad.push('/features still marks Custom domain as Crew')
for (const f of ['content/help/spaces/get-paid.md', 'content/help/spaces/plans-and-pricing.md'])
  if (/keeps its locked rate/.test(read(f))) bad.push(`${f} still promises a locked rate`)
if (/for as long as you like/.test(read('content/help/spaces/billing.md'))) bad.push('help still promises every new Space is free for as long as you like')
if (bad.length) { console.error('LIVE-3683 FAIL:\n  ' + bad.join('\n  ')); process.exit(1) }
const run = spawnSync('pnpm', ['-s', 'vitest', 'run', 'lib/qr/space-codes.test.ts'], { stdio: 'inherit' })
if (run.status !== 0) { console.error('LIVE-3683 FAIL: the QR cap tests fail'); process.exit(1) }
console.log('LIVE-3683 ok: Crew holds 1 editable QR code everywhere it is stated, and /features no longer gives Crew a custom domain')
