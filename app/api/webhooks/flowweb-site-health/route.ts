// FlowWeb site-health pull (LIVE-3220). FlowWeb's daemon POSTs `{ "days": n }` here once a day, signed as
// /api/webhooks/flowweb-outcomes is (hex HMAC-SHA256 of `${x-flowweb-timestamp}.${body}` in
// x-flowweb-signature). The secret is FLOWWEB_SITE_HEALTH_SECRET, falling back to the shared outcomes secret
// (lib/flowweb/secret.ts, SCAN-1239), so nothing new is needed the day this ships. It answers the growth
// snapshot for that window and a 28-day baseline, shaped by lib/flowweb/site-health.ts: counts and
// code-authored sentences only. Until the secret is set every request is refused (401). FAIL-LOUD: a failed
// or malformed read answers 500, never zeros, because FlowWeb would read zeros as a collapse.

import { NextResponse } from 'next/server'
import { readCappedText } from '@/lib/net/capped-body'
import { verifySignature } from '@/lib/flowweb/claim'
import { flowwebSecret } from '@/lib/flowweb/secret'
import { clientIp, rateLimitOk, tooMany } from '@/lib/rate-limit'
import { growthSnapshotSchema } from '@/lib/analytics/growth'
import { parseSiteHealthRequest, siteHealthOf, supportOf, type SupportTicketRow } from '@/lib/flowweb/site-health'
import { createAdminClient } from '@/lib/supabase/admin'
import { log } from '@/lib/log'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const MAX_BODY_BYTES = 4 * 1024

export async function POST(req: Request) {
  if (!(await rateLimitOk('flowweb-site-health', clientIp(req), 60, '1 m', { whenUnconfigured: 'allow' }))) return tooMany()
  const secret = flowwebSecret('site_health')
  const body = await readCappedText(req, MAX_BODY_BYTES)
  if (body === null) return NextResponse.json({ error: 'payload too large' }, { status: 413 })
  const ts = req.headers.get('x-flowweb-timestamp') ?? ''
  const sig = req.headers.get('x-flowweb-signature') ?? ''
  if (!verifySignature(secret, ts, body, sig)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  let raw: unknown
  try {
    raw = body.trim() ? JSON.parse(body) : {}
  } catch {
    return NextResponse.json({ error: 'the body is not JSON' }, { status: 400 })
  }
  const parsed = parseSiteHealthRequest(raw)
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 })

  const db = createAdminClient()
  const rpc = (db.rpc as unknown as (name: string, args: { _days: number }) => Promise<{ data: unknown; error: { message?: string } | null }>).bind(db)
  const [cur, base] = await Promise.all([
    rpc('analytics_growth_snapshot', { _days: parsed.days }),
    rpc('analytics_growth_snapshot', { _days: parsed.baselineDays }),
  ])
  if (cur.error || base.error) return fail(cur.error?.message ?? base.error?.message ?? 'snapshot read failed')
  const c = growthSnapshotSchema.safeParse(cur.data)
  const b = growthSnapshotSchema.safeParse(base.data)
  if (!c.success || !b.success) return fail('the growth snapshot does not match its contract')
  // LIVE-4988: the support signal. Closed keys only (no subject, message or member). A failed read is null,
  // never an empty list, so FlowWeb cannot read an outage as "no tickets".
  const now = new Date()
  const since = new Date(now.getTime() - parsed.baselineDays * 86_400_000).toISOString()
  const tickets = await db
    .from('support_tickets')
    .select('ref, type, priority, status, page_url, created_at')
    .or(`status.in.(open,in_progress,waiting),created_at.gte."${since}"`)
    .order('created_at', { ascending: false })
    .limit(200)
  if (tickets.error) log.error('flowweb.site_health_support_failed', { error: tickets.error.message })
  const support = tickets.error ? null : supportOf((tickets.data ?? []) as SupportTicketRow[], now, parsed.days)
  log.info('flowweb.site_health', { days: parsed.days })
  return NextResponse.json(siteHealthOf(c.data, b.data, now, support))
}

function fail(reason: string) {
  log.error('flowweb.site_health_failed', { error: reason })
  return NextResponse.json({ error: 'read failed', reason }, { status: 500 })
}
