// SEC-075: lib/metrics/people.ts never treats a capped read as the whole list of people.
// Fails when the capped-read tests are missing or fail.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'

if (!existsSync('lib/metrics/people.test.ts')) { console.error('SEC-075: lib/metrics/people.test.ts is missing'); process.exit(1) }
try {
  execFileSync('pnpm', ['exec', 'vitest', 'run', 'lib/metrics/people.test.ts', '-t', 'SEC-075'], { stdio: 'inherit' })
} catch { console.error('SEC-075: capped people reads are still treated as whole'); process.exit(1) }
console.log('SEC-075: a capped profile read throws and a capped sign-in read counts as not read')
