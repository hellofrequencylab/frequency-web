import 'server-only'

// SITE WATCH RUNNER (OPS-SW-1). Once a day: read every source, evaluate the rules, keep one finding row per
// problem, apply the safe fixes, and email the Frequency team only when something NEW at warn or worse
// turns up. Vera's "site_health" answer and the admin page read the rows this writes.
//
// FAIL-SAFE: a source that fails becomes its own finding ("Site Watch could not read GA4") instead of
// silently shrinking the report, and its old findings are left as they were rather than resolved by a
// read that never happened. The run never throws.
//
// SAFE FIXES ONLY: resubmitting our own sitemap to Search Console and pinging IndexNow with URLs the
// sitemap already lists. Nothing here touches content, money, email lists or settings.

import { createAdminClient } from '@/lib/supabase/admin'
import { enqueueEmail, emailButton, emailKicker, emailShell } from '@/lib/email'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { palette } from '@/lib/theme/palette'
import { log, briefError } from '@/lib/log'
import { evaluate, type Finding, type Signals } from './rules'
import { readConversions, readCrons, readEmail, readPayments, readQrDatacenter, readQueue, readRageClicks, readSignups, readVitals, runProbes } from './collect'
import { readGa, readSearchConsole, resubmitSitemap } from './google'
import { readGuidanceReview } from '@/lib/ai/discovery-guidance-store'

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'
type Db = ReturnType<typeof createAdminClient>

/** Which source each finding kind comes from, so a failed read never resolves that source's findings. */
const SOURCE_OF_KIND: Array<[prefix: string, source: keyof Signals]> = [
  ['ga.', 'ga'], ['ads.', 'ga'], ['gsc.', 'gsc'], ['vitals.', 'vitals'], ['ux.', 'rageClicks'], ['email.', 'email'],
  ['outreach.', 'outreach'], ['stripe.', 'payments'], ['cron.', 'crons'], ['queue.', 'queue'], ['signups.', 'signups'], ['guidance.', 'guidance'], ['tracking.', 'conversions'],
]
const SOURCE_LABEL: Record<keyof Signals, string> = {
  ga: 'GA4 and Ads', gsc: 'Search Console', vitals: 'real-visitor page speed', rageClicks: 'rage clicks', email: 'email delivery',
  outreach: 'outreach inboxes', payments: 'Stripe payments', crons: 'cron health', queue: 'the job queue', signups: 'sign-ups',
  qrDatacenter: 'code scans', probes: 'the live self-check', guidance: 'AI search guidance pages', conversions: 'site conversion counts',
}

interface SiteWatchResult { sources: Record<string, string>; findings: number; newFindings: number; resolved: number; fixes: Array<{ action: string; ok: boolean }>; notified: number }

interface FindingRow { id: string; fingerprint: string; kind: string; status: string; seen_count: number; notified_at: string | null }
type Table = {
  select: (cols: string) => { in: (c: string, v: string[]) => PromiseLike<{ data: FindingRow[] | null; error: { message: string } | null }> }
  insert: (row: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }>
  update: (row: Record<string, unknown>) => { eq: (c: string, v: string) => PromiseLike<{ error: { message: string } | null }>; in: (c: string, v: string[]) => PromiseLike<{ error: { message: string } | null }> }
}
// The two Site Watch tables are not in the generated types yet (ADR-246); reach them through a narrow handle.
function table(db: Db, name: 'site_watch_findings' | 'site_watch_runs'): Table {
  const client = db as unknown as { from: (t: string) => Table }
  return client.from.bind(client)(name)
}

async function collect(db: Db, now: Date): Promise<{ signals: Signals; sources: Record<string, string> }> {
  const t = now.getTime()
  const readers: { [K in keyof Signals]?: () => Promise<Signals[K]> } = {
    ga: () => readGa(),
    gsc: () => readSearchConsole(now),
    vitals: () => readVitals(db, t),
    rageClicks: () => readRageClicks(db, t),
    email: () => readEmail(db, t),
    payments: () => readPayments(db, t),
    crons: () => readCrons(),
    queue: () => readQueue(),
    signups: () => readSignups(db, t),
    conversions: () => readConversions(db, t),
    qrDatacenter: () => readQrDatacenter(db, t),
    probes: () => runProbes(BASE_URL),
    guidance: () => readGuidanceReview(),
  }
  const signals: Signals = {}
  const sources: Record<string, string> = {}
  await Promise.all(Object.entries(readers).map(async ([name, read]) => {
    try {
      const value = await (read as () => Promise<unknown>)()
      ;(signals as Record<string, unknown>)[name] = value
      sources[name] = 'ok'
    } catch (e) {
      sources[name] = briefError(e).slice(0, 200)
    }
  }))
  return { signals, sources }
}

