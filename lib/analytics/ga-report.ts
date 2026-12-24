// GA4 REPORT READER (HYG-270). The pure half of the read path report threads and operators use instead of
// opening GA4 in a browser: named reports (channels, source and medium, landing pages, pages, cities, key
// events, days) or a custom dimension and metric list, over any date range. This file validates the ask,
// builds the Data API request, shapes the answer and checks the caller's ticket. It makes no network call;
// lib/site-watch/google.ts signs in (the same keyless reporting account Site Watch uses) and runs it.
import { createHash, timingSafeEqual } from 'node:crypto'

/** platform_settings key holding the current ticket: JSON `{ "sha256": "<hex>", "expiresAt": "<ISO>" }`. */
export const GA_REPORT_TICKET_KEY = 'ga_report_ticket_v1'
/** A ticket row may not claim a life longer than this from now, so a forgotten ticket dies the same day. */
export const GA_REPORT_TICKET_MAX_MS = 12 * 3600_000
const MAX_REPORTS = 8
const MAX_LIMIT = 1000

type Hosts = 'site' | 'all'
interface Preset { dimensions: string[]; metrics: string[]; hosts: Hosts; orderBy?: { name: string; desc: boolean } }

// Server-side key events (sign_up, generate_lead, event_rsvp, purchase) arrive by Measurement Protocol with no
// page, so they carry no hostName: a report that counts them must read every host (HYG-263). Session and page
// reports keep the production host filter, which keeps referral spam and preview hosts out.
export const GA_REPORT_PRESETS: Record<string, Preset> = {
  channels: { dimensions: ['sessionDefaultChannelGroup'], metrics: ['sessions', 'engagedSessions', 'totalUsers', 'newUsers', 'keyEvents'], hosts: 'site' },
  source_medium: { dimensions: ['sessionSource', 'sessionMedium'], metrics: ['sessions', 'engagedSessions', 'totalUsers', 'keyEvents'], hosts: 'site' },
  campaigns: { dimensions: ['sessionSource', 'sessionMedium', 'sessionCampaignName'], metrics: ['sessions', 'engagedSessions', 'keyEvents'], hosts: 'site' },
  landing_pages: { dimensions: ['landingPage'], metrics: ['sessions', 'engagedSessions', 'totalUsers', 'keyEvents'], hosts: 'site' },
  pages: { dimensions: ['pagePath'], metrics: ['screenPageViews', 'totalUsers', 'sessions', 'userEngagementDuration'], hosts: 'site' },
  cities: { dimensions: ['city', 'region'], metrics: ['sessions', 'engagedSessions', 'totalUsers'], hosts: 'site' },
  key_events: { dimensions: ['eventName'], metrics: ['keyEvents', 'totalUsers'], hosts: 'all' },
  key_events_by_channel: { dimensions: ['sessionDefaultChannelGroup', 'eventName'], metrics: ['keyEvents'], hosts: 'all' },
  events: { dimensions: ['eventName'], metrics: ['eventCount', 'totalUsers'], hosts: 'all' },
  days: { dimensions: ['date'], metrics: ['sessions', 'engagedSessions', 'totalUsers', 'newUsers'], hosts: 'site', orderBy: { name: 'date', desc: false } },
  devices: { dimensions: ['deviceCategory'], metrics: ['sessions', 'engagedSessions', 'totalUsers'], hosts: 'site' },
}

// BOT SCREENS (LIVE-4848). One headless browser network made 1,593 of 2,488 production sessions on Dec 10-24
// 2026: Chrome on Windows, English, no referrer, landing on /events and /sign-in from 94 countries through home
// proxies, always on a 1280x1200 screen (2.4% engaged). An older data-centre crawler uses 800x600. No real
// monitor or phone reports either size. Site-host reports leave both out by default (`bots: "drop"`) so every
// number built on them counts people; `bots: "keep"` reads the raw property. Key-event and Ads reports
// (`hosts: "all"`) are never filtered: server-side events carry no screen at all.
export const GA_BOT_SCREENS: readonly string[] = ['1280x1200', '800x600']

