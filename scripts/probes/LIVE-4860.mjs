// LIVE-4860: a house Program's share card says Program, not Topic. Consequence: the one card route
// (app/cards/opengraph-image) picks its kicker from the house Program map for a topic key, so a shared
// /discover/topics/mindless link is labelled the way the Channels pages label it (ADR-2041).
// Run: node scripts/probes/LIVE-4860.mjs
import fs from 'node:fs'

const route = fs.readFileSync('app/cards/opengraph-image/[...key]/route.tsx', 'utf8')
const bad = []
if (!/import \{ houseProgramByChannel \} from '@\/lib\/programs\/house-programs'/.test(route)) bad.push('the card route does not read the house Program map')
if (!/kicker: houseProgramByChannel\(channel\.slug\) \? 'Program' : 'Topic'/.test(route)) bad.push('a Program topic card still says Topic')
if (bad.length) { for (const b of bad) console.error('✗ ' + b); process.exit(1) }
console.log('✓ LIVE-4860: a Program share card says Program')
