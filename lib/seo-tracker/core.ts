// SEO TRACKER CORE (LIVE-4540). Pure helpers behind the Insights Search tab and the weekly rank check: which domain
// a result belongs to, our best position in a result list, the competitor table, who keeps ranking above us, and
// the two Search Console windows compared. No I/O here, so every rule is unit tested.

/** Our own sites: the apex and every Space subdomain on it. */
const OUR_DOMAINS = ['frequencylocal.com'] as const

/** How deep the weekly check reads (Google results 1 to 100). */
export const RANK_DEPTH = 100
/** The most keywords one weekly check sends, so a runaway list can never run up the bill. */
export const MAX_ACTIVE_KEYWORDS = 200
/** How many of our best Search Console queries the weekly job adds to the watch list. */
const GSC_SEED_COUNT = 30

export const SAN_DIEGO = 'San Diego,California,United States'
export const UNITED_STATES = 'United States'

export type KeywordIntent = 'local' | 'host' | 'brand' | 'other'

export interface RankResult { position: number; domain: string; url: string; title: string }

export interface Competitor { domain: string; label: string }

/** A host lower-cased with any leading www. removed, or null when it is not a plausible host. */
export function bareHost(input: string): string | null {
  let host = input.trim().toLowerCase()
  if (!host) return null
  if (host.includes('://')) {
    try { host = new URL(host).hostname } catch { return null }
  }
  host = host.split('/')[0].split(':')[0].replace(/^www\./, '').replace(/\.$/, '')
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host) ? host : null
}

