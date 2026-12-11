// SITE WATCH RULES (OPS-SW-1). Pure: signals in, findings out. No I/O, no clock reads except the `now`
// the caller passes, so every threshold is pinned by rules.test.ts. Each rule compares a number with
// its OWN recent baseline (yesterday vs the prior two weeks, last week vs the three before) instead of
// a fixed target, so the watch fits a small site today and a bigger one later without retuning.
//
// A finding's fingerprint is stable for the same problem, so a run that sees it again updates one row
// instead of filing a duplicate, and a run that stops seeing it resolves it.

export type Severity = 'info' | 'warn' | 'critical'

export interface Finding {
  fingerprint: string
  kind: string
  severity: Severity
  title: string
  detail: string
  evidence: Record<string, unknown>
  /** A safe fix the runner may apply by itself. Anything not named here is report-only. */
  autoFix?: 'resubmit_sitemap' | 'indexnow_ping'
}

/** One day of GA4 totals (property calendar date, yyyymmdd). */
export interface GaDay { date: string; sessions: number; engagedSessions: number; keyEvents: number }

export interface Signals {
  ga?: {
    days: GaDay[]
    /** Yesterday's users by city, for the bot share. */
    cities: Array<{ city: string; users: number; engagedSessions: number }>
    /** Last 7 days of paid traffic: cost and key events by Ads campaign. */
    ads: Array<{ campaign: string; cost: number; clicks: number; keyEvents: number }>
    /** Key events by name, last 7 days vs the 21 before. */
    keyEventsByName: Array<{ name: string; last7: number; prior21: number }>
  }
  gsc?: {
    days: Array<{ date: string; clicks: number; impressions: number }>
    sitemaps: Array<{ path: string; errors: number; warnings: number; lastDownloaded: string | null; isPending: boolean }>
  }
  vitals?: Array<{ path: string; metric: 'LCP' | 'INP' | 'CLS'; samples: number; p75: number; priorP75: number | null }>
  rageClicks?: Array<{ path: string; count: number }>
  email?: { sent: number; bounced: number; complained: number; delayed: number }
  outreach?: { sent: number; bounced: number }
  payments?: { failed: number; disputes: number }
  crons?: Array<{ job: string; state: 'fresh' | 'stale' | 'unreported'; ageMin: number | null; windowMin: number | null }>
  queue?: { lagMinutes: number | null }
  signups?: { last3d: number; prior14d: number }
  qrDatacenter?: { scans: number; cities: string[] }
  probes?: Array<{ url: string; status: number; ms: number; missingHeaders: string[] }>
  /** HYG-268: what the site itself recorded this week for each GA4 key event, to check Google receives it. */
  conversions?: Array<{ label: string; ga: string; last7: number }>
  /** HYG-264: the official AI-search guidance pages the weekly discovery-guidance-watch reads. */
  guidance?: Array<{ id: string; url: string; reviewRequired: boolean; lastSuccess: string | null }>
}

/** Towns that are, for this site's audience, datacenters: cloud regions and the crawler and mail-scanner
 *  fleets that live in them. A San Diego community site has no real members there. Used to estimate the
 *  bot share of GA4 users and to keep scans from these towns out of the scan count. */
const DATACENTER_TOWNS: readonly string[] = [
  'Ashburn', 'Boardman', 'Boydton', 'Council Bluffs', 'Flint Hill', 'Leesburg', 'Lenoir', 'Moses Lake',
  'Prineville', 'Pryor', 'The Dalles', 'Singapore', 'Frankfurt am Main',
]

export function isDatacenterTown(city: string | null | undefined): boolean {
  if (!city) return false
  const c = city.trim().toLowerCase()
  return DATACENTER_TOWNS.some((t) => t.toLowerCase() === c)
}

const GUIDANCE_LABEL: Record<string, string> = {
  google_ai_features: "Google's guide to AI features in Search",
  google_search_analytics: "Google's Search Console query docs",
  bing_ai_visibility: "Bing's AI visibility guide",
}

const median = (xs: number[]): number => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const pct = (n: number) => `${Math.round(n * 100)}%`
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

