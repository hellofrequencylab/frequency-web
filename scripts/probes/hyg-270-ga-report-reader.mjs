// HYG-270: traffic reports were read by driving GA4 in Daniel's Chrome, because the server-side reader only
// knew fixed 30-day reports. Proves the read path: any date range, channels and landing pages on the
// production host, key events on every host, and a route that refuses a caller with no live ticket.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gaReportRequest, gaReportTicketValid, parseGaReportAsk } from '../../lib/analytics/ga-report.ts'

const bad = []
const ask = parseGaReportAsk({ start: '2026-12-06', end: '2026-12-12', reports: ['channels', 'source_medium', 'landing_pages', 'pages', 'cities', 'key_events'] })
if (!ask.ok) bad.push(`the six core reports do not parse: ${ask.error}`)
else {
  const bodies = ask.reports.map((spec) => gaReportRequest(spec, 'frequencylocal.com'))
  const dims = bodies.map((b) => b.dimensions.map((d) => d.name).join('+'))
  for (const want of ['sessionDefaultChannelGroup', 'sessionSource+sessionMedium', 'landingPage', 'pagePath', 'city+region', 'eventName']) if (!dims.includes(want)) bad.push(`no report reads ${want}`)
  if (bodies.some((b) => b.dateRanges[0].startDate !== '2026-12-06' || b.dateRanges[0].endDate !== '2026-12-12')) bad.push('the asked date range is not the one sent')
  if (!JSON.stringify(bodies[0].dimensionFilter ?? '').includes('hostName')) bad.push('channels are not limited to the production host')
  if (bodies[5].dimensionFilter !== undefined) bad.push('key events are filtered by host, which drops every server-side event')
}
const ticket = 'k'.repeat(48)
const row = JSON.stringify({ sha256: createHash('sha256').update(ticket).digest('hex'), expiresAt: new Date(Date.now() + 3600_000).toISOString() })
if (!gaReportTicketValid(`Bearer ${ticket}`, row)) bad.push('a live ticket is refused')
if (gaReportTicketValid(`Bearer ${'x'.repeat(48)}`, row) || gaReportTicketValid(null, row) || gaReportTicketValid(`Bearer ${ticket}`, '')) bad.push('the gate opens without the live ticket')
const route = readFileSync('app/api/analytics/report/route.ts', 'utf8')
const gate = route.indexOf('gaReportTicketValid(request.headers.get(')
if (gate === -1 || gate > route.indexOf('runGaReportBodies(ask')) bad.push('the route reaches Google before it checks the ticket')
if (bad.length) { console.error('HYG-270 FAIL:\n- ' + bad.join('\n- ')); process.exit(1) }
console.log('HYG-270 ok: GA4 reports read by date range through the ticket-gated route')
