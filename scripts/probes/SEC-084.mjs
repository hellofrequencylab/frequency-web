// SEC-084: two Aikido database findings (Dec 2026). Fails while (1) no migration revokes a Space's
// private calendar link when a writer loses access, or its pgTAP guard is missing, or (2) the signup
// recovery note can still go to a lead no guarded door recorded, or the recovery tests fail.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const fail = (m) => { console.error(`SEC-084: ${m}`); process.exit(1) }
const mig = readdirSync('supabase/migrations').find((f) => f.endsWith('_private_calendar_feed_revoke_on_leave.sql'))
if (!mig) fail('no migration revokes the private calendar link when a writer leaves')
const sql = readFileSync(`supabase/migrations/${mig}`, 'utf8')
if (!/on public\.space_members/.test(sql) || !/on public\.spaces/.test(sql)) fail('the revoke triggers do not watch both space_members and spaces')
if (!existsSync('supabase/tests/private_calendar_feed_revoke_on_leave.test.sql')) fail('the pgTAP guard for the revoke is missing')
const rec = readFileSync('lib/crm/signup-lead-recovery.ts', 'utf8')
if (!/from\('engagement_events'\)/.test(rec) || !/lead\.captured:/.test(rec)) fail('signup recovery does not require a guarded-door capture fact')
try {
  execFileSync('pnpm', ['exec', 'vitest', 'run', 'lib/crm/signup-lead-recovery.test.ts', 'app/api/cron/signup-lead-recovery/route.test.ts'], { stdio: 'inherit' })
} catch { fail('the signup recovery tests fail') }
console.log('SEC-084: leaving writers lose the private calendar link, and recovery mails only guarded-door leads')
