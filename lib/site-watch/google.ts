import 'server-only'

// SITE WATCH GOOGLE READS (OPS-SW-1): GA4 Data API and Search Console, signed in as the reporting service
// account the GA4 dashboard already uses (GA4_REPORTING_CREDENTIALS_JSON, Viewer on the property; Full user
// on the Search Console domain property since 2026-12-09). Fixed endpoints and fixed reports only; nothing
// from a browser reaches here. The one write is the Search Console sitemap resubmit, the documented
// "ping" for a sitemap Google stopped reading or reported errors on.

import { getGoogleReportingAccessToken } from '@/lib/analytics/google-auth'
import { gaBotScreenExclusion } from '@/lib/analytics/ga-report'
import { envStringOrNull } from '@/lib/env/string'
import type { GaDay, Signals } from './rules'

const GA_SCOPE = 'https://www.googleapis.com/auth/analytics.readonly'
// Full Search Console scope: the sitemap resubmit is a write. It also covers the reads.
const GSC_SCOPE = 'https://www.googleapis.com/auth/webmasters'
const DEFAULT_PROPERTY = '539919559'
const SEARCH_CONSOLE_SITE = 'sc-domain:frequencylocal.com'
const SITEMAP_URL = 'https://frequencylocal.com/sitemap.xml'

// KEYLESS SIGN-IN (HYG-262). Production holds no GA4 key file, so when GA4_REPORTING_CREDENTIALS_JSON is unset the
// same Vercel-to-Google federation the outreach inboxes use (GCP_WORKLOAD_IDENTITY_PROVIDER, EMAIL-115) mints a
// short-lived token for the reporting service account: STS exchange of this deployment's OIDC token, then
// iamcredentials generateAccessToken with the one scope asked for. The service account grants Token Creator to
// the production deployment's federated principal only.
const STS_URL = 'https://sts.googleapis.com/v1/token'
const DEFAULT_REPORTING_SA = 'frequency-analytics@frequency-web.iam.gserviceaccount.com'
const keylessCache = new Map<string, { token: string; until: number }>()

function vercelOidcToken(): string | null {
  const ctx = (globalThis as { [k: symbol]: { get?: () => { headers?: Record<string, string | undefined> } } | undefined })[
    Symbol.for('@vercel/request-context')
  ]
  return ctx?.get?.()?.headers?.['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN || null
}

async function keylessToken(scope: string): Promise<string> {
  const cached = keylessCache.get(scope)
  if (cached && cached.until > Date.now() + 60_000) return cached.token
  const provider = envStringOrNull('GCP_WORKLOAD_IDENTITY_PROVIDER')?.trim()
  if (!provider) throw new Error('no reporting credential and no keyless provider')
  const subject = vercelOidcToken()
  if (!subject) throw new Error('keyless: no Vercel OIDC token')
  const sts = await fetch(STS_URL, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, cache: 'no-store', signal: AbortSignal.timeout(15_000),
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange', audience: provider,
      scope: 'https://www.googleapis.com/auth/cloud-platform',
      requested_token_type: 'urn:ietf:params:oauth:token-type:access_token',
      subject_token_type: 'urn:ietf:params:oauth:token-type:jwt', subject_token: subject,
    }).toString(),
  })
  const fed = (await sts.json().catch(() => null)) as { access_token?: string } | null
  if (!sts.ok || !fed?.access_token) throw new Error(`keyless: federation refused (${sts.status})`)
  const sa = envStringOrNull('GA4_REPORTING_SERVICE_ACCOUNT')?.trim() || DEFAULT_REPORTING_SA
  const res = await fetch(`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(sa)}:generateAccessToken`, {
    method: 'POST', headers: { authorization: `Bearer ${fed.access_token}`, 'content-type': 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({ scope: [scope], lifetime: '3600s' }),
  })
  const json = (await res.json().catch(() => null)) as { accessToken?: string; expireTime?: string } | null
  if (!res.ok || !json?.accessToken) throw new Error(`keyless: token for the reporting account refused (${res.status})`)
  keylessCache.set(scope, { token: json.accessToken, until: json.expireTime ? Date.parse(json.expireTime) : Date.now() + 3_000_000 })
  return json.accessToken
}

/** A token for one scope: the reporting key when one is configured, else keyless federation. Throws a reason. */
async function googleToken(scope: string): Promise<string> {
  return (await getGoogleReportingAccessToken({ scope })) ?? keylessToken(scope)
}

function propertyId(): string {
  const v = process.env.GA4_REPORTING_PROPERTY_ID?.trim()
  return v && /^\d{1,20}$/.test(v) ? v : DEFAULT_PROPERTY
}
function hostname(): string {
  return (process.env.GA4_REPORTING_HOSTNAME?.trim() || 'frequencylocal.com').toLowerCase()
}

async function googleJson(url: string, token: string, init: RequestInit = {}): Promise<unknown> {
  const res = await fetch(url, {
    ...init,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init.headers ?? {}) },
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) throw new Error(`google ${res.status}`)
  const text = await res.text()
  return text ? JSON.parse(text) : {}
}