function gaRules(ga: NonNullable<Signals['ga']>, out: Finding[]) {
  const days = [...ga.days].sort((a, b) => a.date.localeCompare(b.date))
  const last = days[days.length - 1]
  const prior = days.slice(-15, -1)
  if (last && prior.length >= 7) {
    const base = median(prior.map((d) => d.sessions))
    if (last.sessions === 0 && base >= 5) {
      out.push({ fingerprint: 'ga:no-data', kind: 'ga.no_data', severity: 'critical', title: 'GA4 recorded no sessions yesterday', detail: `Usually about ${Math.round(base)} a day. The Google tag may be broken or blocked; check the live site for the gtag request.`, evidence: { date: last.date, baseline: base } })
    } else if (base > 0 && last.sessions >= Math.max(50, base * 3)) {
      const engagedRate = last.sessions ? last.engagedSessions / last.sessions : 0
      // Judge the spike against the site's own engagement, not a fixed 10%: real visitors here engage about a
      // third of the time, so a spike engaging at under half that rate is mostly crawlers (HYG-263).
      const priorSessions = sum(prior.map((d) => d.sessions))
      const baseRate = priorSessions ? sum(prior.map((d) => d.engagedSessions)) / priorSessions : 0
      const botShaped = engagedRate < Math.max(0.1, baseRate / 2)
      const extraEngaged = Math.max(0, last.engagedSessions - Math.round(base * baseRate))
      out.push({
        fingerprint: `ga:spike:${last.date}`, kind: 'ga.traffic_spike', severity: botShaped ? 'info' : 'warn',
        title: `Traffic spike: ${last.sessions} sessions yesterday (usual ${Math.round(base)})`,
        detail: botShaped
          ? `Only ${pct(engagedRate)} engaged (usually ${pct(baseRate)}), so most of it is crawlers; about ${extraEngaged} more real visits than a normal day.`
          : `${pct(engagedRate)} engaged (usually ${pct(baseRate)}), so this looks like real people. Find the source in GA4 Acquisition.`,
        evidence: { date: last.date, sessions: last.sessions, engagedSessions: last.engagedSessions, baseline: base, baselineEngagedRate: baseRate },
      })
    }
  }
  // Key events drop: a week well under the three before it.
  for (const k of ga.keyEventsByName) {
    const weekly = k.prior21 / 3
    if (weekly >= 3 && k.last7 < weekly * 0.4) {
      out.push({ fingerprint: `ga:key-drop:${k.name}`, kind: 'ga.key_event_drop', severity: 'warn', title: `${k.name} fell to ${k.last7} this week (usual ${Math.round(weekly)})`, detail: 'A key event fell by more than half. Check the flow still works end to end and that the event still fires.', evidence: { ...k, weeklyBaseline: weekly } })
    }
  }
  // Bot share of yesterday's users.
  const users = sum(ga.cities.map((c) => c.users))
  const dc = ga.cities.filter((c) => isDatacenterTown(c.city))
  const dcUsers = sum(dc.map((c) => c.users))
  if (users >= 20 && dcUsers / users >= 0.4) {
    out.push({ fingerprint: 'ga:bot-share', kind: 'ga.bot_share', severity: 'info', title: `${pct(dcUsers / users)} of yesterday's GA4 users came from datacenter towns`, detail: `${dcUsers} of ${users} users were in ${dc.map((c) => c.city).slice(0, 6).join(', ')}. They are crawlers, not people; the real count is about ${users - dcUsers}.`, evidence: { users, datacenterUsers: dcUsers, towns: dc.map((c) => c.city) } })
  }
  // Paid traffic that buys clicks and no outcomes.
  const cost = sum(ga.ads.map((a) => a.cost))
  const adKeys = sum(ga.ads.map((a) => a.keyEvents))
  if (cost >= 40 && adKeys === 0) {
    out.push({ fingerprint: 'ads:no-conversions', kind: 'ads.no_conversions', severity: 'warn', title: `Ads spent $${cost.toFixed(0)} this week with no key events`, detail: 'Paid clicks are landing but nobody signs up, RSVPs or leaves a lead. Check the landing pages and the imported GA4 conversions in Ads.', evidence: { cost, clicks: sum(ga.ads.map((a) => a.clicks)), campaigns: ga.ads.map((a) => a.campaign) } })
  }
}

