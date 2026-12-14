// HYG-270: GA4 REPORT READER. POST a report ask (a named report or dimensions and metrics, any date range) and
// get GA4 Data API rows back as JSON, read by the same keyless reporting account Site Watch uses. This is how
// report threads read channels, landing pages, pages, cities and key events without opening GA4 in a browser.
//
// GATE: a short-lived ticket. The caller sends `Authorization: Bearer <ticket>`; the SHA-256 of the current
// ticket and its expiry (at most 12 hours out) live in the service-role-only platform_settings row
// `ga_report_ticket_v1`. Minting a ticket therefore takes write access to production settings. No ticket, a
// wrong one or an expired one answers 401 before any Google call. Usage: docs/RUNBOOKS.md (GA4 report reader).
import { NextResponse } from 'next/server'
import { GA_REPORT_PRESETS, GA_REPORT_TICKET_KEY, gaReportRequest, gaReportTicketValid, parseGaReportAsk, shapeGaReport } from '@/lib/analytics/ga-report'
import { getPlatformSetting } from '@/lib/platform-flags'
import { runGaReportBodies } from '@/lib/site-watch/google'
import { log, briefError } from '@/lib/log'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const headers = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' }

export async function POST(request: Request) {
  const stored = await getPlatformSetting(GA_REPORT_TICKET_KEY, '')
  if (!gaReportTicketValid(request.headers.get('authorization'), stored)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers })
  }
  let body: unknown
  try {
    const text = await request.text()
    if (text.length > 20_000) return NextResponse.json({ error: 'request too large' }, { status: 413, headers })
    body = JSON.parse(text)
  } catch {
    return NextResponse.json({ error: 'send a JSON object', reports: Object.keys(GA_REPORT_PRESETS) }, { status: 400, headers })
  }
  const ask = parseGaReportAsk(body)
  if (!ask.ok) return NextResponse.json({ error: ask.error, reports: Object.keys(GA_REPORT_PRESETS) }, { status: 400, headers })
  try {
    const { propertyId, hostname, answers } = await runGaReportBodies(ask.reports.map((spec) => (host: string) => gaReportRequest(spec, host)))
    log.info('analytics.ga_report', { reports: ask.reports.map((r) => r.name) })
    return NextResponse.json({
      propertyId, hostname, computedAt: new Date().toISOString(),
      reports: ask.reports.map((spec, i) => shapeGaReport(spec, answers[i])),
    }, { headers })
  } catch (e) {
    // "google 400" is a field name or a dimension and metric pair Google refuses; the status says which.
    const message = briefError(e)
    log.warn('analytics.ga_report.failed', { error: message })
    const status = /google 400/.test(String(message)) ? 400 : 502
    return NextResponse.json({ error: status === 400 ? 'Google refused this report: check the dimension and metric names, and that they can be combined.' : 'Google reporting could not answer. Try again shortly.' }, { status, headers })
  }
}
