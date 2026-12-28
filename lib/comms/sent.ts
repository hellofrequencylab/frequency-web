// The Sent (sent.dm) provider call (LIVE-4951). Sent is one API for SMS, WhatsApp and RCS.
// It sits behind SMS_SENT_ENABLED (off by default): with the switch off, Twilio stays the
// provider and this file is never reached.
//
// Dependency-free like the Twilio call in sms-send.ts: a plain `fetch` against
// POST https://api.sent.dm/v3/messages with the `x-api-key` header, no `@sentdm/sentdm` SDK.
// Server-only: the key is read from the environment and never client-exposed.
//
// Channels. Sent's `channel` field is a BROADCAST list, not a fallback order: ["whatsapp",
// "sms"] would send twice. So we send one channel only:
//   • SENT_WHATSAPP_ENABLED off (the default) -> ["sms"]. A plain text, same as Twilio.
//   • SENT_WHATSAPP_ENABLED on -> ["sent"], Sent's auto-detect, which picks WhatsApp when the
//     number has it and falls back to SMS when it does not. Meta wants opt-in that names
//     WhatsApp, so this stays off until the consent copy says "text or WhatsApp" (RUNBOOKS).
//
// Free text on WhatsApp only lands inside an open 24-hour conversation; outside it Sent
// blocks the message after accepting it (a 202 then BLOCKED). Approved templates are the
// next step once WhatsApp is on; this file sends the plain body.

import { envFlag } from '@/lib/env/string'

const SENT_MESSAGES_URL = 'https://api.sent.dm/v3/messages'

interface SentSendArgs {
  /** The destination phone number in E.164. */
  to: string
  /** The message body, sent as Sent's `text` (plain text, no template). */
  body: string
  /**
   * Sent's Idempotency-Key. The outbox stamps one per job, so a retry after a timeout cannot
   * text the same person twice.
   */
  idempotencyKey?: string | null
}

/** The channel list one send asks Sent for. Pure: reads only the WhatsApp switch. */
function sentChannels(): string[] {
  return envFlag('SENT_WHATSAPP_ENABLED') ? ['sent'] : ['sms']
}

/**
 * POST one message to Sent and return its message id, or throw on a provider error (so the
 * outbox retries). Returns null without calling Sent when the key is unset (fail-closed).
 * The caller (sendRawSms) has already checked isSmsProvisioned().
 */
export async function sendViaSent(args: SentSendArgs): Promise<string | null> {
  const apiKey = process.env.SENT_API_KEY
  if (!apiKey) {
    console.warn('[sms] Sent send skipped: SENT_API_KEY is not set; not sent.')
    return null
  }

  const headers: Record<string, string> = {
    'x-api-key': apiKey,
    'content-type': 'application/json',
  }
  if (args.idempotencyKey) headers['idempotency-key'] = args.idempotencyKey

  const res = await fetch(SENT_MESSAGES_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({ to: [args.to], text: args.body, channel: sentChannels() }),
  })

  if (!res.ok) {
    // Sent's error body, never the key (it rides a header), so a dead-lettered job is debuggable.
    const detail = await res.text().catch(() => '')
    throw new Error(`[sms] Sent send failed (${res.status}): ${detail.slice(0, 500)}`)
  }

  // 202 Accepted: { data: { recipients: [{ message_id, to, channel }] } }. Accepted, not
  // delivered; the webhook reports delivery.
  const json = (await res.json().catch(() => null)) as {
    data?: { recipients?: { message_id?: string }[] }
  } | null
  return json?.data?.recipients?.[0]?.message_id ?? null
}
