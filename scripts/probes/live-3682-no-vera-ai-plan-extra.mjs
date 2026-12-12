#!/usr/bin/env node
// LIVE-3682 (ADR-2018, owner ruling 2026-12-12: Vera included, fair use, on every paid plan): no live pricing copy
// sells "Vera AI included" as something only Collective or Network gets. The /pricing Collective card (pricing-grid
// forWho) and the plan catalog lines for Collective and Network (pricing-page) no longer name it as a plan extra.
import { readFileSync } from 'node:fs'

const bad = []
if (!/PLAN_STORY.everyTool}`]/.test(readFileSync('lib/pricing/pricing-page.ts', 'utf8'))) bad.push('the answer-engine summary does not say every paid plan has every tool, Vera included')
for (const f of ['lib/pricing/pricing-grid.ts', 'lib/pricing/pricing-page.ts', 'app/(main)/admin/pricing/pricing-console.tsx']) {
  if (/Vera AI included/.test(readFileSync(f, 'utf8'))) bad.push(`${f} still sells "Vera AI included" as a plan extra`)
}
if (bad.length) {
  console.error(`LIVE-3682 failing:\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-3682 ok: no pricing card or catalog line sells Vera AI as a Collective or Network extra.')