type GaRow = { dimensionValues?: Array<{ value?: string }>; metricValues?: Array<{ value?: string }> }

// The hostName filter keeps referral spam off the traffic reports. Two kinds of report must skip it (HYG-263):
// Ads cost (advertiser metrics are incompatible with hostName, so the filtered report always came back empty)
// and key events (server-side events such as sign_up and event_rsvp arrive by Measurement Protocol with no page,
// so they carry no hostName and the filter dropped every one).
// `humans` also drops the bot screens (LIVE-4848, GA_BOT_SCREENS) so the day trend counts people; the city report
// keeps them, because the bot-share finding is read from it.
async function runReport(token: string, body: Record<string, unknown>, opts: { allHosts?: boolean; humans?: boolean } = {}): Promise<GaRow[]> {
  const host = { filter: { fieldName: 'hostName', stringFilter: { matchType: 'EXACT', value: hostname() } } }
  const json = await googleJson(`https://analyticsdata.googleapis.com/v1beta/properties/${propertyId()}:runReport`, token, {
    method: 'POST',
    body: JSON.stringify({
      ...body,
      ...(opts.allHosts ? {} : { dimensionFilter: opts.humans ? { andGroup: { expressions: [host, gaBotScreenExclusion()] } } : host }),
    }),
  }) as { rows?: GaRow[] }
  return json.rows ?? []
}
/**
 * HYG-270: run validated GA4 reports (lib/analytics/ga-report.ts builds each body, host filter included) as the
 * reporting account. The caller is the ticket-gated report route; nothing from a browser reaches here.
 */
export async function runGaReportBodies(bodies: Array<(hostname: string) => Record<string, unknown>>): Promise<{ propertyId: string; hostname: string; answers: unknown[] }> {
  const token = await googleToken(GA_SCOPE)
  const host = hostname()
  const answers = await Promise.all(bodies.map((build) =>
    googleJson(`https://analyticsdata.googleapis.com/v1beta/properties/${propertyId()}:runReport`, token, { method: 'POST', body: JSON.stringify(build(host)) }),
  ))
  return { propertyId: propertyId(), hostname: host, answers }
}

const dim = (r: GaRow, i: number) => r.dimensionValues?.[i]?.value ?? ''
const met = (r: GaRow, i: number) => Number(r.metricValues?.[i]?.value ?? 0) || 0

export async function readGa(): Promise<Signals['ga']> {
  const token = await googleToken(GA_SCOPE)
  const range = (startDate: string, endDate = 'yesterday') => [{ startDate, endDate }]
  const all = { allHosts: true }
  const [dayRows, dayKeyRows, cityRows, costRows, campaignKeyRows, last7Rows, prior21Rows] = await Promise.all([
    runReport(token, { dateRanges: range('15daysAgo'), dimensions: [{ name: 'date' }], metrics: [{ name: 'sessions' }, { name: 'engagedSessions' }], limit: 40 }, { humans: true }),
    runReport(token, { dateRanges: range('15daysAgo'), dimensions: [{ name: 'date' }], metrics: [{ name: 'keyEvents' }], limit: 40 }, all),
    runReport(token, { dateRanges: range('yesterday'), dimensions: [{ name: 'city' }], metrics: [{ name: 'activeUsers' }, { name: 'engagedSessions' }], limit: 200 }),
    // Ads cost needs the Ads link (live since 2026-12). A property without it answers no rows, not an error.
    runReport(token, { dateRanges: range('7daysAgo'), dimensions: [{ name: 'sessionGoogleAdsCampaignName' }], metrics: [{ name: 'advertiserAdCost' }, { name: 'advertiserAdClicks' }], limit: 50 }, all).catch(() => [] as GaRow[]),
    runReport(token, { dateRanges: range('7daysAgo'), dimensions: [{ name: 'sessionGoogleAdsCampaignName' }], metrics: [{ name: 'keyEvents' }], limit: 50 }, all).catch(() => [] as GaRow[]),
    runReport(token, { dateRanges: range('7daysAgo'), dimensions: [{ name: 'eventName' }], metrics: [{ name: 'keyEvents' }], limit: 50 }, all),
    runReport(token, { dateRanges: range('28daysAgo', '8daysAgo'), dimensions: [{ name: 'eventName' }], metrics: [{ name: 'keyEvents' }], limit: 50 }, all),
  ])
  const keysByDay = new Map(dayKeyRows.map((r) => [dim(r, 0), met(r, 0)]))
  const days: GaDay[] = dayRows.map((r) => ({ date: dim(r, 0), sessions: met(r, 0), engagedSessions: met(r, 1), keyEvents: keysByDay.get(dim(r, 0)) ?? 0 }))
  const cities = cityRows.map((r) => ({ city: dim(r, 0), users: met(r, 0), engagedSessions: met(r, 1) }))
  const keysByCampaign = new Map(campaignKeyRows.map((r) => [dim(r, 0), met(r, 0)]))
  const ads = costRows
    .filter((r) => dim(r, 0) && dim(r, 0) !== '(not set)')
    .map((r) => ({ campaign: dim(r, 0), cost: met(r, 0), clicks: met(r, 1), keyEvents: keysByCampaign.get(dim(r, 0)) ?? 0 }))
  const names = new Map<string, { last7: number; prior21: number }>()
  for (const r of last7Rows) names.set(dim(r, 0), { last7: met(r, 0), prior21: 0 })
  for (const r of prior21Rows) names.set(dim(r, 0), { last7: names.get(dim(r, 0))?.last7 ?? 0, prior21: met(r, 0) })
  const keyEventsByName = [...names].map(([name, v]) => ({ name, ...v })).filter((k) => k.last7 + k.prior21 > 0)
  return { days, cities, ads, keyEventsByName }
}

