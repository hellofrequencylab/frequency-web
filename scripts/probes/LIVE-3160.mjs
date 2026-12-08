// LIVE-3160: Launch School exists. Launch 101 and 102 are seeded as house courses whose steps open the real launch
// screens, they sit on their own Launch School shelf, /launch-school lists them with the businesses launched count,
// and the home page shows that count (hidden under the floor). The count is one SQL function: Launch 101 finished
// AND the owner's launch completed.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const failures = []
const seed = read('scripts/seed-frequency-hq-launch.mts')
if (!/slug: 'launch-101'/.test(seed) || !/slug: 'launch-102'/.test(seed)) failures.push('Launch 101 and 102 are not seeded')
if ((seed.match(/doIt\('/g) ?? []).length < 8) failures.push('course steps do not open the launch screens')
if (!/LAUNCH_SCHOOL_JOURNEYS/.test(read('scripts/seed-frequency-hosts.mts'))) failures.push('the hq seed does not carry Launch School')
if (!/'launch-101': 'launch'/.test(read('lib/courses/tracks.ts'))) failures.push('no Launch School shelf')
const sql = read('supabase/migrations/20270348700000_launch_school_count.sql')
if (!/function public\.public_launch_school_count/.test(sql) || !/slug = 'launch-101'/.test(sql) || !/completed_at is not null/.test(sql)) failures.push('the count function is missing or does not read Launch 101 and the launch')
if (!/<FrequencyLaunchSchool/.test(read('app/(marketing)/launch-school/page.tsx'))) failures.push('no /launch-school page')
const home = read('components/frequency/site/pages/home/frequency-home.tsx')
if (!/getLaunchSchoolCount\(\)/.test(home) || !/shownLaunchCount\(/.test(home)) failures.push('the home page does not show the count')
const page = read('app/(main)/launch/page.tsx')
if (!/launchedByInventory\(inventory\.sections\)/.test(page) || !/export function launchedByInventory/.test(read('lib/launch/overview.ts'))) failures.push('a launch still needs every item to finish')
if (/website: \{[^}]*required: true/.test(read('lib/launch/steps.ts'))) failures.push('Website is still a required launch step')
if (failures.length) {
  console.error('LIVE-3160: ' + failures.join('; '))
  process.exit(1)
}
console.log('ok: Launch School courses, page and businesses launched count')
