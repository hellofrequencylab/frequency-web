// INBOUND EMAIL WEBHOOK (ADR-629) — the RECEIVE half of the CRM 2-way inbox. A provider (Resend
// inbound / an inbound-parse address) POSTs a received email here; we verify the signature, parse the
// payload, match the from-address to a contact, and land the message on the ONE contact_interactions
// timeline as an INBOUND email (via lib/crm/inbox.ts → recordContactInteraction). It then appears in
// the thread above the reply composer, completing the two-way loop.
//
// ⚠️ NEEDS PROVIDER CONFIG TO GO LIVE. Nothing here invents a provider secret. Set:
//   • RESEND_INBOUND_WEBHOOK_SECRET — the Svix signing secret for THIS endpoint (create an inbound
//     route / parse webhook in the provider dashboard pointing at /api/webhooks/inbound-email).
//   • CRM_INBOX_OWNER_PROFILE_ID    — the profile that owns a platform inbound touch from a pure lead
//     (a member's own profile owns the touch when the contact is a member).
// Until RESEND_INBOUND_WEBHOOK_SECRET is set, every request is rejected (401) — the seam is inert but
// wired, exactly as intended for a scaffold. Modeled on app/api/webhooks/resend/route.ts (Svix verify
// + always 200-ack a verified-but-unactionable event so the provider stops redelivering).

import { NextResponse } from 'next/server'
import { verifyResendSignature, isFreshTimestamp } from '@/lib/webhook-verify'
import { recordInboundEmail } from '@/lib/crm/inbox'
import { loadInboundMessage, routeInboundReply, InboundHydrationError } from '@/lib/comms/inbound'
import { nudgeConciergeOnReply } from '@/lib/concierge/creator-concierge'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function POST(req: Request) {
  const secret = process.env.RESEND_INBOUND_WEBHOOK_SECRET
  const id = req.headers.get('svix-id')
  const timestamp = req.headers.get('svix-timestamp')
  const signature = req.headers.get('svix-signature')
  const body = await req.text()

  // No secret configured ⇒ the seam is not live yet. Reject rather than trust an unsigned payload.
  if (!secret || !id || !timestamp || !signature || !verifyResendSignature(secret, id, timestamp, body, signature)) {
    return NextResponse.json({ error: 'invalid signature' }, { status: 401 })
  }
  // Replay guard (checked AFTER the signature so we never trust an unverified timestamp).
  if (!isFreshTimestamp(timestamp)) {
    return NextResponse.json({ error: 'stale timestamp' }, { status: 401 })
  }

  let payload: unknown
  try {
    payload = JSON.parse(body)
  } catch {
    return NextResponse.json({ error: 'bad body' }, { status: 400 })
  }

  // Resend's `email.received` webhook is metadata-only, so hydrate the body/headers from the Received
  // Emails API when the payload carries a received-email id but no body (ADR-815). Falls back to the raw
  // payload otherwise (a provider that inlines the body still works).
  let parsed
  try {
    parsed = await loadInboundMessage(payload)
  } catch (err) {
    if (err instanceof InboundHydrationError) {
      // The body wasn't fetchable yet (Received-Emails API lag). 5xx so the provider redelivers, rather than
      // recording an empty reply.
      console.warn('[inbound-email] body hydration failed, requesting redelivery')
      return NextResponse.json({ ok: false, status: 'hydration_pending' }, { status: 503 })
    }
    throw err
  }
  if (!parsed) {
    // Verified but unactionable (no from-address). 200-ack so the provider stops redelivering.
    console.warn('[inbound-email] skipped: no usable from-address')
    return NextResponse.json({ ok: true, skipped: 'no from-address' })
  }

  // PRIMARY: route by the per-conversation reply-token (ADR-812 Phase 2). A ticketed reply threads back
  // onto its exact conversation, deduped on the provider Message-ID. Best-effort — never throws.
  const routed = await routeInboundReply(parsed)
  if (routed.status !== 'no_token') {
    // A TRANSIENT failure (DB blip while recording a matched reply) must NOT be acked, or the reply is
    // lost forever — return 5xx so the provider redelivers. Every other outcome (recorded, duplicate,
    // forged, dropped, unknown-ref) is terminal for the conversation path: 200-ack and do NOT run the
    // contact-match fallback (it would double-record a message that already threaded).
    if (routed.status === 'error') {
      console.warn('[inbound-email] conversation route: transient error, requesting redelivery')
      return NextResponse.json({ ok: false, status: 'error' }, { status: 503 })
    }
    if (routed.status !== 'recorded' && routed.status !== 'duplicate') {
      // Log the status only — never the user-controlled from-address (log-injection sink, CodeQL).
      console.warn(`[inbound-email] conversation route: ${routed.status}`)
    }
    // A creator answered the Creator Concierge (LIVE-2652): let Vera read it now. Never throws.
    if (routed.status === 'recorded' && 'conversationId' in routed && routed.conversationId) {
      await nudgeConciergeOnReply(routed.conversationId)
    }
    return NextResponse.json({ ok: true, status: routed.status })
  }

  // FALLBACK: not a reply-token address ⇒ the legacy from-address contact-match onto the flat CRM
  // timeline (unchanged behavior). Best-effort record; a write blip should not force a redelivery.
  const result = await recordInboundEmail({ from: parsed.from, subject: parsed.subject, text: parsed.text })
  if (result.status !== 'recorded') {
    console.warn(`[inbound-email] not recorded (${result.status})`)
  }
  return NextResponse.json({ ok: true, status: result.status })
}