/** Google Ads cost by day (YYYYMMDD, in the property's currency) from `startDate` through today, for the
 *  Budget page (LIVE-3744). The same Ads link and the same no-hostName rule as the cost report above. A
 *  property without the link answers no rows, not an error; the caller decides what no rows means. Throws
 *  when Google cannot be reached or signed in to. */
export async function readAdCostByDay(startDate: string): Promise<Array<{ date: string; cost: number }>> {
  const token = await googleToken(GA_SCOPE)
  const rows = await runReport(token, { dateRanges: [{ startDate, endDate: 'today' }], dimensions: [{ name: 'date' }], metrics: [{ name: 'advertiserAdCost' }], limit: 400 }, { allHosts: true })
  return rows.map((r) => ({ date: dim(r, 0), cost: met(r, 0) }))
}

const ymd = (d: Date) => d.toISOString().slice(0, 10)

export async function readSearchConsole(now: Date = new Date()): Promise<Signals['gsc']> {
  const token = await googleToken(GSC_SCOPE)
  const site = encodeURIComponent(SEARCH_CONSOLE_SITE)
  // Search Console data lags about two days; read 31 days ending 2 days ago.
  const end = new Date(now.getTime() - 2 * 86_400_000)
  const start = new Date(end.getTime() - 30 * 86_400_000)
  const [perf, maps] = await Promise.all([
    googleJson(`https://www.googleapis.com/webmasters/v3/sites/${site}/searchAnalytics/query`, token, {
      method: 'POST', body: JSON.stringify({ startDate: ymd(start), endDate: ymd(end), dimensions: ['date'], rowLimit: 100 }),
    }) as Promise<{ rows?: Array<{ keys?: string[]; clicks?: number; impressions?: number }> }>,
    googleJson(`https://www.googleapis.com/webmasters/v3/sites/${site}/sitemaps`, token) as Promise<{ sitemap?: Array<{ path?: string; errors?: string; warnings?: string; lastDownloaded?: string; isPending?: boolean }> }>,
  ])
  return {
    days: (perf.rows ?? []).map((r) => ({ date: r.keys?.[0] ?? '', clicks: r.clicks ?? 0, impressions: r.impressions ?? 0 })),
    sitemaps: (maps.sitemap ?? []).map((s) => ({ path: s.path ?? '', errors: Number(s.errors ?? 0) || 0, warnings: Number(s.warnings ?? 0) || 0, lastDownloaded: s.lastDownloaded ?? null, isPending: !!s.isPending })),
  }
}

interface SearchAnalyticsRow { keys: string[]; clicks: number; impressions: number; position: number }

/**
 * One Search Console searchAnalytics read for our own domain property (LIVE-4540, the Insights Search tab). The
 * caller fixes the dimensions and dates; only those, a row limit and a type of "web" are sent.
 */
export async function querySearchAnalytics(ask: { startDate: string; endDate: string; dimensions: Array<'query' | 'page' | 'date'>; rowLimit: number }): Promise<SearchAnalyticsRow[]> {
  const token = await googleToken(GSC_SCOPE)
  const json = await googleJson(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(SEARCH_CONSOLE_SITE)}/searchAnalytics/query`, token, {
    method: 'POST',
    body: JSON.stringify({ startDate: ask.startDate, endDate: ask.endDate, dimensions: ask.dimensions, rowLimit: Math.min(Math.max(1, ask.rowLimit), 5000), type: 'web' }),
  }) as { rows?: Array<{ keys?: string[]; clicks?: number; impressions?: number; position?: number }> }
  return (json.rows ?? []).map((r) => ({ keys: r.keys ?? [], clicks: r.clicks ?? 0, impressions: r.impressions ?? 0, position: r.position ?? 0 }))
}

/** Resubmit a sitemap (Search Console's own "ping"). Only our own sitemap URL is ever sent. */
export async function resubmitSitemap(path: string = SITEMAP_URL): Promise<boolean> {
  if (!/^https:\/\/frequencylocal\.com\/[a-z0-9/_.-]*sitemap[a-z0-9/_.-]*\.xml$/i.test(path)) return false
  try {
    const token = await googleToken(GSC_SCOPE)
    await googleJson(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(SEARCH_CONSOLE_SITE)}/sitemaps/${encodeURIComponent(path)}`, token, { method: 'PUT' })
    return true
  } catch {
    return false
  }
}
