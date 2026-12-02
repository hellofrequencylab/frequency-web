// SCAN-1502: the weekly sweep asks the monitor whether every monitored cron's pings arrive.
// Consequence checked: the sweep runs the arrivals step and puts it in the issue, and the script,
// fed a payload where one monitored job has no check, names that job and exits non-zero.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const bad = []
const wf = readFileSync('.github/workflows/maintenance.yml', 'utf8')
if (!/node scripts\/maintenance\/heartbeat-arrivals\.mjs hcchecks\.json/.test(wf)) bad.push('sweep does not run heartbeat-arrivals')
if (!/steps\.hcarrivals\.outputs\.code == '1'/.test(wf)) bad.push('a red arrivals result does not open the sweep issue')
if (!/read\('hcarrivals\.txt'\)/.test(wf)) bad.push('the arrivals report is not in the sweep issue')

const dir = mkdtempSync(join(tmpdir(), 'hc-'))
const f = join(dir, 'checks.json')
writeFileSync(f, JSON.stringify({ checks: [{ name: 'process-queue', slug: 'process-queue', status: 'up', last_ping: '2026-12-02T02:30:00+00:00' }] }))
let code = 0
let out = ''
try {
  out = execFileSync('node', ['scripts/maintenance/heartbeat-arrivals.mjs', f], { encoding: 'utf8', stdio: 'pipe' })
} catch (e) {
  code = e.status ?? 1
  out = `${e.stdout ?? ''}${e.stderr ?? ''}`
}
if (code === 0) bad.push('a monitored job with no check did not fail the run')
if (!/billing-renewals`: no check/.test(out)) bad.push(`the missing check is not named: ${out.slice(0, 200)}`)
if (bad.length) { console.error('FAIL', bad); process.exit(1) }
console.log('ok: the sweep measures heartbeat arrivals and names a paging-blind job')
