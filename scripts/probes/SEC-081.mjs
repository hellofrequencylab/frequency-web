// SEC-081: submitting an already-public practice for review takes it off the public library.
// Fails when the test is missing or fails.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const t = 'app/(main)/library/submit-to-library.test.ts'
if (!existsSync(t)) { console.error(`SEC-081: ${t} is missing`); process.exit(1) }
try {
  execFileSync('pnpm', ['exec', 'vitest', 'run', t, '-t', 'SEC-081'], { stdio: 'inherit' })
} catch { console.error('SEC-081: a pending practice can still stay public'); process.exit(1) }
console.log('SEC-081: a practice sent back for review is private until approved')
