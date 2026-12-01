// EMAIL-097: the Sunday digest does not repeat the nearby events a member got in Thursday's "This week in" email.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const route = read('app/api/cron/weekly-digest/route.ts')
if (!route.includes('withoutRepeatedNearby(assembled, await gotThisWeekEmail(profileId, now))')) bad.push('the Sunday digest does not check for Thursday\'s email')
if (!route.includes('thisWeekDedupeKey(profileId, at)')) bad.push('the Thursday claim is not read by its own key')
const helper = read('lib/digest-nearby.ts')
if (!/nearbyEvents: \[\]/.test(helper)) bad.push('the helper does not drop the nearby list')

if (bad.length) {
  console.error('EMAIL-097 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('EMAIL-097 PASS')
