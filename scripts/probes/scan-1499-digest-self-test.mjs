// SCAN-1499: staff can send themselves a morning digest test copy from a signed-in session, because
// CRON_SECRET is a sensitive Vercel variable nobody can read back to run the ?only= test send.
import { readFileSync, existsSync } from 'node:fs'
const path = (f) => new URL(`../../${f}`, import.meta.url)
const read = (f) => readFileSync(path(f), 'utf8')
const file = 'app/api/work/today-digest-test/route.ts'
const fails = []
if (!existsSync(path(file))) fails.push('no staff self test route')
else {
  const route = read(file)
  const body = route.slice(route.indexOf('export async function GET'))
  if (!/^export async function GET\(\) \{\n  const \{ profileId \} = await requireAdmin\('admin'\)/m.test(body)) fails.push('the self test is not staff-gated first')
  if (!/runTodayDigests\(\{ limit: 1, only: profileId \}\)/.test(body)) fails.push('the self test can reach someone other than the caller')
}
if (!/rejectUnauthorizedCron\(req\)/.test(read('app/api/cron/today-digest/route.ts'))) fails.push('the cron lost its CRON_SECRET gate')
if (!/api\/work\/today-digest-test/.test(read('docs/RUNBOOKS.md'))) fails.push('the runbook does not name the self test')
if (fails.length) { console.error(`SCAN-1499 FAIL:\n- ${fails.join('\n- ')}`); process.exit(1) }
console.log('SCAN-1499 ok: staff self test send for the morning digest')
