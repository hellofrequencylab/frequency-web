// EMAIL-171 (owner, 2026-12-27: "Delete"): the retired Sunday community digest is gone, not just switched off.
// Consequence probed: nothing schedules it, no code or switch for it is left to turn back on by accident, its
// monitor and lifecycle entries are gone, and Thursday's "This week in" is still the scheduled weekly email.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const has = (p) => existsSync(new URL(p, root))
const read = (p) => readFileSync(new URL(p, root), 'utf8')
const bad = []

for (const f of [
  'app/api/cron/weekly-digest/route.ts',
  'lib/digest.ts',
  'lib/digest-nearby.ts',
]) {
  if (has(f)) bad.push(`${f} still exists`)
}

const crons = JSON.parse(read('vercel.json')).crons ?? []
const paths = crons.map((c) => c.path)
if (paths.includes('/api/cron/weekly-digest')) bad.push('vercel.json still schedules /api/cron/weekly-digest')
if (!paths.includes('/api/cron/this-week')) bad.push('vercel.json no longer schedules /api/cron/this-week, so members would get no weekly email at all')

if (/^WEEKLY_DIGEST_ENABLED=/m.test(read('.env.example'))) bad.push('.env.example still declares WEEKLY_DIGEST_ENABLED')
if (read('docs/RUNBOOKS.md').includes('## Sunday digest')) bad.push('docs/RUNBOOKS.md still has a Sunday digest switch section')
if (/'weekly-digest'/.test(read('lib/observability/slos.ts'))) bad.push('lib/observability/slos.ts still monitors weekly-digest')
if (/kind: 'weekly_digest'/.test(read('lib/lifecycle/registry.ts'))) bad.push('lib/lifecycle/registry.ts still lists the weekly digest as a live automatic email')

if (bad.length) {
  console.error('EMAIL-171 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('EMAIL-171 PASS')
