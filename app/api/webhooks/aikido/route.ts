// Aikido live security alerts (SEC-063). Point an Aikido webhook (Settings > Integrations > Webhooks)
// at https://frequencylocal.com/api/webhooks/aikido for issue.open.created, issue.sla.breached and
// ci.gate.failed, and put the webhook secret Aikido shows once in AIKIDO_WEBHOOK_SECRET.
//
// Fail-closed: with no secret every request is a 401, and so is a bad signature or a stale
// dispatched_at (lib/security/aikido-alert.ts). Off until AIKIDO_ALERTS_ENABLED is on: a verified
// event is acknowledged but nobody is emailed, so the webhook can be wired and tested first.
// A verified event always answers 200 so Aikido does not redeliver; a duplicate is dropped by the
// email queue's dedupe key, so a retry never sends twice.

import { NextResponse } from 'next/server'
import { readCappedText } from '@/lib/net/capped-body'
import { clientIp, rateLimitOk, tooMany } from '@/lib/rate-limit'
import { envFlag } from '@/lib/env/string'
import { createAdminClient } from '@/lib/supabase/admin'
import { enqueueEmail, emailShell, escapeHtml, EMAIL_INK, EMAIL_MUTED, EMAIL_P } from '@/lib/email'
import { profileAccountEmail } from '@/lib/profiles/account-email'
import { AIKIDO_FEED_URL, alertCopy, verifyAikidoSignature, isFresh, shouldAlert, type AikidoEvent } from '@/lib/security/aikido-alert'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_BODY_BYTES = 16 * 1024
/** Janitors and admins hear about it, capped so a large team never fans out. */
const RECIPIENT_CAP = 5

async function staffEmails(): Promise<string[]> {
  const { data, error } = await createAdminClient()
    .from('profiles')
    .select('id')
    .eq('is_active', true)
    .in('web_role', ['janitor', 'admin'])
    .order('created_at', { ascending: true })
    .limit(RECIPIENT_CAP)
  if (error) {
    console.error('[aikido-webhook] staff read failed; NO security alert sent', { error: error.message })
    return []
  }
  const emails = await Promise.all(((data ?? []) as { id: string }[]).map((p) => profileAccountEmail(p.id).catch(() => null)))
  return [...new Set(emails.filter((e): e is string => Boolean(e)))]
}

export async function POST(req: Request) {
  if (!(await rateLimitOk('aikido-webhook', clientIp(req), 120, '1 m', { whenUnconfigured: 'allow' }))) return tooMany()
  const raw = await readCappedText(req, MAX_BODY_BYTES)
  if (raw === null) return NextResponse.json({ error: 'payload too large' }, { status: 413 })
  if (!verifyAikidoSignature(process.env.AIKIDO_WEBHOOK_SECRET, raw, req.headers.get('x-aikido-webhook-signature')))
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  let event: AikidoEvent
  try {
    event = JSON.parse(raw) as AikidoEvent
  } catch {
    return NextResponse.json({ error: 'the body is not JSON' }, { status: 400 })
  }
  if (!isFresh(event, Date.now())) return NextResponse.json({ error: 'stale delivery' }, { status: 401 })

  if (!shouldAlert(event)) return NextResponse.json({ ok: true, alerted: false })
  if (!envFlag('AIKIDO_ALERTS_ENABLED')) return NextResponse.json({ ok: true, alerted: false, reason: 'alerts off' })

  const copy = alertCopy(event)
  const recipients = await staffEmails()
  for (const to of recipients) {
    try {
      await enqueueEmail(
        {
          to,
          subject: copy.subject,
          html: emailShell(
            `\n<p data-fq="fq-p" style="${EMAIL_P}color:${EMAIL_INK};">${escapeHtml(copy.line)}</p>\n<p data-fq="fq-muted" style="${EMAIL_P}color:${EMAIL_MUTED};">You get this because you are Frequency staff.</p>\n<p style="${EMAIL_P}color:${EMAIL_INK};"><a href="${AIKIDO_FEED_URL}" style="color:${EMAIL_INK};">Open the Aikido feed</a></p>\n`,
            'You get this because you are Frequency staff.',
          ),
          text: `${copy.line}\n\nOpen the Aikido feed: ${AIKIDO_FEED_URL}`,
        },
        { dedupeKey: `${copy.dedupeKey}:${to}` },
      )
    } catch (err) {
      console.error('[aikido-webhook] alert email failed', { dedupeKey: copy.dedupeKey, err })
    }
  }
  return NextResponse.json({ ok: true, alerted: recipients.length > 0 })
}
