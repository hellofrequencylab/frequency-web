// LIVE-2731: the Marketplace link opens the Market, never Events. /marketplace redirects by the
// commerce_last cookie; a single visit to the Events tab (/events?price=paid) stamped "events" and
// sent every later Marketplace click to Events. Only a remembered "market" may pass through.
import { readFileSync } from 'node:fs'
const src = readFileSync('app/(main)/marketplace/page.tsx', 'utf8')
const bad = []
if (!/const held = surface !== 'market'/.test(src)) bad.push('/marketplace can still land on a surface other than Market (Events)')
if (!/held \? 'market'/.test(src)) bad.push('/marketplace does not fall back to Market')
if (bad.length) { console.error(bad.join('\n')); process.exit(1) }
console.log('ok: /marketplace always opens the Market')
