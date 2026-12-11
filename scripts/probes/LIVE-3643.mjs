#!/usr/bin/env node
// LIVE-3643 (owner 2026-12-11, "take out any extra stuff"): /pricing showed a full Network plan card, a photo and the
// Collective or Network picture to every reader, most of whom run one Space. The section keeps its heading and line;
// the card and the picture sit one click down, like the feature table.
import { readFileSync } from 'node:fs'
const bad = []
const page = readFileSync('components/frequency/site/pages/pricing/frequency-pricing.tsx', 'utf8')
const at = page.indexOf('id="network"')
const net = page.slice(at, page.indexOf('</section>', at))
if (!/<details className="pb-compare">\s*<summary[^>]*>See Network and Collective<\/summary>[\s\S]*<PlanCard view=\{cardView\(network[\s\S]*<OwnersMotion[\s\S]*<\/details>/.test(net)) bad.push('the Network card and picture are not one click down')
if (/pb-people-ph/.test(net)) bad.push('the Network section still carries its photo column')
if (bad.length) { console.error(`LIVE-3643 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3643 ok: /pricing keeps Network one click down.')
