// SCAN-1573: the two anonymous funnel doors must not count machines. A rendering crawler ran FunnelLanding like a
// person: funnel.landing logged 24,507 arrivals in 9 days against 8 new accounts, flat around the clock.
import { readFileSync } from 'node:fs'
const doors = ['app/api/feature-builder/signal/route.ts', 'app/api/create-space/signal/route.ts']
const bad = doors.filter((f) => !/if \(isAutomatedRequest\(req\)\) return ok\(\)/.test(readFileSync(f, 'utf8')))
if (bad.length) {
  console.error(`SCAN-1573 FAIL: these anonymous funnel doors still count automated clients: ${bad.join(', ')}`)
  process.exit(1)
}
console.log('SCAN-1573 ok: both anonymous funnel doors drop crawlers and scripted browsers before recording')
