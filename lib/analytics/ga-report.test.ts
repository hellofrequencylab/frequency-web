import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { gaBootstrapScript } from '@/lib/consent/cookie-consent'
import { GA_BOT_SCREENS, GA_REPORT_TICKET_MAX_MS, gaReportRequest, gaReportTicketValid, parseGaReportAsk, shapeGaReport } from './ga-report'

const one = (body: unknown) => {
  const ask = parseGaReportAsk(body)
  if (!ask.ok) throw new Error(ask.error)
  return ask.reports[0]
}

describe('GA4 report reader', () => {
  it('reads channels on the production host over any date range', () => {
    const spec = one({ report: 'channels', start: '2026-12-06', end: '2026-12-12' })
    const body = gaReportRequest(spec, 'frequencylocal.com')
    expect(body.dateRanges).toEqual([{ startDate: '2026-12-06', endDate: '2026-12-12' }])
    expect(body.dimensions).toEqual([{ name: 'sessionDefaultChannelGroup' }])
    expect(JSON.stringify(body.dimensionFilter)).toContain('"hostName"')
  })

  it('counts key events on every host, because server-side events carry none', () => {
    const body = gaReportRequest(one({ report: 'key_events', start: '7daysAgo', end: 'yesterday' }), 'frequencylocal.com')
    expect(body.dimensionFilter).toBeUndefined()
  })

  it('shares dates across a batch and joins filters with the host filter', () => {
    const ask = parseGaReportAsk({ start: '2026-12-01', end: '2026-12-07', reports: ['landing_pages', { dimensions: ['city'], metrics: ['sessions'], filters: [{ field: 'sessionDefaultChannelGroup', value: 'Paid Search' }, { field: 'city', match: 'in', value: ['Ashburn', 'Boardman'], not: true }] }] })
    expect(ask.ok && ask.reports.map((r) => r.start)).toEqual(['2026-12-01', '2026-12-01'])
    const body = gaReportRequest((ask as { reports: Parameters<typeof gaReportRequest>[0][] }).reports[1], 'frequencylocal.com')
    const group = (body.dimensionFilter as { andGroup: { expressions: unknown[] } }).andGroup.expressions
    expect(group).toHaveLength(4)
    expect(JSON.stringify(group[3])).toContain('notExpression')
  })

  it('leaves the bot screens out of site reports unless asked to keep them (LIVE-4848)', () => {
    const dropped = JSON.stringify(gaReportRequest(one({ report: 'days', start: '7daysAgo', end: 'yesterday' }), 'frequencylocal.com').dimensionFilter)
    expect(dropped).toContain('"screenResolution"')
    expect(dropped).toContain('1280x1200')
    const kept = JSON.stringify(gaReportRequest(one({ report: 'days', start: '7daysAgo', end: 'yesterday', bots: 'keep' }), 'frequencylocal.com').dimensionFilter)
    expect(kept).not.toContain('screenResolution')
    expect(JSON.stringify(gaReportRequest(one({ report: 'key_events', start: '7daysAgo', end: 'yesterday' }), 'frequencylocal.com'))).not.toContain('screenResolution')
    expect(parseGaReportAsk({ report: 'days', start: '7daysAgo', end: 'yesterday', bots: 'maybe' }).ok).toBe(false)
    expect(gaBootstrapScript('G-TEST'), 'the reports and the GA loader drop the same screens').toContain(`B=${JSON.stringify(GA_BOT_SCREENS)}`)
  })

  it('refuses anything that is not a field name, a real date or a sane limit', () => {
    expect(parseGaReportAsk({ report: 'nope', start: '2026-12-01', end: '2026-12-02' }).ok).toBe(false)
    expect(parseGaReportAsk({ report: 'pages', start: '2026-02-30', end: '2026-03-01' }).ok).toBe(false)
    expect(parseGaReportAsk({ report: 'pages', start: '2026-12-08', end: '2026-12-01' }).ok).toBe(false)
    expect(parseGaReportAsk({ dimensions: ['city"}'], metrics: ['sessions'], start: 'yesterday', end: 'today' }).ok).toBe(false)
    expect(parseGaReportAsk({ report: 'pages', start: 'yesterday', end: 'today', limit: 100000 }).ok).toBe(false)
    expect(parseGaReportAsk({ start: 'yesterday', end: 'today', reports: [] }).ok).toBe(false)
  })

  it('shapes rows, totals and the notes a reader needs', () => {
    const spec = one({ report: 'channels', start: 'yesterday', end: 'yesterday', limit: 1 })
    const result = shapeGaReport(spec, {
      rowCount: 3,
      rows: [{ dimensionValues: [{ value: 'Direct' }], metricValues: [{ value: '73' }, { value: '14' }, { value: '60' }, { value: '50' }, { value: '2' }] }],
      totals: [{ metricValues: [{ value: '169' }, { value: '26' }, { value: '140' }, { value: '120' }, { value: '4' }] }],
      metadata: { subjectToThresholding: true },
    })
    expect(result.rows).toEqual([['Direct', 73, 14, 60, 50, 2]])
    expect(result.totals).toEqual([169, 26, 140, 120, 4])
    expect(result.notes.join(' ')).toMatch(/top 1 of 3/)
    expect(result.notes.join(' ')).toMatch(/thresholding/)
    expect(result.notes.join(' ')).toMatch(/server-side key events/)
    expect(shapeGaReport(spec, {}).rows).toEqual([])
  })

  it('opens only for the live ticket, and never for one that claims a long life', () => {
    const ticket = 'a'.repeat(64)
    const now = Date.parse('2026-12-14T18:00:00Z')
    const row = (expiresAt: number, value = ticket) => JSON.stringify({ sha256: createHash('sha256').update(value).digest('hex'), expiresAt: new Date(expiresAt).toISOString() })
    expect(gaReportTicketValid(`Bearer ${ticket}`, row(now + 3600_000), now)).toBe(true)
    expect(gaReportTicketValid(`Bearer ${ticket}`, row(now - 1), now)).toBe(false)
    expect(gaReportTicketValid(`Bearer ${ticket}`, row(now + GA_REPORT_TICKET_MAX_MS + 60_000), now)).toBe(false)
    expect(gaReportTicketValid(`Bearer ${'b'.repeat(64)}`, row(now + 3600_000), now)).toBe(false)
    expect(gaReportTicketValid(null, row(now + 3600_000), now)).toBe(false)
    expect(gaReportTicketValid(`Bearer ${ticket}`, '', now)).toBe(false)
    expect(gaReportTicketValid(`Bearer ${ticket}`, 'not json', now)).toBe(false)
  })
})
