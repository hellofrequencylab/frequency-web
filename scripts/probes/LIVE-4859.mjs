// LIVE-4859: the last "chapter" words for a Network's member Spaces are gone (owner yes 2026-12-26, ADR-2041).
// The extra-seat Stripe catalog items are named Network location / Non Profit Network location (their keys stay
// network_chapter / nonprofit_network_chapter, so the catalog sync renames the same Stripe Products), and the
// networks door (/for/networks) and its galaxy say locations: eyebrow, hero, pain line, steps, FAQ and close.
// Run: node scripts/probes/LIVE-4859.mjs
import fs from 'node:fs'

const bad = []
const read = (p) => fs.readFileSync(p, 'utf8')

const keys = read('lib/billing/pricing-keys.ts')
if (!/key: 'network_chapter',\s*label: 'Network location',/.test(keys)) bad.push('the extra Network Space Stripe item is not named Network location')
if (!/key: 'nonprofit_network_chapter',\s*label: 'Non Profit Network location',/.test(keys)) bad.push('the Non Profit extra Network Space Stripe item is not named Non Profit Network location')
if (/label: '[^']*[Cc]hapter/.test(keys)) bad.push('a pricing catalog label still says chapter')

const config = read('lib/marketing/funnel-config.ts')
const at = config.indexOf("slug: 'networks'")
const end = config.indexOf('\n}', at)
const block = at > 0 ? config.slice(at, end) : ''
if (!block.includes("eyebrow: 'For groups with locations'")) bad.push('the networks door eyebrow does not say locations')
if (!block.includes('Every location in its own group chat?')) bad.push('the networks door pain line does not say location')
if (/['"`][^'"`\n]*\b[Cc]hapters?\b[^'"`\n]*['"`]/.test(block)) bad.push('the networks door copy still says chapter')

const design = read('lib/marketing/funnel-design.ts')
// 'chapters' alone is the tool key (FunnelToolKey), not a label.
if ((design.match(/'[^'\n]*\b[Cc]hapters?\b[^'\n]*'/g) ?? []).some((m) => m !== "'chapters'")) bad.push('the networks galaxy still shows a chapter label')
if (!/^  Locations: \['Each location with its own page/m.test(design)) bad.push('the networks galaxy has no Locations note')

if (bad.length) {
  console.error(`LIVE-4859 FAIL\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-4859 ok: Stripe labels and the networks door say location')
