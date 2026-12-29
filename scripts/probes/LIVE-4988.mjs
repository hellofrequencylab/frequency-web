#!/usr/bin/env node
// LIVE-4988: FlowWeb's Support lead can see where members report problems, without any member text leaving.
//
// Fails when the site-health answer has no support block, when open tickets are not counted by type or bug
// reports not grouped by page, when a subject, message, email, profile id or a member's own URL id reaches the
// answer, or when the route reads ticket columns beyond the closed keys.
// Run: node --experimental-strip-types --no-warnings --import ./scripts/probe-ts.mjs scripts/probes/LIVE-4988.mjs
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const mod = await import('../../lib/flowweb/site-health.ts')
const { BUILDER_STEP_EVENTS } = await import('../../lib/analytics/growth.ts')
if (typeof mod.supportOf !== 'function') {
  console.error('LIVE-4988 FAIL:\n- lib/flowweb/site-health.ts has no supportOf')
  process.exit(1)
}

const route = 'app/api/webhooks/flowweb-site-health/route.ts'
const src = existsSync(route) ? readFileSync(route, 'utf8') : ''
const sel = /from\('support_tickets'\)\s*\.select\('([^']*)'\)/.exec(src)?.[1]
if (!sel) bad.push('the route does not read support_tickets')
else if (/subject|profile_id|context|screenshot|assigned_to/.test(sel)) bad.push(`the route reads member columns: ${sel}`)

const now = new Date('2026-12-29T12:00:00Z')
const t = (ref, type, status, page_url, daysAgo, extra = {}) => ({
  ref, type, priority: 'normal', status, page_url, created_at: new Date(now.getTime() - daysAgo * 86_400_000).toISOString(),
  subject: 'my email is someone@example.com', profile_id: '5f1c2d3e-aaaa-bbbb-cccc-1234567890ab', ...extra,
})
const rows = [
  t(1001, 'bug', 'open', 'https://frequencylocal.com/events/5f1c2d3e-aaaa-bbbb-cccc-1234567890ab?ref=x', 1),
  t(1002, 'bug', 'open', 'https://frequencylocal.com/events/0a1b2c3d-1111-2222-3333-444455556666', 2),
  t(1003, 'bug', 'in_progress', '/create-a-space', 3),
  t(1004, 'question', 'open', '/pricing', 4),
  t(1005, 'bug', 'closed', '/events', 5),
  t(990, 'idea', 'waiting', null, 40),
]
const s = mod.supportOf(rows, now, 7)
if (s.open !== 5) bad.push(`open counts ${s.open}, want 5 (closed tickets are not open)`)
if (s.open_by_type?.bug !== 3 || s.open_by_type?.question !== 1 || s.open_by_type?.idea !== 1) bad.push(`open_by_type is wrong: ${JSON.stringify(s.open_by_type)}`)
if (s.new_in_window !== 5) bad.push(`new_in_window is ${s.new_in_window}, want 5`)
const top = s.bug_routes?.[0]
if (!top || top.route !== '/events/[id]' || top.open_bugs !== 2) bad.push(`bug reports are not grouped by page with ids folded: ${JSON.stringify(s.bug_routes)}`)
if (!s.recent?.length || s.recent[0].ref !== 1001 || !('route' in s.recent[0])) bad.push('recent tickets are not newest first with their number and page')
const text = JSON.stringify(mod.siteHealthOf(snap(), snap(), now, s))
for (const leak of ['someone@example.com', 'my email', '5f1c2d3e', '0a1b2c3d', 'ref=x', 'subject', 'profile_id'])
  if (text.includes(leak)) bad.push(`member data leaks into the answer: ${leak}`)
if (!JSON.parse(text).support) bad.push('the site-health answer has no support block')
if (JSON.parse(JSON.stringify(mod.siteHealthOf(snap(), snap(), now, null))).support !== null) bad.push('a failed ticket read is not answered as null')

function snap() {
  return {
    computedAt: '2026-12-29T12:00:00+00:00', windowDays: 7, showingUp: 0, previousShowingUp: 0, guestsShowingUp: 0,
    rsvpEligible: 0, rsvpAttended: 0, timeToFirstMedianHours: null, timeToFirstP90Hours: null, firstAttendanceObserved: 0,
    repeatEligible: 0, repeatReturned: 0, newMembers: 1, savedDrafts: 0, builderPendingVisits: 0,
    measurement: { eventsInWindow: 0, signupEventsObserved: 0, signupEventsExpected: 1, leadEventsObserved: 0, leadEventsExpected: 0, unattributedSignups: 0, unattributedLeads: 0, futureEventRows: 0 },
    lastEventAt: null, weeklyAttendance: [0, 0, 0, 0, 0, 0, 0, 0], campaigns: [], leadCampaigns: [], recentEvents: [],
    builder: BUILDER_STEP_EVENTS.map((e, i) => ({ i: i + 1, label: e, event_type: e, visits: 1, matureVisits: 1 })),
  }
}

if (bad.length) {
  console.error('LIVE-4988 FAIL:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4988 ok: FlowWeb reads open tickets by type and page, closed keys only')
