#!/usr/bin/env node
// LIVE-3601 (owner card 2026-12-11 "Real Crew column, switch on"): the /pricing comparison table has its own Crew
// column matching the Crew card and ADR-2006: every leadership tool (CREW_SPACE_ENTITLEMENT_KEYS) at free Space
// limits, no selling. Fails on the tree before: the table relabelled the free Space column "Crew", so it said Crew
// had no CRM, email, website or Programs while the Crew card said it did.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []
const page = read('components/frequency/site/pages/pricing/frequency-pricing.tsx')
const grid = read('lib/pricing/pricing-grid.ts')
const route = read('app/(marketing)/pricing/page.tsx')

if (/\{ id: 'free', label: 'Crew' \}/.test(page)) bad.push('the comparison table still relabels the free Space column "Crew"')
if (!/const GRID_COLUMNS[^\n]*\{ id: 'crew' \}/.test(page)) bad.push('the comparison table has no Crew column of its own')
if (!/function crewSpaceColumn\(\)[\s\S]{0,200}keys: CREW_SPACE_ENTITLEMENT_KEYS/.test(grid)) bad.push('the Crew column does not read CREW_SPACE_ENTITLEMENT_KEYS')
if (!/tier: 'free', keys: CREW_SPACE_ENTITLEMENT_KEYS/.test(grid)) bad.push('the Crew column does not keep free Space limits')
if (!/\(column\.keys \?\? planEntitlementKeys\(/.test(grid)) bad.push('entitlement cells ignore the Crew column keys')
if (!/export function pricingCompareGrid\(/.test(grid)) bad.push('no comparison grid with the Crew column')
if (!/grid=\{pricingCompareGrid\(input\)\}/.test(route)) bad.push('/pricing does not render the grid with the Crew column')

if (bad.length) {
  console.error(`LIVE-3601 FAIL:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3601 ok: /pricing compares a real Crew column, every tool at free Space limits.')