function gscRules(gsc: NonNullable<Signals['gsc']>, now: Date, out: Finding[]) {
  const days = [...gsc.days].sort((a, b) => a.date.localeCompare(b.date))
  if (days.length >= 21) {
    const last7 = sum(days.slice(-7).map((d) => d.clicks))
    const prior = days.slice(-28, -7)
    const weekly = (sum(prior.map((d) => d.clicks)) / prior.length) * 7
    if (weekly >= 10 && last7 < weekly * 0.5) {
      out.push({ fingerprint: 'gsc:clicks-drop', kind: 'gsc.clicks_drop', severity: 'warn', title: `Google search clicks fell to ${last7} this week (usual ${Math.round(weekly)})`, detail: 'Check Search Console Pages for new "not indexed" reasons and Performance for the queries that dropped.', evidence: { last7, weekly } })
    }
  }
  for (const s of gsc.sitemaps) {
    const ageDays = s.lastDownloaded ? (now.getTime() - Date.parse(s.lastDownloaded)) / 86_400_000 : Infinity
    if (s.errors > 0) {
      out.push({ fingerprint: `gsc:sitemap-errors:${s.path}`, kind: 'gsc.sitemap_errors', severity: 'warn', title: `Search Console reports ${s.errors} sitemap error${s.errors === 1 ? '' : 's'}`, detail: `Sitemap ${s.path}. Resubmitted automatically; if it stays, open Sitemaps in Search Console.`, evidence: { ...s }, autoFix: 'resubmit_sitemap' })
    } else if (ageDays > 7 && !s.isPending) {
      out.push({ fingerprint: `gsc:sitemap-stale:${s.path}`, kind: 'gsc.sitemap_stale', severity: 'info', title: 'Google has not read the sitemap in over a week', detail: `Sitemap ${s.path}. Resubmitted automatically.`, evidence: { ...s, ageDays: Number.isFinite(ageDays) ? Math.round(ageDays) : null }, autoFix: 'resubmit_sitemap' })
    }
  }
}

function vitalsRules(vitals: NonNullable<Signals['vitals']>, out: Finding[]) {
  const POOR = { LCP: 4000, INP: 500, CLS: 0.25 } as const
  const NEEDS = { LCP: 2500, INP: 200, CLS: 0.1 } as const
  for (const v of vitals) {
    if (v.samples < 20) continue
    const fmt = (n: number) => (v.metric === 'CLS' ? n.toFixed(2) : `${(n / 1000).toFixed(1)} s`)
    if (v.p75 > POOR[v.metric]) {
      out.push({ fingerprint: `vitals:poor:${v.metric}:${v.path}`, kind: 'vitals.poor', severity: 'warn', title: `${v.path} ${v.metric} is poor for real visitors (${fmt(v.p75)} at p75)`, detail: `Google's line for poor is ${fmt(POOR[v.metric])}. Measured from ${v.samples} visits in the last day.`, evidence: { ...v } })
    } else if (v.priorP75 !== null && v.p75 > NEEDS[v.metric] && v.p75 > v.priorP75 * 1.5) {
      out.push({ fingerprint: `vitals:regress:${v.metric}:${v.path}`, kind: 'vitals.regression', severity: 'warn', title: `${v.path} ${v.metric} got slower (${fmt(v.priorP75)} to ${fmt(v.p75)})`, detail: 'Compare the last deploys that touched this page.', evidence: { ...v } })
    }
  }
}

