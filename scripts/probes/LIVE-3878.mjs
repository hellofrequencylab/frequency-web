// LIVE-3878. Pins the consequence: the root's legacy /opengraph-image redirect applies to Frequency's own host only, so a member
// website's share-card path (app/hosted/[host]/opengraph-image, through the proxy) answers with the website's own card.
import { existsSync, readFileSync } from 'node:fs'
const cfg = existsSync('next.config.ts') ? readFileSync('next.config.ts', 'utf8') : ''
const rule = cfg.split('\n').find((l) => l.includes("source: '/opengraph-image'"))
if (!rule || !rule.includes("has: [{ type: 'host', value: '(?:www\\\\.)?frequencylocal\\\\.com' }]")) {
  console.error('LIVE-3878 failing: the /opengraph-image redirect is not scoped to frequencylocal.com, so member websites lose their own share card')
  process.exit(1)
}
console.log('LIVE-3878 ok: the root share-card redirect stays on Frequency\'s own host')