/** The notExpression that drops the bot screens, for any runReport body that counts sessions or users. */
export function gaBotScreenExclusion(): Record<string, unknown> {
  return { notExpression: { filter: { fieldName: 'screenResolution', inListFilter: { values: [...GA_BOT_SCREENS] } } } }
}

interface GaReportFilter { field: string; match: 'exact' | 'contains' | 'begins' | 'regex' | 'in'; value: string | string[]; not: boolean }
interface GaReportSpec {
  name: string
  start: string
  end: string
  dimensions: string[]
  metrics: string[]
  hosts: Hosts
  bots: 'drop' | 'keep'
  limit: number
  filters: GaReportFilter[]
  orderBy: { name: string; desc: boolean } | null
}
type GaReportAsk = { ok: true; reports: GaReportSpec[] } | { ok: false; error: string }

// The Data API's own field-name shape (`sessionSource`, `customEvent:plan`). Google validates the name itself;
// this only keeps anything that is not a field name out of the request body.
const FIELD = /^[a-zA-Z][a-zA-Z0-9_]{0,63}(?::[a-zA-Z0-9_]{1,64})?$/
const DAY = /^\d{4}-\d{2}-\d{2}$/
const RELATIVE = /^(?:today|yesterday|\d{1,4}daysAgo)$/
const MATCH: Record<string, string> = { exact: 'EXACT', contains: 'CONTAINS', begins: 'BEGINS_WITH', regex: 'PARTIAL_REGEXP' }

const record = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null)
const fields = (v: unknown, max: number): string[] | null => {
  if (!Array.isArray(v) || v.length > max) return null
  return v.every((f) => typeof f === 'string' && FIELD.test(f)) ? (v as string[]) : null
}
function validDate(v: unknown): v is string {
  if (typeof v !== 'string') return false
  if (RELATIVE.test(v)) return true
  return DAY.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v
}

function parseOne(raw: unknown, shared: Record<string, unknown>, index: number): GaReportSpec | string {
  const ask: Record<string, unknown> | null = typeof raw === 'string' ? { report: raw } : record(raw)
  if (!ask) return `report ${index + 1} is not an object or a report name`
  const presetName = typeof ask.report === 'string' ? ask.report : null
  const preset = presetName ? GA_REPORT_PRESETS[presetName] : null
  if (presetName && !preset) return `unknown report "${presetName.slice(0, 40)}". Known: ${Object.keys(GA_REPORT_PRESETS).join(', ')}`
  const start = ask.start ?? shared.start
  const end = ask.end ?? shared.end
  if (!validDate(start) || !validDate(end)) return 'start and end must be YYYY-MM-DD (the GA4 property calendar), or today, yesterday, NdaysAgo'
  if (DAY.test(start) && DAY.test(end) && start > end) return 'start is after end'
  const dimensions = ask.dimensions === undefined ? preset?.dimensions : fields(ask.dimensions, 9)
  const metrics = ask.metrics === undefined ? preset?.metrics : fields(ask.metrics, 10)
  if (!dimensions || !metrics || metrics.length === 0) return 'give a known report name, or dimensions (up to 9) and metrics (1 to 10) as GA4 Data API field names'
  const hosts = ask.hosts ?? shared.hosts ?? preset?.hosts ?? 'site'
  if (hosts !== 'site' && hosts !== 'all') return 'hosts must be "site" (production host only) or "all"'
  const bots = ask.bots ?? shared.bots ?? 'drop'
  if (bots !== 'drop' && bots !== 'keep') return 'bots must be "drop" (leave the bot screens out) or "keep"'
  const limitRaw = ask.limit ?? shared.limit ?? 100
  if (typeof limitRaw !== 'number' || !Number.isInteger(limitRaw) || limitRaw < 1 || limitRaw > MAX_LIMIT) return `limit must be a whole number from 1 to ${MAX_LIMIT}`
  const filters: GaReportFilter[] = []
  const rawFilters = ask.filters ?? []
  if (!Array.isArray(rawFilters) || rawFilters.length > 6) return 'filters must be a list of up to 6'
  for (const f of rawFilters) {
    const filter = record(f)
    const match = filter?.match ?? 'exact'
    if (!filter || typeof filter.field !== 'string' || !FIELD.test(filter.field) || typeof match !== 'string') return 'each filter needs a field'
    if (match === 'in') {
      if (!Array.isArray(filter.value) || filter.value.length === 0 || filter.value.length > 50 || !filter.value.every((x) => typeof x === 'string' && x.length <= 256)) return 'an "in" filter needs a list of 1 to 50 values'
    } else if (!MATCH[match] || typeof filter.value !== 'string' || filter.value.length > 256) return 'filter match must be exact, contains, begins, regex or in, with a value'
    filters.push({ field: filter.field, match: match as GaReportFilter['match'], value: filter.value as string | string[], not: filter.not === true })
  }
  let orderBy: GaReportSpec['orderBy'] = preset?.orderBy ?? null
  if (ask.orderBy !== undefined) {
    const o = record(ask.orderBy)
    if (!o || typeof o.name !== 'string' || !FIELD.test(o.name) || ![...dimensions, ...metrics].includes(o.name)) return 'orderBy.name must be one of the report dimensions or metrics'
    orderBy = { name: o.name, desc: o.desc !== false }
  }
  const name = typeof ask.name === 'string' && /^[\w -]{1,60}$/.test(ask.name) ? ask.name : presetName ?? `report_${index + 1}`
  return { name, start, end, dimensions, metrics, hosts, bots, limit: limitRaw, filters, orderBy }
}

