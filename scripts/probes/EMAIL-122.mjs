// EMAIL-122: the Sunday digest is retired behind WEEKLY_DIGEST_ENABLED (off by default, owner 2026-12-10), so
// Thursday's "This week in" is the one weekly email. Consequence probed: the route returns before any member is
// read unless the switch is on, the switch is declared blank in .env.example, and its gate is in the runbook.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const route = read('app/api/cron/weekly-digest/route.ts')
const gate = route.indexOf("if (!envFlag('WEEKLY_DIGEST_ENABLED'))")
const firstRead = route.indexOf('listProfileIdsForDigest()')
if (gate < 0) bad.push('the route does not read WEEKLY_DIGEST_ENABLED through envFlag')
else if (firstRead >= 0 && gate > firstRead) bad.push('the switch is checked after members are read')
if (!/^WEEKLY_DIGEST_ENABLED=$/m.test(read('.env.example'))) bad.push('.env.example does not list WEEKLY_DIGEST_ENABLED blank')
if (!read('docs/RUNBOOKS.md').includes('## Sunday digest')) bad.push('docs/RUNBOOKS.md has no Sunday digest gate')

if (bad.length) {
  console.error('EMAIL-122 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('EMAIL-122 PASS')
