#!/usr/bin/env node
// LIVE-3220: FlowWeb's daily site-improvement flow can read where people get stuck on Frequency.
//
// Fails when the signed site-health route is missing or does not check the FlowWeb signature, when the
// answer lacks the ordered /create-a-space builder steps or the user-flow investigations for both the short
// window and the 28-day baseline, or when an operator-typed campaign label or an email leaks into it.
// Run: node --experimental-strip-types --no-warnings --import ./scripts/probe-ts.mjs scripts/probes/flowweb-site-health.mjs
import { existsSync, readFileSync } from 'node:fs'

const { parseSiteHealthRequest, siteHealthOf } = await import('../../lib/flowweb/site-health.ts')
const { BUILDER_STEP_EVENTS } = await import('../../lib/analytics/growth.ts')

const bad = []
const route = 'app/api/webhooks/flowweb-site-health/route.ts'
const src = existsSync(route) ? readFileSync(route, 'utf8') : ''
if (!src) bad.push(`${route} is missing`)
if (src && !/verifySignature\(secret/.test(src)) bad.push('the route does not check the FlowWeb signature')
if (src && !/flowwebSecret\('site_health'\)/.test(src)) bad.push('the route does not read its own FlowWeb secret (SCAN-1239)')

const snap = (visits) => ({
  computedAt: '2026-12-08T12:00:00+00:00', windowDays: 7, showingUp: 0, previousShowingUp: 0, guestsShowingUp: 0,
  rsvpEligible: 0, rsvpAttended: 0, timeToFirstMedianHours: null, timeToFirstP90Hours: null, firstAttendanceObserved: 0,
  repeatEligible: 0, repeatReturned: 0, newMembers: 1, savedDrafts: 0, builderPendingVisits: 0,
  measurement: { eventsInWindow: 0, signupEventsObserved: 0, signupEventsExpected: 1, leadEventsObserved: 0, leadEventsExpected: 0, unattributedSignups: 0, unattributedLeads: 0, futureEventRows: 0 },
  lastEventAt: null, weeklyAttendance: [0, 0, 0, 0, 0, 0, 0, 0],
  campaigns: [{ source: 'someone@example.com', medium: 'm', campaign: 'operator-typed-label', converting_channel: 'c', signups: 1, eligible: 1, pending: 0, activated: 0 }],
  leadCampaigns: [], recentEvents: [],
  builder: BUILDER_STEP_EVENTS.map((e, i) => ({ i: i + 1, label: e, event_type: e, visits: visits[i], matureVisits: visits[i] })),
})
const r = siteHealthOf(snap([40, 30, 20, 10, 5, 1]), snap([100, 80, 60, 40, 30, 10]), new Date('2026-12-08T12:00:00Z'))
for (const w of ['current', 'baseline']) {
  if (!Array.isArray(r[w]?.builder) || r[w].builder.length !== 6) bad.push(`${w} lacks the six builder steps`)
  if (!Array.isArray(r[w]?.investigations) || r[w].investigations.length === 0) bad.push(`${w} lacks the user-flow investigations`)
}
if (r.current?.builder?.[3]?.visits !== 10) bad.push('builder step counts are not carried through')
const text = JSON.stringify(r)
if (text.includes('someone@example.com') || text.includes('operator-typed-label')) bad.push('a campaign label or an email leaks into the answer')
if (!('error' in parseSiteHealthRequest({ days: 365 }))) bad.push('a window over 30 days is accepted')

if (bad.length) {
  console.error('LIVE-3220 FAIL:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3220 ok: FlowWeb can read the signed site-health snapshot, counts only')