/** Validate a request body: one report, or `{ start, end, reports: [...] }` with shared dates. */
export function parseGaReportAsk(body: unknown): GaReportAsk {
  const root = record(body)
  if (!root) return { ok: false, error: 'send a JSON object' }
  const list = root.reports === undefined ? [root] : root.reports
  if (!Array.isArray(list) || list.length === 0 || list.length > MAX_REPORTS) return { ok: false, error: `reports must be a list of 1 to ${MAX_REPORTS}` }
  const reports: GaReportSpec[] = []
  for (const [i, raw] of list.entries()) {
    const parsed = parseOne(raw, root, i)
    if (typeof parsed === 'string') return { ok: false, error: parsed }
    reports.push(parsed)
  }
  return { ok: true, reports }
}

/** The Data API runReport body for one validated report. */
export function gaReportRequest(spec: GaReportSpec, hostname: string): Record<string, unknown> {
  const expressions: Array<Record<string, unknown>> = []
  if (spec.hosts === 'site') expressions.push({ filter: { fieldName: 'hostName', stringFilter: { matchType: 'EXACT', value: hostname, caseSensitive: false } } })
  if (spec.hosts === 'site' && spec.bots === 'drop') expressions.push(gaBotScreenExclusion())
  for (const f of spec.filters) {
    const filter = f.match === 'in'
      ? { filter: { fieldName: f.field, inListFilter: { values: f.value } } }
      : { filter: { fieldName: f.field, stringFilter: { matchType: MATCH[f.match], value: f.value, caseSensitive: false } } }
    expressions.push(f.not ? { notExpression: filter } : filter)
  }
  const isDimension = spec.orderBy ? spec.dimensions.includes(spec.orderBy.name) : false
  const orderBys = spec.orderBy
    ? [isDimension ? { dimension: { dimensionName: spec.orderBy.name, orderType: 'ALPHANUMERIC' }, desc: spec.orderBy.desc } : { metric: { metricName: spec.orderBy.name }, desc: spec.orderBy.desc }]
    : [{ metric: { metricName: spec.metrics[0] }, desc: true }]
  return {
    dateRanges: [{ startDate: spec.start, endDate: spec.end }],
    dimensions: spec.dimensions.map((name) => ({ name })),
    metrics: spec.metrics.map((name) => ({ name })),
    ...(expressions.length === 1 ? { dimensionFilter: expressions[0] } : expressions.length > 1 ? { dimensionFilter: { andGroup: { expressions } } } : {}),
    orderBys,
    limit: String(spec.limit),
    metricAggregations: ['TOTAL'],
    keepEmptyRows: false,
  }
}

