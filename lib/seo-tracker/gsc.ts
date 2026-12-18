import 'server-only'

// OUR SEARCH CONSOLE QUERIES (LIVE-4540). The last 28 days of Google searches that showed our site, against the 28
// days before, by query and by page. Search Console data lags about two days, so both windows end two days ago.
// The click and impression totals live on the Traffic tab (lib/metrics); this reads only queries and pages.
//
// authz-delegated: server-only; callers are staff-gated admin pages and the cron. Nothing here takes input from a person.

import { cache } from 'react'
import { querySearchAnalytics } from '@/lib/site-watch/google'
import { compareWindows, type QueryChange, type QueryWindowRow } from './core'

const DAY = 86_400_000
const ymd = (d: Date) => d.toISOString().slice(0, 10)

function windows(now: Date) {
  const end = new Date(now.getTime() - 2 * DAY)
  const start = new Date(end.getTime() - 27 * DAY)
  const prevEnd = new Date(start.getTime() - DAY)
  const prevStart = new Date(prevEnd.getTime() - 27 * DAY)
  return { current: { startDate: ymd(start), endDate: ymd(end) }, previous: { startDate: ymd(prevStart), endDate: ymd(prevEnd) } }
}

const toRows = (rows: Awaited<ReturnType<typeof querySearchAnalytics>>): QueryWindowRow[] =>
  rows.map((r) => ({ query: r.keys[0] ?? '', clicks: r.clicks, impressions: r.impressions, position: Math.round(r.position * 10) / 10 })).filter((r) => r.query)

interface SearchConsoleQueries {
  range: { startDate: string; endDate: string }
  queries: QueryChange[]
  pages: QueryChange[]
}

/** Null when Search Console could not be read. */
export const readSearchQueries = cache(async (now: Date = new Date()): Promise<SearchConsoleQueries | null> => {
  const w = windows(now)
  try {
    const [q, qPrev, p, pPrev] = await Promise.all([
      querySearchAnalytics({ ...w.current, dimensions: ['query'], rowLimit: 1000 }),
      querySearchAnalytics({ ...w.previous, dimensions: ['query'], rowLimit: 1000 }),
      querySearchAnalytics({ ...w.current, dimensions: ['page'], rowLimit: 200 }),
      querySearchAnalytics({ ...w.previous, dimensions: ['page'], rowLimit: 200 }),
    ])
    return { range: w.current, queries: compareWindows(toRows(q), toRows(qPrev)), pages: compareWindows(toRows(p), toRows(pPrev)) }
  } catch {
    return null
  }
})