/** True when host is domain or a subdomain of it. */
export function hostMatches(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`)
}

export const isOurs = (host: string) => OUR_DOMAINS.some((d) => hostMatches(host, d))

/** The competitor a result host belongs to, the longest (most specific) domain winning. */
export function competitorFor(host: string, competitors: readonly Competitor[]): Competitor | null {
  let best: Competitor | null = null
  for (const c of competitors) if (hostMatches(host, c.domain) && (!best || c.domain.length > best.domain.length)) best = c
  return best
}

/** Our best (lowest) position in a result list, with its URL. */
export function ourBest(results: readonly RankResult[]): { position: number; url: string } | null {
  let best: RankResult | null = null
  for (const r of results) if (isOurs(r.domain) && (!best || r.position < best.position)) best = r
  return best ? { position: best.position, url: best.url } : null
}

/** A keyword typed by a person: trimmed, lower case, single spaces, 2 to 120 characters, or null. */
export function cleanKeyword(input: string): string | null {
  const k = input.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()
  return k.length >= 2 && k.length <= 120 ? k : null
}

/** Where a keyword is searched from: local searches from San Diego, the rest from the whole country. */
export const locationFor = (intent: KeywordIntent) => (intent === 'local' ? SAN_DIEGO : UNITED_STATES)

function toResult(position: unknown, domainOrUrl: unknown, url: unknown, title: unknown): RankResult | null {
  const pos = Number(position)
  const link = typeof url === 'string' ? url.slice(0, 2048) : ''
  const domain = bareHost(typeof domainOrUrl === 'string' && domainOrUrl ? domainOrUrl : link)
  if (!Number.isInteger(pos) || pos < 1 || pos > 200 || !domain || !/^https?:\/\//i.test(link)) return null
  return { position: pos, domain, url: link, title: typeof title === 'string' ? title.slice(0, 200) : '' }
}

const rows = (items: unknown): Array<Record<string, unknown>> =>
  Array.isArray(items) ? items.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []

const keep = (list: Array<RankResult | null>) => list.filter((r): r is RankResult => r !== null).sort((a, b) => a.position - b.position)

/**
 * The provider's organic result items, trimmed to what we keep. Anything malformed is dropped rather than trusted.
 * DataForSEO organic items carry type "organic", rank_group (position among organic results), domain, url, title.
 */
export function parseOrganicItems(items: unknown): RankResult[] {
  return keep(rows(items).filter((it) => it.type === 'organic').map((it) => toResult(it.rank_group, it.domain, it.url, it.title)))
}

/** Results as stored on seo_rank_checks.results (the RankResult shape), re-checked on the way out. */
export function parseStoredResults(items: unknown): RankResult[] {
  return keep(rows(items).map((it) => toResult(it.position, it.domain, it.url, it.title)))
}

/** Monday (UTC) of the week a date falls in, as YYYY-MM-DD. The weekly check runs once per such week. */
export function weekStart(d: Date): string {
  const day = (d.getUTCDay() + 6) % 7
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day)).toISOString().slice(0, 10)
}

export interface CheckRow { keyword: string; checkedOn: string; ourPosition: number | null; results: RankResult[] }

interface CompetitorStanding {
  domain: string
  label: string
  /** Keywords where they show anywhere in the results read. */
  ranked: number
  /** Keywords where they are on page one. */
  top10: number
  /** Keywords where their best result sits above ours (or we are not in the results at all). */
  aboveUs: number
  /** Average of their best position across the keywords they rank for. */
  avgPosition: number | null
}

/** One row per competitor, plus us first, from the latest check of each keyword. */
export function standings(checks: readonly CheckRow[], competitors: readonly Competitor[]): { us: CompetitorStanding; rivals: CompetitorStanding[] } {
  const tally = (label: string, domain: string, bestOf: (c: CheckRow) => number | null): CompetitorStanding => {
    let ranked = 0, top10 = 0, aboveUs = 0, sum = 0
    for (const c of checks) {
      const p = bestOf(c)
      if (p === null) continue
      ranked++; sum += p
      if (p <= 10) top10++
      if (c.ourPosition === null || p < c.ourPosition) aboveUs++
    }
    return { domain, label, ranked, top10, aboveUs, avgPosition: ranked ? Math.round((sum / ranked) * 10) / 10 : null }
  }
  const us = tally('Frequency', OUR_DOMAINS[0], (c) => c.ourPosition)
  us.aboveUs = 0
  const rivals = competitors.map((comp) =>
    tally(comp.label, comp.domain, (c) => {
      const hit = c.results.find((r) => hostMatches(r.domain, comp.domain))
      return hit ? hit.position : null
    }),
  ).sort((a, b) => b.aboveUs - a.aboveUs || b.top10 - a.top10 || a.label.localeCompare(b.label))
  return { us, rivals }
}

/**
 * Sites that are not ours and not a listed competitor but rank above us most often: the competitors you have not
 * listed yet. A site counts once per keyword.
 */
export function unlistedAboveUs(checks: readonly CheckRow[], competitors: readonly Competitor[], limit = 10): Array<{ domain: string; keywords: number }> {
  const counts = new Map<string, number>()
  for (const c of checks) {
    const cutoff = c.ourPosition ?? 11
    const seen = new Set<string>()
    for (const r of c.results) {
      if (r.position >= cutoff) break
      if (isOurs(r.domain) || competitorFor(r.domain, competitors) || seen.has(r.domain)) continue
      seen.add(r.domain)
      counts.set(r.domain, (counts.get(r.domain) ?? 0) + 1)
    }
  }
  return [...counts.entries()].map(([domain, keywords]) => ({ domain, keywords })).sort((a, b) => b.keywords - a.keywords || a.domain.localeCompare(b.domain)).slice(0, limit)
}

/** Week over week for one keyword: positive = moved up. Null when either week has no position. */
export function movement(now: number | null, before: number | null): number | null {
  return now === null || before === null ? null : before - now
}

export interface QueryWindowRow { query: string; clicks: number; impressions: number; position: number }

export interface QueryChange extends QueryWindowRow { prevPosition: number | null; prevClicks: number; prevImpressions: number }

/** Joins two Search Console windows by query, current window first. */
export function compareWindows(current: readonly QueryWindowRow[], previous: readonly QueryWindowRow[]): QueryChange[] {
  const prev = new Map(previous.map((r) => [r.query, r]))
  return current.map((r) => {
    const p = prev.get(r.query)
    return { ...r, prevPosition: p ? p.position : null, prevClicks: p?.clicks ?? 0, prevImpressions: p?.impressions ?? 0 }
  })
}

/** Biggest movers between two windows, by position, among queries with enough impressions to mean something. */
export function movers(rows: readonly QueryChange[], minImpressions = 10, limit = 5): { up: QueryChange[]; down: QueryChange[] } {
  const moved = rows.filter((r) => r.prevPosition !== null && r.impressions >= minImpressions)
  const delta = (r: QueryChange) => (r.prevPosition as number) - r.position
  return {
    up: moved.filter((r) => delta(r) >= 1).sort((a, b) => delta(b) - delta(a)).slice(0, limit),
    down: moved.filter((r) => delta(r) <= -1).sort((a, b) => delta(a) - delta(b)).slice(0, limit),
  }
}

/** Our Search Console queries worth adding to the watch list: most impressions, not already watched, not a URL. */
export function seedQueries(rows: readonly QueryWindowRow[], watched: ReadonlySet<string>, count = GSC_SEED_COUNT): string[] {
  const out: string[] = []
  for (const r of [...rows].sort((a, b) => b.impressions - a.impressions)) {
    const k = cleanKeyword(r.query)
    if (!k || watched.has(k) || /https?:|\.com\b|@/.test(k) || out.includes(k)) continue
    out.push(k)
    if (out.length >= count) break
  }
  return out
}
