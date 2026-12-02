import { spawnSync } from 'node:child_process'

// Every test remains required. The backlog contract itself starts up to eight probe
// processes; competing with the other Vitest workers made its unchanged 90s ceiling
// measure contention (87.6s passing / 90.7s timeout on the same 1766-probe corpus).
// Run both partitions even if one fails, and retain either failure in the final status.
const all = [
  ['test', '--exclude', 'scripts/backlog-contract.test.ts'],
  ['test', 'scripts/backlog-contract.test.ts', '--maxWorkers=2'],
]
// CI runs the same work as three parallel jobs (2026-12-02, owner asked for faster merges):
// `unit-1` and `unit-2` are the two halves of the unit partition (vitest --shard), `backlog`
// is the backlog contract alone. With no argument (local runs) both partitions run in order.
const PARTS = {
  'unit-1': [[...all[0], '--shard=1/2']],
  'unit-2': [[...all[0], '--shard=2/2']],
  backlog: [all[1]],
}
const part = process.argv[2]
if (part && !PARTS[part]) {
  console.error(`ci-test-suites: unknown part "${part}" (expected ${Object.keys(PARTS).join(', ')})`)
  process.exit(2)
}
const partitions = part ? PARTS[part] : all
let failed = false
for (const args of partitions) {
  const result = spawnSync('pnpm', args, { stdio: 'inherit' })
  if (result.error || result.status !== 0) failed = true
  // Cancellation is not a reason to start more work. A failed assertion, however,
  // must still let the other partition report its independent result.
  if (result.signal) {
    process.kill(process.pid, result.signal)
    break
  }
  if (result.error) break
}
process.exitCode = failed ? 1 : 0
