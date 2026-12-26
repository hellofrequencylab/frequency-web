// LIVE-1267, re-pointed 2026-12-26 (ADR-2041: Network member Spaces are Locations). The pricing template
// sells the Network without "Talk to us", and the Network help says it starts with three locations.
import fs from 'node:fs'
const t = fs.readFileSync('lib/page-editor/templates/pricing.ts', 'utf8')
const h = fs.readFileSync('content/help/spaces/network.md', 'utf8')
const m = []
if (t.includes('Talk to us to set it up')) m.push('pricing template still says Talk to us')
if (!/starts with three locations/i.test(h)) m.push('network help does not say three locations')
if (m.length) { console.error('LIVE-1267: ' + m.join('; ')); process.exit(1) }
console.log('✓ LIVE-1267')
