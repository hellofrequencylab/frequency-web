#!/usr/bin/env node
// LIVE-3642 (owner 2026-12-11, "simplify ... pricing is clear"): the /for/<niche> pricing band said the fee rules twice
// (the break-even line, then a grey note restating it) and the cost answer ran eight sentences. The note is gone and the
// answer is the plan, the price, the Founding Year and the one fee.
import { readFileSync } from 'node:fs'
const bad = []
const cfg = readFileSync('lib/marketing/funnel-config.ts', 'utf8')
if (/\n\s+note: /.test(cfg)) bad.push('a funnel config still carries the repeated pricing note')
if (/You always see the full number|Crew runs your page, contacts, email/.test(cfg)) bad.push('the cost answer still restates the Crew tools and the nothing-hidden tail')
for (const f of ['components/frequency/site/pages/funnel/niche/niche-door.tsx', 'components/marketing/funnel/funnel-sections.tsx']) {
  if (/pricing\.note/.test(readFileSync(f, 'utf8'))) bad.push(`${f} still renders the repeated pricing note`)
}
if (bad.length) { console.error(`LIVE-3642 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3642 ok: the /for pricing band says the fee once and the cost answer is short.')
