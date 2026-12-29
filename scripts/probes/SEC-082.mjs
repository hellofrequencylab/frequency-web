// SEC-082: a Space re-seed holds a lease that a claim waits for, so a re-apply never overwrites a
// Space its owner claimed part way through. Fails when the lease tests are missing or fail.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const t = 'lib/spaces/seed-lease.test.ts'
if (!existsSync(t)) { console.error(`SEC-082: ${t} is missing`); process.exit(1) }
try {
  execFileSync('pnpm', ['exec', 'vitest', 'run', t, 'lib/importer/materialize.test.ts'], { stdio: 'inherit' })
} catch { console.error('SEC-082: the seed lease or the re-apply tests fail'); process.exit(1) }
console.log('SEC-082: re-seeds hold a lease; claimSpace only matches with no live lease')
