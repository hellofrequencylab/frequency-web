// FlowWeb outcomes pull (LIVE-2255). FlowWeb's daemon POSTs `{ "since": ISO date }` here once a day, signed
// with FLOWWEB_OUTCOMES_SECRET as hex HMAC-SHA256 of `${x-flowweb-timestamp}.${body}` in
// x-flowweb-signature (the same scheme as /api/webhooks/flowweb-claim). It answers what became of the
// people FlowWeb's links reached, counted per utm_campaign + utm_content, plus this week's region numbers.
// Read-only and counts only: no name, email or profile id leaves. Until the secret is set every request is
// refused (401). FAIL-LOUD: a failed read answers 500, never zeros, because FlowWeb would learn from zeros.
// EMAIL-127: `outreach` adds one row per cold-outreach lead (drip enrollment): clicks by people, clicks by mail
// scanners, steps clicked, claimed, signed up. Those links carry utm_source=outreach, which `outcomes` never counted.
// Logic: lib/flowweb/outcomes.ts and lib/onboarding/region-metrics-load.ts.

import { NextResponse } from 'next/server'
import { readCappedText } from '@/lib/net/capped-body'
import { envStringOrNull } from '@/lib/env/string'
import { verifySignature } from '@/lib/flowweb/claim'
import { clientIp, rateLimitOk, tooMany } from '@/lib/rate-limit'
import { claimTokenOf, computeOutcomes, computeOutreachOutcomes, parseOutcomesRequest } from '@/lib/flowweb/outcomes'
import { loadRegionMetrics } from '@/lib/onboarding/region-metrics-load'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { createAdminClient } from '@/lib/supabase/admin'
import { log } from '@/lib/log'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** The body is read before the signature can be checked, so anything past this is refused unread rather than
 *  buffered, as the claim hook does (SEC-030, SCAN-1375). One item is a few KB of JSON. */
const MAX_OUTCOMES_BODY_BYTES = 64 * 1024

const ROW_CAP = 20_000

export async function POST(req: Request) {
  // Throttled per address before any work (SCAN-1239): the sender is one Mac, so this only ever refuses a
  // stranger. 'allow' when KV is unset: the signature below is the gate, this only bounds the noise.
  if (!(await rateLimitOk('flowweb-outcomes', clientIp(req), 120, '1 m', { whenUnconfigured: 'allow' }))) return tooMany()
  const secret = envStringOrNull('FLOWWEB_OUTCOMES_SECRET') ?? ''
  const body = await readCappedText(req, MAX_OUTCOMES_BODY_BYTES)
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
  const now = new Date()
  const parsed = parseOutcomesRequest(raw, now)
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const since = parsed.since.toISOString()

  const admin = createAdminClient()
  const rootId = await loadRootSpaceId()
  if (!rootId) return fail('the root Space is not set')
  const [leadRes, memRes] = await Promise.all([
    admin
      .from('contacts')
      .select('meta')
      .eq('space_id', rootId)
      .eq('meta->funnel->>utm_source', 'flowweb')
      .gte('created_at', since)
      .limit(ROW_CAP),
    admin
      .from('profiles')
      .select('id, meta, membership_tier')
      .eq('meta->funnel->>utm_source', 'flowweb')
      .gte('created_at', since)
      .limit(ROW_CAP),
  ])
  if (leadRes.error || memRes.error) return fail(leadRes.error?.message ?? memRes.error?.message ?? 'read failed')
  const members = memRes.data ?? []
  const memberIds = members.map((m) => m.id)
  const hostRes = memberIds.length
    ? await admin
        .from('events')
        .select('host_id')
        .in('host_id', memberIds)
        .eq('status', 'published')
        .limit(ROW_CAP)
    : { data: [], error: null }
  if (hostRes.error) return fail(hostRes.error.message)
  const hostIds = new Set((hostRes.data ?? []).map((e) => e.host_id).filter((x): x is string => !!x))

  const regions = await loadRegionMetrics(admin, now)
  if ('error' in regions) return fail(regions.error)

  const outreach = await loadOutreach(admin, rootId, since)
  if ('error' in outreach) return fail(outreach.error)

  const outcomes = computeOutcomes({ leads: leadRes.data ?? [], members, hostIds })
  log.info('flowweb.outcomes', { since, rows: outcomes.length, outreach: outreach.rows.length })
  return NextResponse.json({ as_of: now.toISOString(), since, outcomes, outreach: outreach.rows, regions: regions.rows })
}