export function evaluate(s: Signals, now: Date = new Date()): Finding[] {
  const out: Finding[] = []
  if (s.ga) gaRules(s.ga, out)
  if (s.gsc) gscRules(s.gsc, now, out)
  if (s.vitals) vitalsRules(s.vitals, out)

  for (const r of s.rageClicks ?? []) {
    if (r.count >= 5) out.push({ fingerprint: `ux:rage:${r.path}`, kind: 'ux.rage_clicks', severity: 'info', title: `${r.count} rage clicks on ${r.path} in the last day`, detail: 'People tapped the same spot over and over. Something there looks clickable and is not, or is slow to answer.', evidence: { ...r } })
  }

  if (s.email && s.email.sent >= 50) {
    const bounce = s.email.bounced / s.email.sent
    const complaint = s.email.complained / s.email.sent
    if (bounce >= 0.02) out.push({ fingerprint: 'email:bounce-rate', kind: 'email.bounce_rate', severity: bounce >= 0.05 ? 'critical' : 'warn', title: `Email bounce rate is ${(bounce * 100).toFixed(1)}% this week`, detail: 'Above 2% hurts the sending domain. Find the campaign or list the bounces came from and clean it.', evidence: { ...s.email } })
    if (complaint >= 0.001) out.push({ fingerprint: 'email:complaints', kind: 'email.complaints', severity: 'critical', title: `${s.email.complained} spam complaint${s.email.complained === 1 ? '' : 's'} this week`, detail: 'Above 0.1% Gmail starts filtering everything from the domain. Complainers are suppressed already; check what they were sent.', evidence: { ...s.email } })
    if (s.email.delayed / s.email.sent >= 0.1) out.push({ fingerprint: 'email:delayed', kind: 'email.delayed', severity: 'info', title: `${s.email.delayed} emails were delayed this week`, detail: 'Receiving servers are slowing mail down, often an early reputation sign.', evidence: { ...s.email } })
  }
  if (s.outreach && s.outreach.sent >= 20 && s.outreach.bounced / s.outreach.sent >= 0.03) {
    out.push({ fingerprint: 'outreach:bounce-rate', kind: 'outreach.bounce_rate', severity: 'warn', title: `Outreach inboxes bounced ${(100 * s.outreach.bounced / s.outreach.sent).toFixed(1)}% this week`, detail: 'Gmail inboxes pause themselves on bounces; check the list the sequence draws from.', evidence: { ...s.outreach } })
  }
  if (s.payments) {
    if (s.payments.disputes > 0) out.push({ fingerprint: 'stripe:disputes', kind: 'stripe.dispute', severity: 'critical', title: `${s.payments.disputes} payment dispute${s.payments.disputes === 1 ? '' : 's'} opened this week`, detail: 'Answer it in Stripe before the deadline.', evidence: { ...s.payments } })
    if (s.payments.failed > 0) out.push({ fingerprint: 'stripe:failed', kind: 'stripe.failed_payments', severity: 'warn', title: `${s.payments.failed} payment${s.payments.failed === 1 ? '' : 's'} failed this week`, detail: 'Stripe retries cards on its own schedule. Check Payments in Stripe for anyone who needs a nudge.', evidence: { ...s.payments } })
  }
  for (const g of s.guidance ?? []) {
    // HYG-264: the watch only flags a changed page; until now nobody saw the flag, so it stayed set for good
    // and a second change could never be noticed. Shown here with a Mark reviewed button on /admin/site-watch.
    if (g.reviewRequired) out.push({ fingerprint: `guidance:review:${g.id}`, kind: 'guidance.review', severity: 'info', title: `${GUIDANCE_LABEL[g.id] ?? g.id} changed`, detail: `The page's text is different from the copy we last checked against. Read it for anything that changes how the site should show up in AI search, then mark it reviewed. ${g.url}`, evidence: { ...g } })
  }
  for (const c of s.crons ?? []) {
    if (c.state === 'stale') out.push({ fingerprint: `cron:stale:${c.job}`, kind: 'cron.stale', severity: c.job === 'indexnow' ? 'info' : 'warn', title: `The ${c.job} job has not succeeded on time`, detail: `Last success ${c.ageMin ?? '?'} min ago; it should run every ${c.windowMin ?? '?'} min. Check Vercel logs for the route.`, evidence: { ...c }, ...(c.job === 'indexnow' ? { autoFix: 'indexnow_ping' as const } : {}) })
  }
  if (s.queue && s.queue.lagMinutes !== null && s.queue.lagMinutes >= 15) {
    out.push({ fingerprint: 'queue:lag', kind: 'queue.lag', severity: 'critical', title: `Email and job queue is ${Math.round(s.queue.lagMinutes)} minutes behind`, detail: 'process-queue is not draining. Check its cron and the Vercel logs.', evidence: { ...s.queue } })
  }
  if (s.signups && s.signups.prior14d >= 14 && s.signups.last3d === 0) {
    out.push({ fingerprint: 'signups:stopped', kind: 'signups.stopped', severity: 'critical', title: 'No new sign-ups in 3 days', detail: `There were ${s.signups.prior14d} in the two weeks before. Try signing up as a stranger.`, evidence: { ...s.signups } })
  }
  if (s.qrDatacenter && s.qrDatacenter.scans >= 3) {
    out.push({ fingerprint: 'qr:datacenter', kind: 'bots.qr_datacenter', severity: 'info', title: `${s.qrDatacenter.scans} code scans in the last day came from datacenter towns`, detail: `Mail scanners open links in outreach emails (${s.qrDatacenter.cities.join(', ')}). They are left out of scan counts.`, evidence: { ...s.qrDatacenter } })
  }
  for (const p of s.probes ?? []) {
    if (p.status !== 200) out.push({ fingerprint: `probe:status:${p.url}`, kind: 'uptime.down', severity: 'critical', title: `${p.url} answered ${p.status || 'nothing'}`, detail: 'A key public page is not loading for visitors.', evidence: { ...p } })
    else if (p.ms >= 5000) out.push({ fingerprint: `probe:slow:${p.url}`, kind: 'uptime.slow', severity: 'warn', title: `${p.url} took ${(p.ms / 1000).toFixed(1)} s to answer`, detail: 'Server response alone, before the page renders.', evidence: { ...p } })
    if (p.missingHeaders.length) out.push({ fingerprint: `probe:headers:${p.url}`, kind: 'security.headers', severity: 'warn', title: `${p.url} is missing ${p.missingHeaders.join(', ')}`, detail: 'Security headers set in next.config.ts or proxy.ts went missing.', evidence: { ...p } })
  }

  // TRACKING PARITY (HYG-268). Google Ads optimizes on the GA4 key events it imports (sign_up, generate_lead,
  // event_rsvp, purchase), so a conversion the site records but Google never sees is spend steered blind. Compare
  // this week's first-party count with GA4's. Zero in GA4 is a break (not starred as a key event, or the mirror is
  // not firing); a big shortfall is expected in part (consent declines, browsers that never loaded the tag) and
  // reads as info. Only judged once the site itself recorded a few, so a quiet week says nothing.
  if (s.ga && s.conversions) {
    for (const c of s.conversions) {
      if (c.last7 < 3) continue
      const seen = s.ga.keyEventsByName.find((k) => k.name === c.ga)?.last7 ?? 0
      if (seen === 0) {
        out.push({ fingerprint: `tracking:missing:${c.ga}`, kind: 'tracking.missing', severity: 'warn', title: `Google counted no ${c.ga} this week; the site recorded ${c.last7} ${c.label}`, detail: `Check GA4 Admin > Events that ${c.ga} is marked as a key event, then that the server mirror still fires (lib/analytics/track.ts). Ads cannot learn from a conversion Google never sees.`, evidence: { ...c, ga4: seen } })
      } else if (seen < c.last7 * 0.3) {
        out.push({ fingerprint: `tracking:gap:${c.ga}`, kind: 'tracking.gap', severity: 'info', title: `Google saw ${seen} of ${c.last7} ${c.label} this week`, detail: `Some gap is normal (visitors who declined analytics, browsers that never loaded the tag). Under a third is worth a look: check the door that produced most of them still sends ${c.ga} with the visitor's _ga cookie.`, evidence: { ...c, ga4: seen } })
      }
    }
  }

  // Deterministic order: worst first, then by fingerprint.
  const rank: Record<Severity, number> = { critical: 0, warn: 1, info: 2 }
  return out.sort((a, b) => rank[a.severity] - rank[b.severity] || a.fingerprint.localeCompare(b.fingerprint))
}

/** p75 of a list of numbers (nearest rank). */
export function p75(values: number[]): number {
  if (!values.length) return 0
  const s = [...values].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.ceil(0.75 * s.length) - 1)]
}

export const REQUIRED_HEADERS = ['strict-transport-security', 'x-content-type-options', 'content-security-policy'] as const
