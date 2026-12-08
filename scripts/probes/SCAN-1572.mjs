// SCAN-1572: a bridged staff reply whose Message-ID an older path already recorded must not loop on 5xx.
// Production 2026-12-04 (05:02 to 22:24 UTC): a reply held and sent by hand on 2026-12-03 was redelivered,
// the atomic RPC refused it ("Legacy bridge receipt requires reconciliation") and the webhook answered 503
// every time, so the provider retried into the same refusal and nothing told a person.
// Consequence measured: the route's regression tests (ack when already on the thread, a note for a person
// when it is not, redelivery only on a fault, the fail-safe reported) pass.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
const inbound = readFileSync('lib/comms/inbound.ts', 'utf8')
const bad = []
if (!/err instanceof LegacyBridgeReceiptError\) return await reconcileLegacyBridgeReceipt/.test(inbound)) bad.push('the house route does not reconcile a legacy receipt')
if (!/failsafe: 'bridge-legacy-receipt'/.test(inbound)) bad.push('the legacy-receipt fail-safe is not reported')
if (bad.length) { console.error(`SCAN-1572 FAIL: ${bad.join('; ')}`); process.exit(1) }
try {
  execFileSync('npx', ['vitest', 'run', 'lib/comms/inbound-atomic-bridge.test.ts', 'lib/comms/atomic-email-intent.test.ts', '-t', 'SCAN-1572'], { stdio: 'pipe' })
} catch (err) {
  console.error(`SCAN-1572 FAIL: the legacy-receipt tests fail\n${String(err.stdout ?? '').slice(-2000)}`)
  process.exit(1)
}
console.log('SCAN-1572 ok: a legacy bridge receipt is acked once, noted for a person when it is not on the thread, and reported')
