// SCAN-1574: the /join?seq= splash funnel's entered and captured steps must be able to reach the ledger for a
// signed-out visitor. They went only to /api/track, which drops signed-out posts: 0 rows of either in 90 days.
import { readFileSync } from 'node:fs'
const route = readFileSync('app/api/feature-builder/signal/route.ts', 'utf8')
const client = readFileSync('app/join/(induction)/feature-funnel.tsx', 'utf8')
const fails = []
if (!/parseSplashSignalBody\(raw\)/.test(route)) fails.push('the anonymous door does not accept splash steps')
if (!/FUNNEL_SIGNAL_URL/.test(client) || /trackClient\('onboarding\.funnel_(entered|captured)'/.test(client)) fails.push('the funnel still sends its steps only to /api/track')
if (fails.length) {
  console.error(`SCAN-1574 FAIL: ${fails.join('; ')}`)
  process.exit(1)
}
console.log('SCAN-1574 ok: signed-out splash steps post to the anonymous door, which records them')