/** `.in()` lists go in the URL, so long id lists are read in slices. */
const SLICE = 150
async function inSlices<T>(ids: readonly string[], read: (slice: string[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[] | { error: string }> {
  const out: T[] = []
  for (let i = 0; i < ids.length; i += SLICE) {
    const res = await read(ids.slice(i, i + SLICE))
    if (res.error) return { error: res.error.message }
    out.push(...(res.data ?? []))
  }
  return out
}

/** EMAIL-127: the cold-outreach reads behind computeOutreachOutcomes. Drip links sent in the window, their clicks,
 *  the enrollments they went to, the claims their claim links made, and the members who joined in the window
 *  (by the link they arrived through and by address). FAIL-LOUD like the rest: an error, never zeros. */
async function loadOutreach(
  admin: ReturnType<typeof createAdminClient>,
  rootId: string,
  since: string,
): Promise<{ rows: ReturnType<typeof computeOutreachOutcomes> } | { error: string }> {
  const codeRes = await admin
    .from('qr_codes')
    .select('id, slug, title, source_tag, created_at')
    .like('source_tag', 'outreach-%')
    .like('title', 'Outreach % step %')
    .gte('created_at', since)
    .limit(ROW_CAP)
  if (codeRes.error) return { error: codeRes.error.message }
  const codes = codeRes.data ?? []
  const scans = await inSlices(codes.map((c) => c.id), (ids) =>
    admin.from('qr_scans').select('qr_code_id, scanned_at').in('qr_code_id', ids).limit(ROW_CAP),
  )
  if ('error' in scans) return scans
  const enrollmentIds = [...new Set(codes.map((c) => /^Outreach ([0-9a-f-]{36}) /i.exec(c.title ?? '')?.[1]?.toLowerCase()).filter((x): x is string => !!x))]
  // space_drip_enrollments is not in the generated types yet (ADR-246): one untyped read.
  const untyped = admin as unknown as { from: (t: string) => { select: (c: string) => { in: (col: string, v: string[]) => PromiseLike<{ data: { id: string; contact_id: string | null; email: string | null; context: unknown }[] | null; error: { message: string } | null }> } } }
  const enrollments = await inSlices(enrollmentIds, (ids) => untyped.from('space_drip_enrollments').select('id, contact_id, email, context').in('id', ids))
  if ('error' in enrollments) return enrollments
  const tokens = [...new Set(enrollments.map((e) => claimTokenOf(e.context)).filter((x): x is string => !!x))]
  const claimed = await inSlices(tokens, (ids) =>
    admin.from('events').select('claim_token').in('claim_token', ids).gte('claimed_at', since).limit(ROW_CAP),
  )
  if ('error' in claimed) return claimed
  const [joinRes, contactRes] = await Promise.all([
    admin
      .from('profiles')
      .select('meta')
      .like('meta->acquisition->first_touch->utm->>campaign', 'outreach-%')
      .gte('created_at', since)
      .limit(ROW_CAP),
    admin
      .from('contacts')
      .select('email')
      .eq('space_id', rootId)
      .not('profile_id', 'is', null)
      .gte('updated_at', since)
      .limit(ROW_CAP),
  ])
  if (joinRes.error || contactRes.error) return { error: joinRes.error?.message ?? contactRes.error?.message ?? 'read failed' }
  const signupSlugs = new Set(
    (joinRes.data ?? [])
      .map((p) => ((p.meta as { acquisition?: { first_touch?: { code?: unknown } } } | null)?.acquisition?.first_touch?.code))
      .filter((x): x is string => typeof x === 'string' && !!x),
  )
  const rows = computeOutreachOutcomes({
    codes,
    scans,
    enrollments,
    claimedTokens: new Set(claimed.map((e) => e.claim_token).filter((x): x is string => !!x)),
    signupSlugs,
    memberEmails: (contactRes.data ?? []).map((c) => c.email),
  })
  return { rows }
}

function fail(reason: string) {
  log.error('flowweb.outcomes_failed', { error: reason })
  return NextResponse.json({ error: 'read failed', reason }, { status: 500 })
}
