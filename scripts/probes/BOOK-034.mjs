// BOOK-034: every confirmed walkthrough booking lands on the host's Google Calendar and stays there.
// Fails when two Spaces synced to one calendar can delete each other's copies (Daniel's own Space and hq
// both sync to his primary, so each hourly run wiped the other's bookings), when a booking waits for the
// next hourly run instead of pushing at confirm/cancel, or when the copy lacks the Zoom link and busy time.
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'
const read = (p) => readFileSync(p, 'utf8')
const bad = []
const plan = read('lib/calendar-sync/plan.ts')
const run = read('lib/calendar-sync/run.ts')
const google = read('lib/calendar-sync/google.ts')
const cron = read('lib/cron/calendar-sync.ts')
const booking = read('lib/spaces/booking.ts')
const guest = read('lib/spaces/booking-guest-manage.ts')
if (!/frequencySpaceId: spaceId/.test(plan)) bad.push('copies are not stamped with their Space')
if (!/r\.frequencySpaceId !== spaceId/.test(plan)) bad.push("a sync still judges another Space's copies")
if (!/ext\.frequencySpaceId/.test(google)) bad.push('the Space stamp is not read back from Google')
if (!/spaceId: space\.id/.test(run)) bad.push('the run does not pass its Space to the plan')
if (!/location: b\.meetingUrl/.test(run) || !/busy: true/.test(run)) bad.push('a booking copy has no meeting link or is not busy')
if (!/export async function syncSpaceCalendarNow/.test(cron)) bad.push('no immediate sync')
if ((booking.match(/syncSpaceCalendarNow\(/g) ?? []).length < 2) bad.push('confirm or cancel does not push now')
if (!/syncSpaceCalendarNow\(row\.space_id\)/.test(guest)) bad.push('a guest cancel does not push now')
try {
  execSync('pnpm exec vitest run lib/calendar-sync/plan.test.ts -t "shared calendar"', { stdio: 'pipe' })
} catch {
  bad.push('the shared calendar tests fail')
}
if (bad.length) {
  console.error('BOOK-034: ' + bad.join(' | '))
  process.exit(1)
}
console.log('BOOK-034: bookings push at once, carry the Zoom link, show busy, and no Space deletes another\'s copies')
