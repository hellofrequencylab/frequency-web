// SCAN-1497: the morning digest can send one teammate a test copy before the switch goes on, without
// using up that person's real morning digest (docs/RUNBOOKS.md "Morning digest", gate step 2).
import { readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) => readFileSync(new URL(p, root), 'utf8')
const fails = []
const route = code('app/api/cron/today-digest/route.ts')
const send = code('lib/work/today-digest.ts')
if (!/searchParams\.get\('only'\)/.test(route)) fails.push('the cron takes no one-person test send')
if (route.indexOf("searchParams.get('only')") > route.indexOf('if (!todayDigestEnabled())')) fails.push('the test send still waits on the switch')
if (!/rejectUnauthorizedCron\(req\)/.test(route)) fails.push('the cron is not behind CRON_SECRET')
if (!/opts\.only \? \[\.\.\.teamOf\.keys\(\)\]\.filter/.test(send)) fails.push('the run does not narrow to the one teammate')
if (!/today_digest_test/.test(send)) fails.push('a test send uses the real once-a-day key, so it would skip that morning')
if (!/\?only=<profile id>/.test(code('docs/RUNBOOKS.md'))) fails.push('the runbook gate does not name the test send')
if (fails.length) {
  console.error(`SCAN-1497 FAIL:\n- ${fails.join('\n- ')}`)
  process.exit(1)
}
console.log('SCAN-1497 ok: one-person digest test send, switch-independent, on its own key')