interface GaReportResult {
  name: string
  start: string
  end: string
  hosts: Hosts
  dimensions: string[]
  metrics: string[]
  /** One array per row: the dimension values, then the metric values as numbers. */
  rows: Array<Array<string | number>>
  /** Metric totals for the whole report, before the row limit. Null when Google returned none. */
  totals: number[] | null
  rowCount: number
  notes: string[]
}

type Cell = { value?: unknown }
const cells = (v: unknown): Cell[] => (Array.isArray(v) ? (v as Cell[]) : [])
const num = (c: Cell | undefined): number => {
  const n = Number(c?.value)
  return Number.isFinite(n) ? n : 0
}

/** Shape one runReport answer. A missing rows list is an empty report, which is a real GA4 answer. */
export function shapeGaReport(spec: GaReportSpec, raw: unknown): GaReportResult {
  const body = record(raw) ?? {}
  const rawRows = Array.isArray(body.rows) ? body.rows : []
  const rows = rawRows.map((r) => {
    const row = record(r) ?? {}
    const d = cells(row.dimensionValues)
    const m = cells(row.metricValues)
    return [
      ...spec.dimensions.map((_, i) => String(d[i]?.value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 512)),
      ...spec.metrics.map((_, i) => num(m[i])),
    ]
  })
  const totalRow = record(Array.isArray(body.totals) ? body.totals[0] : null)
  const totals = totalRow && Array.isArray(totalRow.metricValues) && totalRow.metricValues.length === spec.metrics.length
    ? spec.metrics.map((_, i) => num(cells(totalRow.metricValues)[i]))
    : null
  const rowCount = Number.isSafeInteger(Number(body.rowCount)) ? Number(body.rowCount) : rows.length
  const metadata = record(body.metadata)
  const notes: string[] = []
  if (rowCount > rows.length) notes.push(`Showing the top ${rows.length} of ${rowCount} rows. Totals cover every row.`)
  if (metadata?.subjectToThresholding === true) notes.push('Google privacy thresholding hid some rows.')
  if (metadata?.dataLossFromOtherRow === true) notes.push('Some rows were folded into (other).')
  if (Array.isArray(metadata?.samplingMetadatas) && metadata.samplingMetadatas.length) notes.push('Google sampled this report.')
  if (spec.hosts === 'site' && spec.bots === 'drop') notes.push(`Bot screens (${GA_BOT_SCREENS.join(', ')}) left out. Pass bots "keep" for the raw property.`)
  if (spec.hosts === 'site' && spec.metrics.includes('keyEvents')) notes.push('Production host only, so server-side key events (which carry no host) are not counted here. Read key_events, or pass hosts "all".')
  return { name: spec.name, start: spec.start, end: spec.end, hosts: spec.hosts, dimensions: spec.dimensions, metrics: spec.metrics, rows, totals, rowCount, notes }
}

/**
 * The gate. The caller presents a random ticket as a bearer token; only its SHA-256 is stored, in a
 * platform_settings row that nothing but the service role can read or write. So the ability to mint a
 * ticket is the ability to write production settings, and a leaked settings row opens nothing.
 */
export function gaReportTicketValid(authorization: string | null, stored: string, now: number = Date.now()): boolean {
  const bearer = /^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(authorization ?? '')?.[1]
  if (!bearer || !stored) return false
  let row: Record<string, unknown> | null
  try { row = record(JSON.parse(stored)) } catch { return false }
  const hash = row?.sha256
  const expires = typeof row?.expiresAt === 'string' ? Date.parse(row.expiresAt) : NaN
  if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash) || !Number.isFinite(expires)) return false
  if (expires <= now || expires > now + GA_REPORT_TICKET_MAX_MS) return false
  return timingSafeEqual(createHash('sha256').update(bearer).digest(), Buffer.from(hash, 'hex'))
}
