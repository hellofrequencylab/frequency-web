// Sent (sent.dm) webhook (LIVE-4951), the Sent twin of /api/webhooks/twilio. Sent POSTs JSON
// here for inbound texts and WhatsApp messages, delivery status, and opt-outs. Point the Sent
// webhook endpoint at https://frequencylocal.com/api/webhooks/sent and put its "whsec_" secret
// in SENT_WEBHOOK_SECRET.
//
// Security: every request is verified (Standard Webhooks: webhook-id, webhook-timestamp,
// webhook-signature; HMAC-SHA256; five-minute replay window) before anything is trusted. A bad
// or absent signature is a 401. Fail-closed: with no secret set, every request is rejected.
// Verified events always 200-ack so Sent does not redeliver.
//
// STOP is the compliance leg, exactly as on Twilio: an opt-out records a GLOBAL stop
// (recordGlobalStop) across email and SMS at once. Sent reports it two ways and we honour both:
// a `contact.opt_out` event, and the raw keyword on `message.received`. START lifts our stop on
// the ledger (recordSmsRestart). Sent keeps its own per-contact block, which covers SMS,
// WhatsApp and RCS alike.

import { NextResponse } from 'next/server'
import { recordGlobalStop, recordSmsRestart } from '@/lib/crm/contact-consent'
import { verifySentSignature } from '@/lib/webhook-verify'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// The same carrier-standard keywords the Twilio route reads.
const STOP_KEYWORDS = new Set(['stop', 'stopall', 'unsubscribe', 'cancel', 'end', 'quit'])
const START_KEYWORDS = new Set(['start', 'unstop', 'yes'])

// Sent's envelope: { field, event, timestamp, payload }. `type` / `data` are read as a fallback.
interface SentEvent {
  /** e.g. message.received, message.delivered, message.failed, contact.opt_out. */
  event?: string
  type?: string
  payload?: Record<string, unknown>
  data?: Record<string, unknown>
}

function ack(handled: string) {
  return NextResponse.json({ ok: true }, { headers: { 'x-frequency-handled': handled } })
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : ''
}

async function stop(phone: string): Promise<void> {
  try {
    await recordGlobalStop({ phone, reason: 'stop_reply', source: 'sms_webhook' })
  } catch (err) {
    console.error(
      `[sent-webhook] recordGlobalStop failed for ${phone}: ${err instanceof Error ? err.message : String(err)}`,
    )
  }
}

export async function POST(req: Request) {
  const secret = process.env.SENT_WEBHOOK_SECRET
  const raw = await req.text()

  if (
    !secret ||
    !verifySentSignature(
      secret,
      req.headers.get('webhook-id'),
      req.headers.get('webhook-timestamp'),
      raw,
      req.headers.get('webhook-signature'),
    )
  ) {
    return NextResponse.json({ error: 'invalid signature' }, { status: 401 })
  }

  let event: SentEvent
  try {
    event = JSON.parse(raw) as SentEvent
  } catch {
    // Signed but unreadable: retrying will not change it, so ack.
    return ack('unreadable')
  }

  const type = str(event.event) || str(event.type)
  const data = event.payload ?? event.data ?? {}

  // ── Opt-out Sent recorded (a keyword or a carrier signal) ─────────────────
  if (type === 'contact.opt_out') {
    const phone = str(data.from)
    if (phone) await stop(phone)
    return ack('stop')
  }

  // ── Inbound text or WhatsApp message (the member wrote to us) ─────────────
  if (type === 'message.received') {
    const from = str(data.inbound_number)
    const keyword = str(data.text).toLowerCase()
    if (from && STOP_KEYWORDS.has(keyword)) {
      await stop(from)
      return ack('stop')
    }
    if (from && START_KEYWORDS.has(keyword)) {
      await recordSmsRestart({ phone: from, source: 'sms_webhook' })
      return ack('start')
    }
    return ack('inbound')
  }

  // ── Delivery status (delivered, failed, filtered) ─────────────────────────
  if (type.startsWith('message.')) {
    console.info(
      `[sent-webhook] ${type} id=${str(data.message_id) || 'unknown'} status=${str(data.message_status) || 'n/a'} channel=${str(data.channel) || 'n/a'}`,
    )
    return ack('status')
  }

  return ack('ignored')
}
