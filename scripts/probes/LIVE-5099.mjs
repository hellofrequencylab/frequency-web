// LIVE-5099: My apps carries the same app drawings as /tools and live numbers on each app (owner 2026-12-30:
// "Do a design pass at all the apps on the member login page. Spruce them up with all the graphics and stats",
// then "Use the app graphics throughout the site anywhere the app is featured"). Every app and built-in tool
// draws its /tools illustration (one table, app-art.ts), the personal launcher reads real counts for the member
// (lib/apps/tile-stats.ts, filtered by their profile id) and shows a Your week strip above the apps.
// Run: node scripts/probes/LIVE-5099.mjs
import fs from 'node:fs'

const bad = []
const shelf = fs.readFileSync('components/frequency/site/pages/app-studio/app-shelf.tsx', 'utf8')
const page = fs.readFileSync('app/(main)/apps/page.tsx', 'utf8')
const stats = fs.readFileSync('lib/apps/tile-stats.ts', 'utf8')
const art = fs.readFileSync('components/frequency/site/pages/tools/app-art.ts', 'utf8')
if (!/<Illustration id=\{art\} crop \/>/.test(shelf)) bad.push('My apps tiles do not draw the /tools illustration')
if (!/artFor\(row\.id\)/.test(shelf)) bad.push('My apps does not pick the drawing from the shared app-art table')
if (!/<Stat stat=\{stat\} \/>/.test(shelf) || !/<Pulse pulse=\{pulse\} \/>/.test(shelf)) bad.push('the live stat or the Your week strip is not rendered')
if (!/personalTileStats\(caller\.id\)/.test(page) || !/stats=\{live\?\.tiles\}/.test(page)) bad.push('the /apps page does not pass the live numbers to the shelf')
for (const t of ['event_rsvps', 'memberships', 'card_taps', 'member_spotlight_link_clicks', 'journey_enrollments', 'conversation_participants', 'commerce_orders']) {
  if (!stats.includes(`'${t}'`)) bad.push(`tile stats no longer read ${t}`)
}
if ((stats.match(/eq\('(profile_id|owner_profile_id|author_id|buyer_profile_id)', profileId\)/g) ?? []).length < 9) bad.push('a tile stat read is not filtered to the member')
if (/Math\.random|faker|sample/i.test(stats)) bad.push('tile stats contain made-up numbers')
for (const id of ['chat', 'academy', 'orders', 'listen', 'team']) if (!new RegExp(`\\b${id}: '`).test(art)) bad.push(`built-in ${id} has no drawing`)
if (bad.length) {
  console.error('LIVE-5099 FAIL\n - ' + bad.join('\n - '))
  process.exit(1)
}
console.log('LIVE-5099 ok: My apps shows the app drawings and live member numbers')
