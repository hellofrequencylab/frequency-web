// LIVE-3450: the admin console has an activity feed (owner 2026-12-10: "an admin activity feed that shows
// what's going on with site activity. Highlight any sales and new content creation."). Reads the wiring: the
// page exists, it is in the console menu, it reads sales, new content and people, and it highlights the two.
import { existsSync, readFileSync } from 'node:fs'
const bad = []
const page = 'app/(main)/admin/activity/page.tsx'
const lib = 'lib/admin/activity-feed.ts'
if (!existsSync(page)) bad.push('no /admin/activity page')
if (!existsSync(lib)) bad.push('no activity feed reader')
if (!bad.length) {
  const p = readFileSync(page, 'utf8')
  const l = readFileSync(lib, 'utf8')
  const studio = readFileSync('lib/nav/studio.ts', 'utf8')
  if (!/href: '\/admin\/activity'/.test(studio)) bad.push('Activity is not in the console menu')
  if (!/requireAdmin\('admin'\)/.test(p)) bad.push('page is not staff-gated')
  for (const t of ['event_tickets', 'commerce_orders', 'space_donations', "'commerce.purchase'"]) if (!l.includes(t)) bad.push(`sales miss ${t}`)
  for (const t of ["from('spaces')", "from('circles')", "from('events')", "from('posts')", "from('commerce_products')", "from('journey_plans')"]) if (!l.includes(t)) bad.push(`new content misses ${t}`)
  for (const t of ["from('event_rsvps')", "from('memberships')", "from('space_bookings')"]) if (!l.includes(t)) bad.push(`people miss ${t}`)
  if (!/sale \? 'border-success/.test(p) || !/content \? 'border-primary/.test(p)) bad.push('sales and new content are not highlighted')
  if (/from\('(member_traits|member_practices|ai_member_context|personas?|member_match_prefs)'\)/.test(l)) bad.push('reads persona or wellness data')
}
if (bad.length) { console.error('LIVE-3450 FAIL:\n- ' + bad.join('\n- ')); process.exit(1) }
console.log('LIVE-3450 ok: /admin/activity lists sales, new content and people, with sales and new content highlighted')
