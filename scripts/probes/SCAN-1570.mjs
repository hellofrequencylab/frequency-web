// SCAN-1570: a full daily AI cap must not log as ai.accounting.reserve_failed. Production (Dec 3 to 8) logged that
// error about ten times every morning from /api/cron/vera-owner-brief, each one the deal-email Space cap refusing
// a reservation as designed. Runs the accounting regression tests: a refusal logs reserve_refused (warn), and only
// a database failure logs reserve_failed (error).
import { execFileSync } from 'node:child_process'
try {
  execFileSync('pnpm', ['exec', 'vitest', 'run', 'lib/ai/accounting.test.ts', '-t', 'SCAN-1570|reserve_failed|fails closed'], { stdio: 'pipe' })
} catch (err) {
  console.error('SCAN-1570 FAIL: a budget refusal still logs as reserve_failed\n' + String(err.stdout ?? '') + String(err.stderr ?? ''))
  process.exit(1)
}
console.log('SCAN-1570 ok: a full cap logs ai.accounting.reserve_refused; reserve_failed is kept for database failures')