function sourceFindings(sources: Record<string, string>): Finding[] {
  return Object.entries(sources).filter(([, v]) => v !== 'ok').map(([name, why]) => ({
    fingerprint: `watch.source:${name}`, kind: `watch.source:${name}`, severity: 'warn' as const,
    title: `Site Watch could not read ${SOURCE_LABEL[name as keyof Signals] ?? name}`,
    detail: `The read failed (${why}). Findings from it are held as they were until it answers again.`,
    evidence: { source: name, error: why },
  }))
}

function sourceOf(kind: string): string | null {
  if (kind.startsWith('watch.source:')) return kind.slice('watch.source:'.length)
  return SOURCE_OF_KIND.find(([p]) => kind.startsWith(p))?.[1] ?? null
}

export async function runSiteWatch(opts: { now?: Date; dry?: boolean; indexNowPing?: () => Promise<boolean> } = {}): Promise<SiteWatchResult> {
  const now = opts.now ?? new Date()
  const started = Date.now()
  const db = createAdminClient()
  const { signals, sources } = await collect(db, now)
  const findings = [...sourceFindings(sources), ...evaluate(signals, now)]
  const result: SiteWatchResult = { sources, findings: findings.length, newFindings: 0, resolved: 0, fixes: [], notified: 0 }
  if (opts.dry) return result

  const findingsTable = table(db, 'site_watch_findings')
  const { data: existingRows } = await findingsTable.select('id, fingerprint, kind, status, seen_count, notified_at').in('status', ['open', 'fixed', 'muted', 'resolved'])
  const existing = new Map((existingRows ?? []).map((r) => [r.fingerprint, r]))

  // Safe fixes, at most once each per run.
  const fixFor = new Map<string, { action: string; ok: boolean; at: string }>()
  const wanted = new Set(findings.map((f) => f.autoFix).filter(Boolean))
  if (wanted.has('resubmit_sitemap')) {
    const ok = await resubmitSitemap().catch(() => false)
    result.fixes.push({ action: 'resubmit_sitemap', ok })
    fixFor.set('resubmit_sitemap', { action: 'Resubmitted the sitemap to Search Console', ok, at: now.toISOString() })
  }
  if (wanted.has('indexnow_ping') && opts.indexNowPing) {
    const ok = await opts.indexNowPing().catch(() => false)
    result.fixes.push({ action: 'indexnow_ping', ok })
    fixFor.set('indexnow_ping', { action: 'Sent the changed pages to IndexNow', ok, at: now.toISOString() })
  }

  const fresh: Finding[] = []
  for (const f of findings) {
    const fix = f.autoFix ? fixFor.get(f.autoFix) : undefined
    const prev = existing.get(f.fingerprint)
    const base = { kind: f.kind, severity: f.severity, title: f.title.slice(0, 300), detail: f.detail, evidence: f.evidence, last_seen_at: now.toISOString(), ...(fix ? { fix } : {}) }
    if (!prev) {
      const { error } = await findingsTable.insert({ ...base, fingerprint: f.fingerprint, status: fix?.ok ? 'fixed' : 'open', first_seen_at: now.toISOString() })
      if (!error) fresh.push(f)
      else log.warn('cron.site_watch.insert_failed', { fingerprint: f.fingerprint, error: error.message })
    } else {
      const status = prev.status === 'muted' ? 'muted' : fix?.ok ? 'fixed' : 'open'
      // A resolved problem that comes back is news again.
      if (prev.status === 'resolved') fresh.push(f)
      await findingsTable.update({ ...base, status, seen_count: prev.seen_count + 1, resolved_at: null, ...(prev.status === 'resolved' ? { notified_at: null, first_seen_at: now.toISOString() } : {}) }).eq('id', prev.id)
    }
  }
  result.newFindings = fresh.length

  // Resolve what this run no longer sees, only where the source answered.
  const seen = new Set(findings.map((f) => f.fingerprint))
  const toResolve = (existingRows ?? []).filter((r) => (r.status === 'open' || r.status === 'fixed') && !seen.has(r.fingerprint) && sources[sourceOf(r.kind) ?? ''] === 'ok').map((r) => r.id)
  if (toResolve.length) {
    await findingsTable.update({ status: 'resolved', resolved_at: now.toISOString() }).in('id', toResolve)
    result.resolved = toResolve.length
  }

  // Email the team about NEW warn/critical findings only. A finding that persists is in the admin page and
  // in Vera's answer; it is not re-sent every morning.
  const alert = fresh.filter((f) => f.severity !== 'info')
  if (alert.length) {
    result.notified = await notifyTeam(db, alert, findings.length)
    if (result.notified > 0) await findingsTable.update({ notified_at: now.toISOString() }).in('fingerprint', alert.map((f) => f.fingerprint))
  }

  await table(db, 'site_watch_runs').insert({
    ran_at: now.toISOString(), signals, sources, finding_count: findings.length, new_count: fresh.length, fixes: result.fixes, duration_ms: Date.now() - started,
  })
  // After the normal run, never on a dry run. One shared reducer includes guest, member,
  // approval and door check-in paths. Skip on a partial identity read and retry tomorrow.
  const withinBudget = () => Date.now() - started < 70_000
  if (withinBudget()) {
    try {
      const { loadHostHealth } = await import('@/lib/ops/host-health')
      const { recordHostMilestones } = await import('@/lib/ops/creator-milestones')
      await recordHostMilestones(await loadHostHealth(), withinBudget)
    } catch (err) {
      log.warn('site_watch.host_milestones_skipped', { error: briefError(err) })
    }
  }
  return result
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function digestHtml(alert: Finding[], total: number): string {
  const rows = alert.map((f) => `
    <div style="border-left:3px solid ${palette.emailBorderStrong};padding:2px 0 2px 14px;margin:0 0 16px;">
      <p data-fq="fq-muted" style="margin:0 0 2px;font-size:11px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:${palette.textMuted};">${f.severity === 'critical' ? 'Fix today' : 'Worth a look'}</p>
      <p data-fq="fq-p" style="margin:0 0 4px;font-size:16px;font-weight:700;color:${palette.text};">${escapeHtml(f.title)}</p>
      <p data-fq="fq-muted" style="margin:0;font-size:14px;color:${palette.textMuted};line-height:1.55;">${escapeHtml(f.detail)}</p>
    </div>`).join('')
  return `${emailKicker('Vera · Site Watch')}
    <p data-fq="fq-p" style="font-size:16px;color:${palette.text};line-height:1.6;margin:0 0 20px;">Morning. Site Watch found ${alert.length} new thing${alert.length === 1 ? '' : 's'} to look at (${total} open in all).</p>
    ${rows}
    ${emailButton('Open Site Watch', `${BASE_URL}/admin/site-watch`)}`
}

export function digestText(alert: Finding[], total: number): string {
  return [`Site Watch found ${alert.length} new thing${alert.length === 1 ? '' : 's'} to look at (${total} open in all).`, '',
    ...alert.flatMap((f) => [`${f.severity === 'critical' ? 'Fix today' : 'Worth a look'}: ${f.title}`, `  ${f.detail}`, '']),
    `Open Site Watch: ${BASE_URL}/admin/site-watch`].join('\n') + '\n'
}

async function notifyTeam(db: Db, alert: Finding[], total: number): Promise<number> {
  let sent = 0
  try {
    const { data: ops } = await db.from('profiles').select('id, auth_user_id').in('web_role', ['admin', 'janitor'])
    for (const p of (ops ?? []) as Array<{ id: string; auth_user_id: string | null }>) {
      if (!p.auth_user_id) continue
      const { data } = await db.auth.admin.getUserById(p.auth_user_id)
      const email = data?.user?.email
      if (!email) continue
      // An operational alert to staff about their own site: only the suppression list can stop it.
      const gate = await resolveSendGate(p.id, 'email', 'transactional', { email })
      if (!gate.allowed) continue
      const day = new Date().toISOString().slice(0, 10)
      const { enqueued } = await enqueueEmail({
        to: email,
        subject: `Site Watch: ${alert.length} new thing${alert.length === 1 ? '' : 's'} to look at`,
        html: emailShell(digestHtml(alert, total), { text: 'Sent to the Frequency team by Site Watch.', unsubscribe: false }),
        text: digestText(alert, total),
        tags: [{ name: 'site_watch', value: '1' }],
      }, { dedupeKey: `site_watch:${p.id}:${day}` })
      if (enqueued) sent += 1
    }
  } catch (e) {
    log.warn('cron.site_watch.notify_failed', { error: briefError(e) })
  }
  return sent
}

/** Vera's "site_health" answer: the open findings, worst first, in plain lines. */
export async function siteHealthSummary(db: Db = createAdminClient()): Promise<string> {
  const client = db as unknown as { from: (t: string) => { select: (c: string) => { in: (c: string, v: string[]) => { order: (c: string, o: { ascending: boolean }) => { limit: (n: number) => PromiseLike<{ data: Array<{ severity: string; title: string; status: string; last_seen_at: string }> | null; error: unknown }> } } } } }
  const runs = db as unknown as { from: (t: string) => { select: (c: string) => { order: (c: string, o: { ascending: boolean }) => { limit: (n: number) => PromiseLike<{ data: Array<{ ran_at: string; sources: Record<string, string> }> | null; error?: unknown }> } } } }
  const [{ data, error }, { data: lastRun, error: runError }] = await Promise.all([
    client.from.bind(client)('site_watch_findings').select('severity, title, status, last_seen_at').in('status', ['open', 'fixed']).order('last_seen_at', { ascending: false }).limit(40),
    runs.from.bind(runs)('site_watch_runs').select('ran_at, sources').order('ran_at', { ascending: false }).limit(1),
  ])
  if (error || runError) return 'Site Watch could not be read just now, so nothing is known about the site either way. Try again in a minute.'
  const run = lastRun?.[0]
  if (!run) return 'Site Watch has not run yet. It runs every morning at 4:30 AM Pacific.'
  const rank: Record<string, number> = { critical: 0, warn: 1, info: 2 }
  const rows = (data ?? []).sort((a, b) => (rank[a.severity] ?? 3) - (rank[b.severity] ?? 3))
  const down = Object.entries(run.sources ?? {}).filter(([, v]) => v !== 'ok').map(([k]) => k)
  const head = `Last check ${run.ran_at.slice(0, 16).replace('T', ' ')} UTC.${down.length ? ` Could not read: ${down.join(', ')}.` : ' Every source answered.'}`
  if (!rows.length) return `${head} Nothing open: traffic, search, speed, email, payments and crons all look normal.`
  const lines = rows.slice(0, 12).map((r) => `${r.severity === 'critical' ? 'Fix today' : r.severity === 'warn' ? 'Worth a look' : 'FYI'}${r.status === 'fixed' ? ' (auto-fixed)' : ''}: ${r.title}`)
  return `${head} ${rows.length} open finding${rows.length === 1 ? '' : 's'}: ${lines.join('; ')}. Full list at /admin/site-watch.`
}

export interface SiteWatchFindingView { fingerprint: string; kind: string; severity: 'info' | 'warn' | 'critical'; title: string; detail: string | null; status: string; first_seen_at: string; last_seen_at: string; seen_count: number; fix: { action?: string; ok?: boolean } | null }

/** The admin page's read: open and auto-fixed findings, worst first, plus the last run. */
export async function readSiteWatch(db: Db = createAdminClient()): Promise<{ findings: SiteWatchFindingView[]; lastRun: { ran_at: string; sources: Record<string, string>; fixes: Array<{ action: string; ok: boolean }> } | null }> {
  const c = db as unknown as { from: (t: string) => any } // eslint-disable-line @typescript-eslint/no-explicit-any
  const from = c.from.bind(c)
  // A failed read throws (LIVE-4815): an empty list here is shown as "nothing needs attention".
  const [found, ran] = await Promise.all([
    from('site_watch_findings').select('fingerprint, kind, severity, title, detail, status, first_seen_at, last_seen_at, seen_count, fix').in('status', ['open', 'fixed']).order('last_seen_at', { ascending: false }).limit(200),
    from('site_watch_runs').select('ran_at, sources, fixes').order('ran_at', { ascending: false }).limit(1),
  ])
  const rank: Record<string, number> = { critical: 0, warn: 1, info: 2 }
  if (found.error || ran.error) throw new Error(`Could not read Site Watch: ${(found.error ?? ran.error).message}`)
  const findings = ((found.data ?? []) as SiteWatchFindingView[]).sort((a, b) => (rank[a.severity] ?? 3) - (rank[b.severity] ?? 3))
  return { findings, lastRun: (ran.data ?? [])[0] ?? null }
}

/** HYG-264: close a guidance.review finding as soon as staff mark the page reviewed (the next run would too). */
export async function resolveGuidanceFinding(id: string, db: Db = createAdminClient()): Promise<void> {
  await table(db, 'site_watch_findings').update({ status: 'resolved', resolved_at: new Date().toISOString() }).eq('fingerprint', `guidance:review:${id}`)
}
