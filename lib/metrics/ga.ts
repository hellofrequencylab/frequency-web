import 'server-only'

// GA4 FOR THE SCOREBOARD (LIVE-4520). One read per request of the two GA4 reports the Insights dashboard
// needs: visits by day (12 weeks, for Real visitors and its line) and visits by channel (last 30 days).
//
// It signs in the way Site Watch does (lib/site-watch/google.ts: a key when one is set, else keyless through
// Vercel OIDC), which is the path that works in production. The older Insights Google tab reader needs a key
// that production does not hold. Report bodies come from the validated presets in lib/analytics/ga-report.ts,
// production host only, so referral spam and preview hosts stay out.
//
// authz-delegated: server-only; callers are staff-gated admin pages. Nothing here takes input from a person.

import { cache } from 'react'
import { gaReportRequest, parseGaReportAsk, shapeGaReport } from '@/lib/analytics/ga-report'
import { runGaReportBodies } from '@/lib/site-watch/google'
import { isDatacenterTown } from '@/lib/site-watch/rules'

interface GaChannelRow {
  channel: string
  sessions: number
  engaged: number
}

interface GaTraffic {
  /** Pacific property days (YYYY-MM-DD) to engaged sessions, and to all sessions. */
  engagedByDay: ReadonlyMap<string, number>
  sessionsByDay: ReadonlyMap<string, number>
  /** Last 30 days by GA's default channel group, most engaged first. */
  channels: GaChannelRow[]
  notes: string[]
}

const gaDay = (v: string) => (/^\d{8}$/.test(v) ? `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}` : null)

/** Null when GA4 could not be read; the caller shows "not available". */
export const readGaTraffic = cache(async (): Promise<GaTraffic | null> => {
  const ask = parseGaReportAsk({
    reports: [
      { report: 'days', start: '90daysAgo', end: 'yesterday', limit: 200 },
      { report: 'channels', start: '30daysAgo', end: 'yesterday', limit: 20, orderBy: { name: 'engagedSessions', desc: true } },
    ],
  })
  if (!ask.ok) return null
  try {
    const { answers } = await runGaReportBodies(ask.reports.map((spec) => (host: string) => gaReportRequest(spec, host)))
    const [days, channels] = ask.reports.map((spec, i) => shapeGaReport(spec, answers[i]))
    const engagedByDay = new Map<string, number>()
    const sessionsByDay = new Map<string, number>()
    // days preset: date, then sessions, engagedSessions, totalUsers, newUsers.
    for (const row of days.rows) {
      const day = gaDay(String(row[0]))
      if (!day) continue
      sessionsByDay.set(day, Number(row[1]) || 0)
      engagedByDay.set(day, Number(row[2]) || 0)
    }
    // channels preset: sessionDefaultChannelGroup, then sessions, engagedSessions, ...
    const channelRows = channels.rows
      .map((r) => ({ channel: String(r[0]) || '(not set)', sessions: Number(r[1]) || 0, engaged: Number(r[2]) || 0 }))
      .filter((r) => r.sessions > 0)
    return { engagedByDay, sessionsByDay, channels: channelRows, notes: [...days.notes, ...channels.notes].filter((n) => !n.includes('key events')) }
  } catch {
    return null
  }
})

interface GaPlaceRow {
  name: string
  sessions: number
  engaged: number
}

interface GaPlaces {
  /** Last 30 days, most engaged first. */
  landingPages: GaPlaceRow[]
  /** Last 30 days, datacenter towns left out (they are crawlers, not people). */
  cities: GaPlaceRow[]
  /** Sessions from datacenter towns that were left out of `cities`. */
  datacenterSessions: number
  notes: string[]
}

/** Landing pages and towns for the Traffic tab (LIVE-4521). Null when GA4 could not be read. */
export const readGaPlaces = cache(async (): Promise<GaPlaces | null> => {
  const ask = parseGaReportAsk({
    reports: [
      { report: 'landing_pages', start: '30daysAgo', end: 'yesterday', limit: 25, orderBy: { name: 'engagedSessions', desc: true } },
      { report: 'cities', start: '30daysAgo', end: 'yesterday', limit: 60, orderBy: { name: 'engagedSessions', desc: true } },
    ],
  })
  if (!ask.ok) return null
  try {
    const { answers } = await runGaReportBodies(ask.reports.map((spec) => (host: string) => gaReportRequest(spec, host)))
    const [landing, cities] = ask.reports.map((spec, i) => shapeGaReport(spec, answers[i]))
    // landing_pages preset: landingPage, then sessions, engagedSessions, ...
    const landingPages = landing.rows
      .map((r) => ({ name: String(r[0]) || '(not set)', sessions: Number(r[1]) || 0, engaged: Number(r[2]) || 0 }))
      .filter((r) => r.sessions > 0)
    // cities preset: city, region, then sessions, engagedSessions, totalUsers.
    let datacenterSessions = 0
    const towns: GaPlaceRow[] = []
    for (const r of cities.rows) {
      const city = String(r[0]) || '(not set)'
      const sessions = Number(r[2]) || 0
      if (isDatacenterTown(city)) { datacenterSessions += sessions; continue }
      if (sessions > 0) towns.push({ name: r[1] ? `${city}, ${String(r[1])}` : city, sessions, engaged: Number(r[3]) || 0 })
    }
    return { landingPages, cities: towns, datacenterSessions, notes: [...landing.notes, ...cities.notes].filter((n) => !n.includes('key events')) }
  } catch {
    return null
  }
})
