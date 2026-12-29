/**
 * Resend email client + sending helpers.
 *
 * Requires env vars:
 *   RESEND_API_KEY  — your Resend API key (get one at resend.com)
 *   EMAIL_FROM      — sender address, e.g. "Frequency <noreply@send.frequencylocal.com>"
 *                     Must be from a domain verified in your Resend account. We use the
 *                     `send.` subdomain so bulk-sender reputation is isolated from the
 *                     human-mail apex (see docs/LAUNCH.md §4 + ADR-046).
 *
 * If RESEND_API_KEY is absent the helpers log a warning and no-op,
 * so the app never crashes due to a missing mail config.
 */

import { Resend, type CreateEmailOptions } from 'resend'
import { acceptEmailForJob, providerAcceptanceEnabled, readAcceptedEmailForJob } from '@/lib/comms/email-provider-acceptance'
import { TerminalQueueError } from '@/lib/queue/terminal-error'
import { readEmailDeliveryContext, type EmailDeliveryContextV1 } from '@/lib/comms/email-delivery-contract'
import { buildUnsubscribeUrl } from '@/lib/unsubscribe-tokens'
import { envString } from '@/lib/env/string'
import { EMAIL_TAGLINE, PLATFORM_POSTAL_LINE } from '@/lib/email-studio/postal'
import { enqueue, enqueueMany, type JobLane } from '@/lib/queue/outbox'
import { isSuppressed } from '@/lib/suppression'
import type { ThisWeekEvent } from '@/lib/this-week'
import { palette } from '@/lib/theme/palette'
import { emailType, pickStockHero } from '@/lib/theme/email-type'
// Email Studio (Phase 4) transactional seam: renders an in-house email from its EDITABLE template when an
// operator has seeded + edited one, else returns null so the hardcoded copy below stands. Additive + fail-safe.

const apiKey  = process.env.RESEND_API_KEY
const FROM    = envString('EMAIL_FROM', 'Frequency <noreply@send.frequencylocal.com>')

// Headers required by Gmail/Yahoo bulk-sender policies (RFC 8058).
// `apiUrl` is the POST endpoint mailbox providers call when a user hits
// the inbox-rendered unsubscribe button.
export function listUnsubscribeHeaders(unsubscribeUrl: string): Record<string, string> {
  const apiUrl = unsubscribeUrl.replace('/unsubscribe?', '/api/unsubscribe?')
  return {
    'List-Unsubscribe':      `<${apiUrl}>, <${unsubscribeUrl}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  }
}

function getClient(): Resend | null {
  if (!apiKey) {
    console.warn('[email] RESEND_API_KEY is not set, email sending is disabled.')
    return null
  }
  return new Resend(apiKey)
}

/** The full content of a RECEIVED (inbound) email. Resend's `email.received` webhook is METADATA-ONLY (no
 *  body, no headers), so the inbound router must fetch the body + headers from the Received Emails API
 *  before it can thread the reply, run the loop guard, or dedupe on Message-ID (ADR-815). */
export interface ReceivedEmail {
  from: string
  to: string[]
  received_for: string[]
  subject: string
  text: string | null
  html: string | null
  headers: Record<string, string> | null
  message_id: string
}

/** Fetch a received email's full content by id (GET /emails/receiving/{id}). Returns null when sending is
 *  disabled / not found / on error AFTER retries. The Received-Emails API is EVENTUALLY CONSISTENT with the
 *  `email.received` webhook — the webhook can fire before the body is queryable — so we retry a few times
 *  with a short backoff before giving up, and log the reason (a null here otherwise silently degrades a
 *  reply to an empty body). */
export async function fetchReceivedEmail(id: string, attempts = 4): Promise<ReceivedEmail | null> {
  const client = getClient()
  if (!client || !id) return null
  // Everything we log here can derive from the externally controlled webhook `id` (directly, or via the
  // API response/error it produces), so it is a log-injection sink. Neutralize it two ways: keep dynamic
  // values OUT of the format string (static literal + %s placeholders ⇒ no externally-controlled format
  // string), and pass every dynamic value through `oneLine`, which strips CR/LF — the canonical,
  // tool-recognized barrier against forged log lines — and caps length.
  // CodeQL: 132/133/134/135/136/137/138.
  const oneLine = (v: unknown) => String(v).replace(/[\r\n]+/g, ' ').slice(0, 300)
  const logSafeId = String(id).replace(/[\r\n]/g, '').replace(/[^\w-]/g, '').slice(0, 64)
  for (let i = 0; i < attempts; i++) {
    try {
      const { data, error } = await client.emails.receiving.get(id)
      if (!error && data) {
        return {
          from: data.from,
          to: data.to ?? [],
          received_for: data.received_for ?? [],
          subject: data.subject,
          text: data.text ?? null,
          html: data.html ?? null,
          headers: data.headers ?? null,
          message_id: data.message_id,
        }
      }
      if (error) {
        const detail = oneLine(typeof error === 'string' ? error : JSON.stringify(error))
        console.warn('[email] fetchReceivedEmail error (id=%s attempt %d/%d): %s', logSafeId, i + 1, attempts, detail)
      }
    } catch (err) {
      const detail = oneLine(err instanceof Error ? err.message : err)
      console.error('[email] fetchReceivedEmail threw (id=%s attempt %d/%d): %s', logSafeId, i + 1, attempts, detail)
    }
    // Backoff before the next attempt (the API usually catches up within a second or two).
    if (i < attempts - 1) await new Promise((r) => setTimeout(r, 750))
  }
  return null
}

/** Find a received email's PROVIDER id by its RFC Message-ID, via the receiving LIST endpoint (list
 *  items carry id + message_id but no body — fetch the body with fetchReceivedEmail after matching).
 *  The heal path for a message recorded WITHOUT a stored provider id (the pre-fix "(no message body)"
 *  rows). Scans one page of the most recent received mail. FAIL-SAFE: null. */
export async function findReceivedEmailIdByMessageId(messageId: string): Promise<string | null> {
  const client = getClient()
  const needle = (messageId ?? '').trim()
  if (!client || !needle) return null
  try {
    const { data, error } = await client.emails.receiving.list({ limit: 100 })
    if (error || !data) return null
    const hit = data.data.find((e) => (e.message_id ?? '').trim() === needle)
    return hit?.id ?? null
  } catch {
    return null
  }
}

// ── The spine: queue all email, never send inline (ADR-026) ────────────────────

/** One email attachment: base64 `content`, or a `path` the provider downloads. */
export type EmailAttachment = { filename: string; content: string } | { filename: string; path: string }

export interface EmailPayload {
  /** Internal versioned provenance; never sent to Resend and never grants sender permission. */
  deliveryContext?: EmailDeliveryContextV1
  to: string
  subject: string
  html: string
  text?: string
  headers?: Record<string, string>
  /** Override the default From (e.g. a per-Space "Studio Name <noreply@send...>"). Falls back to
   *  EMAIL_FROM. The address must still be on a Resend-verified domain (v1 reuses the shared one). */
  from?: string
  /** Optional Reply-To so replies reach the Space's own inbox instead of the platform noreply. */
  replyTo?: string | string[]
  /** Resend tags. Echoed back verbatim in the delivery/engagement webhook payload, so they are the
   *  durable way to attribute an event to its origin — Email Studio stamps `{ name:'campaign_id',
   *  value:<id> }` here so the webhook can write email_events.campaign_id (exact per-campaign
   *  analytics). Names/values may only contain ASCII letters, numbers, underscores, or dashes. */
  tags?: { name: string; value: string }[]
  /** File attachments (e.g. a booking .ics). `content` is base64. Survives the JSON outbox, so an
   *  attachment can be enqueued like any other email field. No external hosting / auth needed. A large
   *  file passes `path` (an https link the provider fetches) instead of `content`, so megabytes of
   *  base64 never sit in the outbox (LIVE-3146: forwarded customer attachments). */
  attachments?: EmailAttachment[]
}

// Low-level send, called by the queue's `email` handler. Throws on provider error
// so the outbox retries; no-ops when RESEND_API_KEY is unset. Returns the Resend email
// id on success (or null when sending is disabled / the address was suppressed), so a
// per-recipient ledger (lib/spaces/email.ts) can record the provider id. The existing
// callers ignore the return value, so widening void -> { id } is backward-compatible.
export async function sendRawEmail(payload: EmailPayload, attempt?: { queueJobId: string; providerAcceptanceRequired?: boolean }): Promise<{ id: string | null }> {
  if (attempt?.queueJobId && (providerAcceptanceEnabled() || attempt.providerAcceptanceRequired)) {
    const accepted = await readAcceptedEmailForJob(attempt.queueJobId)
    if (accepted) return accepted
  }
  readEmailDeliveryContext(payload.deliveryContext)
  const client = getClient()
  if (!client) {
    if (providerAcceptanceEnabled() || attempt?.providerAcceptanceRequired) throw new Error('Email provider configuration unavailable; durable job remains pending')
    return { id: null }
  }
  const { from, replyTo, deliveryContext: _deliveryContext, ...rest } = payload
  void _deliveryContext
  // Deliverability guard: never re-mail a GLOBALLY suppressed address (hard bounce / complaint).
  // Per-Space suppression is enforced upstream in lib/spaces/email.ts before this is called.
  if (await isSuppressed(payload.to)) {
    console.warn(`[email] skipped suppressed address: ${payload.to}`)
    return { id: null }
  }
  const providerPayload = { from: from ?? FROM, ...(replyTo ? { replyTo } : {}), ...rest }
  // Both legacy rollout and durable acceptance use the same SDK transport boundary.
  const sendProvider = (frozen: CreateEmailOptions, options?: { idempotencyKey: string }) => client.emails.send(frozen, options)
  if (providerAcceptanceEnabled() || attempt?.providerAcceptanceRequired) {
    if (!attempt?.queueJobId) throw new TerminalQueueError('Email acceptance requires trusted queue job context')
    return acceptEmailForJob(attempt.queueJobId, providerPayload, sendProvider)
  }
  const { data, error } = await sendProvider(providerPayload)
  if (error) {
    throw new Error(`[email] send failed: ${typeof error === 'string' ? error : JSON.stringify(error)}`)
  }
  return { id: data?.id ?? null }
}

// Enqueue an email onto the durable outbox. Drained by /api/cron/process-queue
// with retries + backoff. New email paths should go through this, not inline.
//
// `lane` defaults to transactional — one message one person is waiting for — and a LIST fan-out
// (a campaign, a drip) must pass 'bulk'. That is what stops a campaign from spending the daily
// sending quota a welcome email is queued behind, the way one did on 2026-07-17 (LIVE-091).
// `runAfter` lets a fan-out drip itself (lib/queue/outbox bulkRunAfter) instead of coming due at once.
export async function enqueueEmail(
  payload: EmailPayload,
  opts?: { lane?: JobLane; runAfter?: Date; dedupeKey?: string },
): Promise<{ enqueued: boolean }> {
  const deliveryContext = readEmailDeliveryContext(payload.deliveryContext)
  const queuedPayload = { ...payload, ...(deliveryContext ? { deliveryContext } : {}) }
  // `enqueued: false` means a job with this dedupeKey already exists, so a caller can tell a repeat from a send.
  return enqueue('email', queuedPayload as unknown as Record<string, unknown>, {
    lane: opts?.lane,
    runAfter: opts?.runAfter,
    dedupeKey: opts?.dedupeKey,
  })
}

/**
 * Enqueue many emails in one insert (lib/queue/outbox enqueueMany). Same payload handling as
 * `enqueueEmail`; each item carries its own `runAfter` (the bulk drip) and `dedupeKey` (so a resumed
 * fan-out cannot queue the same recipient twice).
 */
export async function enqueueEmailBatch(
  items: { payload: EmailPayload; runAfter?: Date; dedupeKey?: string }[],
  opts?: { lane?: JobLane },
): Promise<{ enqueued: number; duplicates: number }> {
  return enqueueMany(
    'email',
    items.map(({ payload, runAfter, dedupeKey }) => {
      const deliveryContext = readEmailDeliveryContext(payload.deliveryContext)
      const queuedPayload = { ...payload, ...(deliveryContext ? { deliveryContext } : {}) }
      return { payload: queuedPayload as unknown as Record<string, unknown>, runAfter, dedupeKey }
    }),
    { lane: opts?.lane },
  )
}

// ── Welcome email ─────────────────────────────────────────────────────────────

export async function sendWelcomeEmail(params: {
  to: string
  displayName: string
  /** When the member joined through someone's personal code, name the inviter so
   *  the welcome connects them to a real person (research: referred users activate
   *  better with an inviter-led welcome). Utility framing, never "you both earn". */
  inviterName?: string | null
}) {
  const { to, displayName, inviterName } = params

  // Editable-template seam (Email Studio Phase 4) is DEFERRED here on purpose. lib/email.ts is transitively
  // pulled into a client bundle (automations -> engagement -> practices -> journey-settings), so it must not
  // reach the `server-only` product-block module (renderTransactionalTemplate) — even a dynamic import taints
  // the Turbopack client graph and fails the build. The productCard block + picker + send-time data binding
  // (lib/email-studio/send.ts, a server-only path) are unaffected. To make a transactional email editable,
  // resolve the template in the SERVER-side caller and pass the rendered subject/html/text in, rather than
  // importing product-block from here. Tracked in docs/EMAIL-EDITOR-PLAN.md.
  // 2026-09-05 (scan2 L4-04): renderTransactionalTemplate and the transactional presets were removed; the
  // hardcoded copy is the only path, and no editable seam is tracked here any more.
  await enqueueEmail({
    to,
    subject: `Welcome to Frequency, ${displayName}`,
    html:    welcomeHtml({ displayName, inviterName: inviterName ?? null }),
    text:    welcomeText({ displayName, inviterName: inviterName ?? null }),
  // ONE WELCOME PER ADDRESS (SCAN-1371): both induction finishers (/join and the legacy /onboarding)
  // send it, and a retried finish re-runs the send. The key is unique on the queue, so a second
  // enqueue for the same address does not land.
  }, { dedupeKey: `welcome:${to.trim().toLowerCase()}` })
}

// ── Invite email ──────────────────────────────────────────────────────────────

// ONE relationship-invite email, shared by both invite flows: a Circle host inviting a
// member (app/(main)/circles/actions.ts) and a Space owner inviting a teammate
// (lib/spaces/invites.ts). Parameterized by inviter + context (the Circle or Space name)
// + the accept/join link. Transactional/relationship mail: it goes on the durable outbox
// like every send, and the ONLY gate it needs is the global suppression check inside
// sendRawEmail at drain time (a stranger invitee has no profileId / consent to weigh, and
// an invite is a transactional carve-out). Mirrors the other stranger-invite senders
// (scan intro, event/listing claim, beta invite), which enqueue the same way.
export async function sendInviteEmail(params: {
  to: string
  inviterName: string
  /** The Circle or Space the invitee is being asked to join, by its display name. */
  contextName: string
  /** Which context this is, so the one descriptor line reads right. Defaults to 'circle'. */
  contextKind?: 'circle' | 'space'
  inviteUrl: string
}) {
  const { to, inviterName, contextName, inviteUrl, contextKind = 'circle' } = params

  await enqueueEmail({
    to,
    subject: `${inviterName} invited you to join ${contextName} on Frequency`,
    html:    inviteHtml({ inviterName, contextName, inviteUrl, contextKind }),
    text:    inviteText({ inviterName, contextName, inviteUrl, contextKind }),
  })
}

// ── Scan intro (Profile Creator → invite a scanned contact) ────────────────────
// A SINGLE transactional introduction prompted by a real-world meeting. Custom
// footer (not the member footer) with a working one-click unsubscribe. The join
// CTA is the steward's referral link, so a later signup credits them (ADR-099).

export async function sendScanIntroEmail(params: {
  to: string
  recipientName: string | null
  inviterName: string
  joinUrl: string
  unsubscribeUrl: string
}) {
  const { to, recipientName, inviterName, joinUrl, unsubscribeUrl } = params
  await enqueueEmail({
    to,
    subject: `${inviterName} invited you to Frequency`,
    headers: {
      'List-Unsubscribe':      `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    html: scanIntroHtml({ recipientName, inviterName, joinUrl, unsubscribeUrl }),
    text: scanIntroText({ recipientName, inviterName, joinUrl, unsubscribeUrl }),
  })
}

// Footer contact line: the physical mailing address (CAN-SPAM). COMPANY_POSTAL_ADDRESS wins when it is set;
// unset or blank falls back to the platform postal line every other footer prints (lib/email-studio/postal.ts,
// LIVE-728, ADR-1663). It used to fall back to the site host, so with the var never set these footers carried
// no address at all.
function postalAddress(): string {
  return envString('COMPANY_POSTAL_ADDRESS', PLATFORM_POSTAL_LINE)
}
function orgContactLine(): string {
  return escapeHtml(postalAddress())
}

function scanIntroHtml({ recipientName, inviterName, joinUrl, unsubscribeUrl }: {
  recipientName: string | null; inviterName: string; joinUrl: string; unsubscribeUrl: string
}): string {
  const who = escapeHtml(inviterName || 'Someone on Frequency')
  const hey = recipientName ? `Hey ${escapeHtml(recipientName)}` : 'Hey'
  const footer = `A one-time invitation from ${who}. This invitation does not subscribe you to marketing emails. <a href="${unsubscribeUrl}" style="color:${palette.textMuted};">Unsubscribe from these follow-up emails</a>.<br>Frequency™ · ${orgContactLine()}`
  return emailShell(`
    <h1 data-fq="fq-h1" style="${h1Style}">${hey}</h1>
    <p data-fq="fq-p" style="${pStyle}">
      <strong>${who}</strong> invited you to Frequency, where people nearby find local groups and
      events and get to know each other.
    </p>
    <p data-fq="fq-p" style="${pStyle}">
      Joining is free, and you choose which emails you get.
    </p>
    <p style="margin:0 0 28px;">
      ${emailButton(`Join free`, `${joinUrl}`)}
    </p>
    <p data-fq="fq-p" style="${pStyle}margin-bottom:8px;">Frequency™</p>
    <p data-fq="fq-muted" style="${pStyle}font-size:13px;color:${palette.textMuted};">
      Button not working? Paste this into your browser:<br>
      <a href="${joinUrl}" style="color:${palette.textMuted};overflow-wrap:anywhere;word-break:break-all;">${joinUrl}</a>
    </p>
  `, { text: footer, unsubscribe: false })
}

function scanIntroText({ recipientName, inviterName, joinUrl, unsubscribeUrl }: {
  recipientName: string | null; inviterName: string; joinUrl: string; unsubscribeUrl: string
}): string {
  const who = inviterName || 'Someone on Frequency'
  const hey = recipientName ? `Hey ${recipientName}` : 'Hey'
  return `${hey}

${who} invited you to Frequency, where people nearby find local groups and events and get to know each other.

Joining is free, and you choose which emails you get.

Join free: ${joinUrl}

Frequency™

A one-time invitation from ${who}. This invitation does not subscribe you to marketing emails. Unsubscribe from these follow-up emails: ${unsubscribeUrl}
${postalAddress()}`
}

// ── Signup recovery (the one note signup_leads was built for, LIVE-170 / ADR-1274) ─────────────
// A SINGLE transactional note to a visitor who gave an email at /join and stopped partway. The
// same category as a password reset (ADR-959): no consent is claimed, none is implied, and there
// is no second note. Custom footer (not the member footer) because the reader is NOT a member
// yet and must not be told they are one. Enqueued by lib/crm/signup-lead-recovery.ts AFTER the
// row is claimed; the global suppression list still applies when the outbox drains.

export async function sendSignupRecoveryEmail(params: {
  to: string
  firstName: string | null
  /** /join, carrying the Funnel they were on when it is known. */
  resumeUrl: string
}) {
  const { to, firstName, resumeUrl } = params
  await enqueueEmail({
    to,
    subject: 'Finish setting up your Frequency account',
    html: signupRecoveryHtml({ firstName, resumeUrl }),
    text: signupRecoveryText({ firstName, resumeUrl }),
  })
}

function signupRecoveryHtml({ firstName, resumeUrl }: { firstName: string | null; resumeUrl: string }): string {
  const heading = firstName
    ? `${escapeHtml(firstName)}, you can finish setting up your account.`
    : 'Finish setting up your account.'
  const footer = `One note, sent once, because this address was used to start an account at Frequency. We will not add you to any list. If that was not you, ignore this and nothing happens.<br>Frequency™ · ${orgContactLine()}`
  return emailShell(`
    <h1 data-fq="fq-h1" style="${h1Style}">${heading}</h1>
    <p data-fq="fq-p" style="${pStyle}">
      You started setting up a Frequency account and stopped partway. Use the link below to pick up where you left off.
    </p>
    <p style="margin:0 0 28px;">
      ${emailButton(`Finish signing up`, `${resumeUrl}`)}
    </p>
    <p data-fq="fq-muted" style="${pStyle}font-size:13px;color:${palette.textMuted};">
      Button not working? Paste this into your browser:<br>
      <a href="${resumeUrl}" style="color:${palette.textMuted};overflow-wrap:anywhere;word-break:break-all;">${resumeUrl}</a>
    </p>
  `, { text: footer, unsubscribe: false })
}

function signupRecoveryText({ firstName, resumeUrl }: { firstName: string | null; resumeUrl: string }): string {
  const heading = firstName ? `${firstName}, you can finish setting up your account.` : 'Finish setting up your account.'
  return `${heading}

You started setting up a Frequency account and stopped partway. Use the link below to pick up where you left off.

Finish signing up: ${resumeUrl}

One note, sent once, because this address was used to start an account at Frequency. We will not add you to any list. If that was not you, ignore this and nothing happens.
${postalAddress()}`
}

// ── Weekly community digest ───────────────────────────────────────────────────

export async function sendWeeklyDigestEmail(params: {
  to:                 string
  recipientName:      string
  recipientProfileId: string
  dispatches:         { title: string; excerpt: string | null; url: string; authorName: string }[]
  upcomingEvents:     { title: string; startsAt: string; location: string | null; url: string }[]
  topStreak:          { type: string; count: number } | null
  rank:               { name: string | null; zaps: number } | null
  /** Completed-term practices not picked back up (ADR-920 Phase 3): the "Go again" lines. */
  goAgain?:           { title: string; url: string }[]
  /** Public Events near the member this week, not yet RSVPd. The digest leads with these. */
  nearbyEvents?:      { title: string; startsAt: string; location: string | null; url: string }[]
}) {
  const { to, recipientName, recipientProfileId, dispatches, upcomingEvents, topStreak, rank, goAgain = [], nearbyEvents = [] } = params

  // Lifecycle category covers periodic engagement nudges (Day 1/3/7 emails
  // and this weekly digest). One unsubscribe lever for "Frequency telling
  // me to come back" is the right granularity.
  const unsubscribeUrl = buildUnsubscribeUrl({
    baseUrl:   BASE_URL,
    profileId: recipientProfileId,
    category:  'lifecycle',
  })

  await enqueueEmail({
    to,
    subject: `Your week on Frequency`,
    headers: listUnsubscribeHeaders(unsubscribeUrl),
    html:    digestHtml({ recipientName, dispatches, upcomingEvents, nearbyEvents, topStreak, rank, goAgain, unsubscribeUrl }),
    text:    digestText({ recipientName, dispatches, upcomingEvents, nearbyEvents, topStreak, rank, goAgain, unsubscribeUrl }),
  })
}


// ── "This week in <region>" (Thursday, LIVE-806) ──────────────────────────────
// The regional calendar email: every public Event coming up in the member's home region this
// week. The body is rendered by the pure half (lib/this-week.ts renderThisWeek) and wrapped in the
// same shell as every other Frequency email here. The cron (app/api/cron/this-week/route.ts)
// does all the gating before this is called; this only composes and enqueues.

export async function sendThisWeekEmail(params: {
  to:                 string
  recipientName:      string
  recipientProfileId: string
  regionName:         string
  events:             readonly ThisWeekEvent[]
  /** `this-week:<profile_id>:<ISO week>`: the outbox's own unique key, a second wall behind the
   *  cron's cron_run_markers claim, so a re-fired run can never land two rows for one member. */
  dedupeKey:          string
}) {
  const { to, recipientName, recipientProfileId, regionName, events, dedupeKey } = params

  // Lifecycle, like the Sunday digest: the one lever for "Frequency telling me what is on and
  // asking me to come back", and the scope whose consent description names events outright
  // (lib/consent/scopes.ts). `events` is the per-RSVP channel (reminders, updates); this is not
  // about an RSVP the reader made.
  const unsubscribeUrl = buildUnsubscribeUrl({
    baseUrl:   BASE_URL,
    profileId: recipientProfileId,
    category:  'lifecycle',
  })

  // Loaded on call, not at module scope: lib/email.ts is exercised in-process by the EMAIL-001
  // delivery probe, which allows only its declared dependencies, and only this sender needs it.
  const { renderThisWeek } = await import('@/lib/this-week')
  const rendered = renderThisWeek({ regionName, recipientName, events, baseUrl: BASE_URL, unsubscribeUrl })

  // A list fan-out rides the bulk lane (LIVE-091): it must never take the quota a welcome email
  // or a receipt is queued behind.
  await enqueueEmail(
    {
      to,
      subject: rendered.subject,
      headers: listUnsubscribeHeaders(unsubscribeUrl),
      html:    emailShell(rendered.bodyHtml, undefined, { preheader: `What's happening in ${regionName} over the next seven days.` }),
      text:    rendered.text,
    },
    { lane: 'bulk', dedupeKey },
  )
}


// ── Event reminder email ──────────────────────────────────────────────────────

export async function sendEventReminderEmail(params: {
  to:                 string
  recipientName:      string
  recipientProfileId: string
  eventTitle:         string
  whenLabel:          string
  whenAbsolute:       string
  location:           string | null
  eventUrl:           string
  lead:               '24h' | '2h'
}) {
  const { to, recipientName, recipientProfileId, eventTitle, whenLabel, whenAbsolute, location, eventUrl, lead } = params

  const subject = lead === '24h'
    ? `Tomorrow: ${eventTitle}`
    : `Starting soon: ${eventTitle}`

  const unsubscribeUrl = buildUnsubscribeUrl({
    baseUrl:   BASE_URL,
    profileId: recipientProfileId,
    category:  'events',
  })

  await enqueueEmail({
    to,
    subject,
    headers: listUnsubscribeHeaders(unsubscribeUrl),
    html:    eventReminderHtml({ recipientName, eventTitle, whenLabel, whenAbsolute, location, eventUrl, lead, unsubscribeUrl }),
    text:    eventReminderText({ eventTitle, whenLabel, whenAbsolute, location, eventUrl, lead, unsubscribeUrl }),
  })
}


// ── Space-follower event reminder (opt-in) ─────────────────────────────────────
// A gentle heads-up about an upcoming PUBLIC event from a Space the member follows
// and has NOT RSVP'd to. STRICTLY OPT-IN (space_event_reminders, default off); the
// cron (lib/events/follower-reminders.ts) does all the gating before this is called.
// Reuses the exact same enqueueEmail outbox + events-category unsubscribe headers +
// suppression guard (in sendRawEmail) as every other event email. The copy is framing
// this as a suggestion ("from a Space you follow"), never "your RSVP" — the reader has
// no RSVP here. Voice: plain, camp-counselor, no em or en dashes.

export async function sendSpaceFollowerEventReminderEmail(params: {
  to:                 string
  recipientName:      string
  recipientProfileId: string
  spaceName:          string
  eventTitle:         string
  whenLabel:          string
  whenAbsolute:       string
  location:           string | null
  eventUrl:           string
}) {
  const { to, recipientName, recipientProfileId, spaceName, eventTitle, whenLabel, whenAbsolute, location, eventUrl } = params

  const unsubscribeUrl = buildUnsubscribeUrl({
    baseUrl:   BASE_URL,
    profileId: recipientProfileId,
    category:  'events',
  })

  await enqueueEmail({
    to,
    subject: `${whenLabel === 'in about a week' ? 'Coming up' : whenLabel === 'tomorrow' ? 'Tomorrow' : 'Soon'} at ${spaceName}: ${eventTitle}`,
    headers: listUnsubscribeHeaders(unsubscribeUrl),
    html: spaceFollowerReminderHtml({ recipientName, spaceName, eventTitle, whenLabel, whenAbsolute, location, eventUrl, unsubscribeUrl }),
    text: spaceFollowerReminderText({ spaceName, eventTitle, whenLabel, whenAbsolute, location, eventUrl, unsubscribeUrl }),
  })
}

function spaceFollowerReminderHtml({ recipientName, spaceName, eventTitle, whenLabel, whenAbsolute, location, eventUrl, unsubscribeUrl }: {
  recipientName: string; spaceName: string; eventTitle: string; whenLabel: string; whenAbsolute: string; location: string | null; eventUrl: string; unsubscribeUrl: string
}): string {
  return emailShell(`
    ${emailKicker(`From a Space you follow`)}
    <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(eventTitle)}</h1>
    <p data-fq="fq-p" style="${pStyle}">
      Hi ${escapeHtml(recipientName)}, ${escapeHtml(spaceName)} has an event coming up ${escapeHtml(whenLabel)}.
      You follow them, so we thought you might want to know. No pressure, take a look if it fits your week.
    </p>
    ${emailFacts([{ label: 'When', html: escapeHtml(whenAbsolute) }, { label: 'Where', html: location ? `${escapeHtml(location)}` : '' }])}
    ${emailButton(`See the event`, `${eventUrl}`)}
    <hr data-fq="fq-rule" style="${dividerStyle}">
    <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">
      You're getting this because you follow ${escapeHtml(spaceName)} and asked to hear about their events.
      <a href="${BASE_URL}/settings/notifications" style="color:${palette.textMuted};">Manage preferences</a>
      · <a href="${unsubscribeUrl}" style="color:${palette.textMuted};">Unsubscribe from event emails</a>.
    </p>
  `)
}

function spaceFollowerReminderText({ spaceName, eventTitle, whenLabel, whenAbsolute, location, eventUrl, unsubscribeUrl }: {
  spaceName: string; eventTitle: string; whenLabel: string; whenAbsolute: string; location: string | null; eventUrl: string; unsubscribeUrl: string
}): string {
  return `From a Space you follow: ${eventTitle}

${spaceName} has an event coming up ${whenLabel}. You follow them, so we thought you might want to know. No pressure, take a look if it fits your week.

When: ${whenAbsolute}
${location ? `Where: ${location}\n` : ''}
See the event: ${eventUrl}

You're getting this because you follow ${spaceName} and asked to hear about their events.
Manage preferences: ${BASE_URL}/settings/notifications
Unsubscribe from event emails: ${unsubscribeUrl}
`
}


// ── Event RSVP confirmation email ──────────────────────────────────────────────
// Sent the moment a member RSVPs (the 3-touch reminder cron only fires later, so
// without this an RSVP got NO acknowledgement). Reuses the same enqueueEmail
// outbox, events-category unsubscribe headers, suppression guard (in sendRawEmail)
// and template shell as the reminder emails — only the copy + calendar links
// differ. Two variants: 'going' (you're in, with add-to-calendar) and 'waitlist'
// (a short, warm "you're on the list" note).

export async function sendEventRsvpConfirmationEmail(params: {
  to:                 string
  recipientName:      string
  recipientProfileId: string
  eventTitle:         string
  whenAbsolute:       string
  location:           string | null
  hostName:           string | null
  circleName:         string | null
  eventUrl:           string
  icsUrl:             string | null
  googleCalUrl:       string | null
  status:             'going' | 'waitlist'
}) {
  const {
    to, recipientName, recipientProfileId, eventTitle, whenAbsolute, location,
    hostName, circleName, eventUrl, icsUrl, googleCalUrl, status,
  } = params

  const subject = status === 'going'
    ? `You're going: ${eventTitle}`
    : `You're on the waitlist: ${eventTitle}`

  const unsubscribeUrl = buildUnsubscribeUrl({
    baseUrl:   BASE_URL,
    profileId: recipientProfileId,
    category:  'events',
  })

  await enqueueEmail({
    to,
    subject,
    headers: listUnsubscribeHeaders(unsubscribeUrl),
    html: rsvpConfirmationHtml({
      recipientName, eventTitle, whenAbsolute, location, hostName, circleName,
      eventUrl, icsUrl, googleCalUrl, status, unsubscribeUrl,
    }),
    text: rsvpConfirmationText({
      recipientName, eventTitle, whenAbsolute, location, hostName, circleName,
      eventUrl, icsUrl, googleCalUrl, status, unsubscribeUrl,
    }),
  })
}


// ── Guest RSVP confirmation email ─────────────────────────────────────────────
//
// The sibling of sendEventRsvpConfirmationEmail, for a seat held by someone who has NO ACCOUNT
// (event_rsvps.guest_email, 20270303000000). Three things make it a separate sender rather than a
// parameter on that one, and each is load-bearing:
//
// 1. NO PROFILE ID, SO NO UNSUBSCRIBE TOKEN. buildUnsubscribeUrl signs an HMAC over
//    (profileId, category) and a guest has neither. This is the same transactional carve-out
//    sendInviteEmail documents and that the scan-intro, claim and beta-invite senders already
//    take: one email the reader themself just asked for, straight onto the durable outbox, with
//    the global suppression check inside sendRawEmail at drain time as the gate. Nothing here
//    subscribes anyone to anything, so there is no list to leave.
//
// 2. THE ADDRESS IS UNPROVEN, AND THE COPY HAS TO SAY SO. Anyone can type anyone's address into a
//    public form, so this mail may land in front of someone who did not send it. It names what
//    happened, and it is honest that ignoring it ends the matter — never "confirm you're not
//    coming", which would make a stranger do work to undo something they never did.
//
// 3. IT CARRIES THE WAY IN. A guest seat is a dead end until it is attached to an account
//    (claim_guest_rsvps, 20270303000100), so the one CTA that is not the event itself is signing
//    up with THIS address. That is also the only route by which this person ever reaches WAM.
//
// 🔴 `location`, `icsUrl` and `googleCalUrl` MUST ARRIVE ALREADY GATED. This function prints what
// it is handed. The event page withholds an exact address behind `hide_address` unless the viewer
// is going/waitlisted/ticketed (page.tsx addressHidden, ADR-825), and a guest row satisfies none
// of those, so the caller passes the city line and nulls the calendar links for a hidden-address
// event. A calendar file embeds the address in its LOCATION field, which is why it is not enough
// to redact the visible line. Handing a withheld address to an unverified address on the strength
// of a typed form is exactly the trade ADR-854 forbids.
export async function sendGuestRsvpConfirmationEmail(params: {
  to:           string
  /** What they typed, or null. Never a display_name — a guest has no profile to read one from. */
  guestName:    string | null
  eventTitle:   string
  whenAbsolute: string
  /** Pre-gated. The full location for an open event, the city line for a hidden-address one. */
  location:     string | null
  hostName:     string | null
  circleName:   string | null
  eventUrl:     string
  /** Pre-gated AND status-gated: null for a waitlist hold and for a hidden-address event. */
  icsUrl:       string | null
  googleCalUrl: string | null
  /** Sign-in deep link carrying this address, so the seat can become theirs in one step. */
  signUpUrl:    string
  /** The one-seat link (PROG-GD2, lib/events/guest-seat.ts): change plus-ones, answer the host,
   *  or give the spot back. Null when the mint did not land; the email still sends without it. */
  seatUrl:      string | null
  /** 'pending' when the host approves each person: a REQUEST, not a seat. */
  status:       'going' | 'waitlist' | 'pending'
}) {
  const {
    to, guestName, eventTitle, whenAbsolute, location, hostName, circleName,
    eventUrl, icsUrl, googleCalUrl, signUpUrl, seatUrl, status,
  } = params

  await enqueueEmail({
    to,
    subject:
      status === 'going'   ? `You're going: ${eventTitle}` :
      status === 'waitlist' ? `You're on the waitlist: ${eventTitle}` :
                              `Request sent: ${eventTitle}`,
    html: guestRsvpConfirmationHtml({
      guestName, eventTitle, whenAbsolute, location, hostName, circleName,
      eventUrl, icsUrl, googleCalUrl, signUpUrl, seatUrl, status,
    }),
    text: guestRsvpConfirmationText({
      guestName, eventTitle, whenAbsolute, location, hostName, circleName,
      eventUrl, icsUrl, googleCalUrl, signUpUrl, seatUrl, status,
    }),
  })
}


// ── Guest ticket email ────────────────────────────────────────────────────────
//
// THE GUEST'S ONLY RECORD THAT THEY HOLD A TICKET. A guest bought with a card and an address and
// nothing else: no account, no "my events" page, no notification bell. This message is the ticket.
//
// It carries ONE account offer, and that offer is a MAGIC LINK rather than a signup form. Stripe
// COLLECTED this address at checkout; it did not PROVE it. The tap on the link is what proves it,
// because Supabase mails the link to the address itself. See lib/events/guest-ticket-email.ts for
// the full reasoning, and do not replace this with a one-click signup anywhere.
//
// 🔴 `location` MUST ARRIVE ALREADY GATED, exactly as in the guest RSVP pair above. This function
// prints what it is handed. An event with `hide_address` set shows the city line and nothing more
// (ADR-825, lib/events/visible-location.ts): buying a ticket under an unproven address does not
// unlock what a member would have to sign in for (ADR-854).
export async function sendGuestTicketEmail(params: {
  to:           string
  eventTitle:   string
  whenAbsolute: string
  /** Pre-gated. The full location for an open event, the city line for a hidden-address one. */
  location:     string | null
  hostName:     string | null
  circleName:   string | null
  eventUrl:     string
  /** How many tickets this purchase covers. */
  qty:          number
  /** What they paid, already formatted (e.g. "$20"), or null when the amount is unknown. */
  amountLabel:  string | null
  /** Sign-in deep link carrying this address. ONE tap attaches the ticket to a real account. */
  claimUrl:     string
}) {
  const { to, eventTitle, whenAbsolute, location, hostName, circleName, eventUrl, qty, amountLabel, claimUrl } = params

  const common = { eventTitle, whenAbsolute, location, hostName, circleName, eventUrl, qty, tierName: null, amountLabel }
  const identity: TicketReceiptIdentity = { kind: 'guest', claimUrl }
  await enqueueEmail({
    to,
    subject: `Your ticket: ${eventTitle}`,
    html: ticketReceiptHtml(common, identity),
    text: ticketReceiptText(common, identity),
  })
}


// ── Member ticket email ───────────────────────────────────────────────────────
//
// THE MEMBER HALF OF THE SAME RECEIPT (LIVE-316). One message, two identities: this sender and the
// guest one above render through the one ticketReceipt pair below, and differ only where the reader
// differs. A member has a name to greet, an account the ticket already sits in, and a calendar worth
// offering; a guest has none of those, so the guest variant carries the account offer instead.
//
// It is a RECEIPT, not a reminder. The caller runs it through the transactional carve-out of the
// send gate (lib/comms/send-gate.ts, 'transactional'): a muted events category cannot silence the
// record of a real payment, and only the hard suppression list can. That is also why there is no
// List-Unsubscribe header here, unlike the RSVP confirmation pair.
//
// 🔴 `location`, `icsUrl` and `googleCalUrl` MUST ARRIVE ALREADY GATED, exactly as in every pair
// above. This function prints what it is handed. A hidden-address event prints the city line and
// offers no calendar file, because an .ics carries the address in its own LOCATION field.
// lib/events/member-ticket-email.ts owns why a signed-in reader is held to the guest rule here.
export async function sendMemberTicketEmail(params: {
  to:            string
  recipientName: string
  eventTitle:    string
  whenAbsolute:  string
  /** Pre-gated. The full location for an open event, the city line for a hidden-address one. */
  location:      string | null
  /** True when the exact address was withheld from `location`, so the message can say where it is. */
  addressHidden: boolean
  hostName:      string | null
  circleName:    string | null
  eventUrl:      string
  /** How many tickets this purchase covers. */
  qty:           number
  /** The tier bought, by name, or null for a flat-price event with no tiers. */
  tierName:      string | null
  /** What they paid, already formatted (e.g. "$20"), or null when the amount is unknown. */
  amountLabel:   string | null
  /** Pre-gated with `location`: both null on a hidden-address event. */
  icsUrl:        string | null
  googleCalUrl:  string | null
}) {
  const {
    to, recipientName, eventTitle, whenAbsolute, location, addressHidden, hostName, circleName,
    eventUrl, qty, tierName, amountLabel, icsUrl, googleCalUrl,
  } = params

  const common = { eventTitle, whenAbsolute, location, hostName, circleName, eventUrl, qty, tierName, amountLabel }
  const identity: TicketReceiptIdentity = { kind: 'member', recipientName, addressHidden, icsUrl, googleCalUrl }
  await enqueueEmail({
    to,
    subject: `Your ticket: ${eventTitle}`,
    html: ticketReceiptHtml(common, identity),
    text: ticketReceiptText(common, identity),
  })
}


// ── Event cancellation email ──────────────────────────────────────────────────
// Sent when a host/admin cancels an event. Two variants, gated by `refunded`:
//   • refunded=true  → the attendee paid; their ticket has been refunded.
//   • refunded=false → free RSVP; the gathering simply won't happen.
// Same outbox + events-category unsubscribe plumbing as the reminder emails, so
// it respects email_events prefs and suppression like every other event send.

export async function sendEventCancelledEmail(params: {
  to:                 string
  recipientName:      string
  recipientProfileId: string
  eventTitle:         string
  whenAbsolute:       string
  eventUrl:           string
  refunded:           boolean
}) {
  const { to, recipientName, recipientProfileId, eventTitle, whenAbsolute, eventUrl, refunded } = params

  const unsubscribeUrl = buildUnsubscribeUrl({
    baseUrl:   BASE_URL,
    profileId: recipientProfileId,
    category:  'events',
  })

  await enqueueEmail({
    to,
    subject: `Cancelled: ${eventTitle}`,
    headers: listUnsubscribeHeaders(unsubscribeUrl),
    html:    eventCancelledHtml({ recipientName, eventTitle, whenAbsolute, eventUrl, refunded, unsubscribeUrl }),
    text:    eventCancelledText({ recipientName, eventTitle, whenAbsolute, eventUrl, refunded, unsubscribeUrl }),
  })
}

function eventCancelledHtml({ recipientName, eventTitle, whenAbsolute, eventUrl, refunded, unsubscribeUrl }: {
  recipientName: string; eventTitle: string; whenAbsolute: string; eventUrl: string; refunded: boolean; unsubscribeUrl: string
}): string {
  const refundLine = refunded
    ? `<p data-fq="fq-p" style="${pStyle}"><strong>A full refund has been requested for your ticket.</strong> Check your original payment method for the refund.</p>`
    : ''
  return emailShell(`
    ${emailKicker(`Event cancelled`)}
    <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(eventTitle)}</h1>
    <p data-fq="fq-p" style="${pStyle}">
      Hi ${escapeHtml(recipientName)}, we're sorry to share that this event has been cancelled
      and won't be going ahead.
    </p>
    ${emailFacts([{ label: 'When', html: escapeHtml(whenAbsolute) }])}
    ${refundLine}
    ${emailButton(`View event`, `${eventUrl}`)}
    <hr data-fq="fq-rule" style="${dividerStyle}">
    <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">
      You're receiving this because you RSVP'd or held a ticket.
      <a href="${BASE_URL}/settings/notifications" style="color:${palette.textMuted};">Manage preferences</a>
      · <a href="${unsubscribeUrl}" style="color:${palette.textMuted};">Unsubscribe from event emails</a>.
    </p>
  `)
}

function eventCancelledText({ recipientName, eventTitle, whenAbsolute, eventUrl, refunded, unsubscribeUrl }: {
  recipientName: string; eventTitle: string; whenAbsolute: string; eventUrl: string; refunded: boolean; unsubscribeUrl: string
}): string {
  const refundLine = refunded
    ? `\nA full refund has been requested for your ticket. Check your original payment method for the refund.\n`
    : ''
  return `Event cancelled: ${eventTitle}

Hi ${recipientName}, we're sorry to share that this event has been cancelled and won't be going ahead.

When: ${whenAbsolute}
${refundLine}
View event: ${eventUrl}

You're receiving this because you RSVP'd or held a ticket.
Manage preferences: ${BASE_URL}/settings/notifications
Unsubscribe from event emails: ${unsubscribeUrl}
`
}


// ── Event reinstated ──────────────────────────────────────────────────────────

/** For everyone who was told the event was cancelled, member or guest (`recipientProfileId` null: no account, no
 *  preferences). `refunded` is somebody whose ticket money went back, or is on its way: they need a new ticket. */
export async function sendEventReinstatedEmail(params: {
  to:                 string
  recipientName:      string | null
  recipientProfileId: string | null
  eventTitle:         string
  whenAbsolute:       string
  eventUrl:           string
  refunded:           boolean
}) {
  const { to, recipientName, recipientProfileId, eventTitle, whenAbsolute, eventUrl, refunded } = params
  const greeting = guestGreeting(recipientName)
  const place = refunded
    ? 'Your refund still goes through, so you need a new ticket if you want to come.'
    : 'Your place still stands. If you can no longer come, you can change your answer on the event page.'
  const unsubscribeUrl = recipientProfileId
    ? buildUnsubscribeUrl({ baseUrl: BASE_URL, profileId: recipientProfileId, category: 'events' })
    : null
  const footer = unsubscribeUrl
    ? `You're receiving this because you RSVP'd or held a ticket.
      <a href="${BASE_URL}/settings/notifications" style="color:${palette.textMuted};">Manage preferences</a>
      · <a href="${unsubscribeUrl}" style="color:${palette.textMuted};">Unsubscribe from event emails</a>.`
    : `You are getting this because this address was used to hold a place at ${escapeHtml(eventTitle)}.`

  await enqueueEmail({
    to,
    subject: `Back on: ${eventTitle}`,
    ...(unsubscribeUrl ? { headers: listUnsubscribeHeaders(unsubscribeUrl) } : {}),
    html: emailShell(`
      ${emailKicker(`Event back on`)}
      <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(eventTitle)}</h1>
      <p data-fq="fq-p" style="${pStyle}">
        ${escapeHtml(greeting)}we told you this event was cancelled. It is back on. ${place}
      </p>
      ${emailFacts([{ label: 'When', html: escapeHtml(whenAbsolute) }])}
      ${emailButton(`View event`, `${eventUrl}`)}
      <hr data-fq="fq-rule" style="${dividerStyle}">
      <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">${footer}</p>
    `, ...(unsubscribeUrl ? [] : [{ text: `This email is about your place at ${escapeHtml(eventTitle)}.`, unsubscribe: false }])),
    text: `Event back on: ${eventTitle}

${greeting}we told you this event was cancelled. It is back on. ${place}

When: ${whenAbsolute}

View event: ${eventUrl}

${unsubscribeUrl ? `You're receiving this because you RSVP'd or held a ticket.
Manage preferences: ${BASE_URL}/settings/notifications
Unsubscribe from event emails: ${unsubscribeUrl}` : `You are getting this because this address was used to hold a place at ${eventTitle}.`}
`,
  })
}

// ── Event request declined ────────────────────────────────────────────────────

/** A host could not say yes to a request to join (LIVE-4626). Member or guest (`recipientProfileId` null). */
export async function sendEventRequestDeclinedEmail(params: {
  to:                 string
  recipientName:      string | null
  recipientProfileId: string | null
  eventTitle:         string
  whenAbsolute:       string
  eventUrl:           string
}) {
  const { to, recipientName, recipientProfileId, eventTitle, whenAbsolute, eventUrl } = params
  const line = `${guestGreeting(recipientName)}thank you for asking to join. The host could not say yes this time. You can ask again later from the event page.`
  const unsubscribeUrl = recipientProfileId
    ? buildUnsubscribeUrl({ baseUrl: BASE_URL, profileId: recipientProfileId, category: 'events' })
    : null
  const footer = unsubscribeUrl
    ? `You're receiving this because you asked to join.
      <a href="${BASE_URL}/settings/notifications" style="color:${palette.textMuted};">Manage preferences</a>
      · <a href="${unsubscribeUrl}" style="color:${palette.textMuted};">Unsubscribe from event emails</a>.`
    : `You are getting this because this address was used to ask to join ${escapeHtml(eventTitle)}.`

  await enqueueEmail({
    to,
    subject: `About your request: ${eventTitle}`,
    ...(unsubscribeUrl ? { headers: listUnsubscribeHeaders(unsubscribeUrl) } : {}),
    html: emailShell(`
      ${emailKicker(`Your request`)}
      <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(eventTitle)}</h1>
      <p data-fq="fq-p" style="${pStyle}">${escapeHtml(line)}</p>
      ${emailFacts([{ label: 'When', html: escapeHtml(whenAbsolute) }])}
      ${emailButton(`View event`, `${eventUrl}`)}
      <hr data-fq="fq-rule" style="${dividerStyle}">
      <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">${footer}</p>
    `, ...(unsubscribeUrl ? [] : [{ text: `This email is about your request to join ${escapeHtml(eventTitle)}.`, unsubscribe: false }])),
    text: `Your request: ${eventTitle}

${line}

When: ${whenAbsolute}

View event: ${eventUrl}

${unsubscribeUrl ? `You're receiving this because you asked to join.
Manage preferences: ${BASE_URL}/settings/notifications
Unsubscribe from event emails: ${unsubscribeUrl}` : `You are getting this because this address was used to ask to join ${eventTitle}.`}
`,
  })
}

// ── Event date changed ────────────────────────────────────────────────────────

/** For everyone holding a place, member or guest (`recipientProfileId` null: no account, no preferences). */
export async function sendEventDateChangedEmail(params: {
  to:                 string
  recipientName:      string | null
  recipientProfileId: string | null
  eventTitle:         string
  was:                string
  now:                string
  eventUrl:           string
  icsUrl:             string | null
}) {
  const { to, recipientName, recipientProfileId, eventTitle, was, now, eventUrl, icsUrl } = params
  const greeting = guestGreeting(recipientName)
  const unsubscribeUrl = recipientProfileId
    ? buildUnsubscribeUrl({ baseUrl: BASE_URL, profileId: recipientProfileId, category: 'events' })
    : null
  const footer = unsubscribeUrl
    ? `You're receiving this because you RSVP'd or held a ticket.
      <a href="${BASE_URL}/settings/notifications" style="color:${palette.textMuted};">Manage preferences</a>
      · <a href="${unsubscribeUrl}" style="color:${palette.textMuted};">Unsubscribe from event emails</a>.`
    : `You are getting this because this address was used to hold a place at ${escapeHtml(eventTitle)}.`

  await enqueueEmail({
    to,
    subject: `New time: ${eventTitle}`,
    ...(unsubscribeUrl ? { headers: listUnsubscribeHeaders(unsubscribeUrl) } : {}),
    html: emailShell(`
      ${emailKicker(`New date or time`)}
      <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(eventTitle)}</h1>
      <p data-fq="fq-p" style="${pStyle}">
        ${escapeHtml(greeting)}the host changed when this event happens. Your RSVP or ticket still stands.
        If the new time does not work, you can change your answer on the event page.
      </p>
      ${emailFacts([{ label: 'Now', html: escapeHtml(now) }, { label: 'Was', html: escapeHtml(was) }])}
      ${icsUrl ? `<p data-fq="fq-p" style="${pStyle}">If you saved it to your calendar, <a href="${icsUrl}">add it again</a> to update the time.</p>` : ''}
      ${emailButton(`View event`, `${eventUrl}`)}
      <hr data-fq="fq-rule" style="${dividerStyle}">
      <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">${footer}</p>
    `, ...(unsubscribeUrl ? [] : [{ text: `This email is about your place at ${escapeHtml(eventTitle)}.`, unsubscribe: false }])),
    text: `New date or time: ${eventTitle}

${greeting}the host changed when this event happens. Your RSVP or ticket still stands. If the new time does not work, you can change your answer on the event page.

Now: ${now}
Was: ${was}
${icsUrl ? `\nIf you saved it to your calendar, add it again to update the time: ${icsUrl}\n` : ''}
View event: ${eventUrl}

${unsubscribeUrl ? `You're receiving this because you RSVP'd or held a ticket.
Manage preferences: ${BASE_URL}/settings/notifications
Unsubscribe from event emails: ${unsubscribeUrl}` : `You are getting this because this address was used to hold a place at ${eventTitle}.`}
`,
  })
}

// ── Guest event cancellation email ────────────────────────────────────────────
//
// The one email in the guest set that is NOT optional in any sense: a guest who is not told has no
// other way to find out. They have no account to sign into, no notification bell, and the event
// page they RSVP'd from is a link they may never open again. Somebody drives to a car park.
//
// Same transactional carve-out as sendGuestRsvpConfirmationEmail above (no profile id, so no
// unsubscribe token; suppression still applies at drain time inside sendRawEmail).
//
// `refunded` arrived with LIVE-315. Until #2556 a guest seat was always a free RSVP
// (capture_guest_rsvp refuses ticketed events outright), so there was never a charge to reverse.
// A guest can now BUY a ticket with a card and an address and no account, and a cancellation
// queues that ticket's refund like any member's (lib/events/cancellation.ts). The refund is the
// only thing that changes here: no location is ever rendered in this message, so the hidden-address
// rule of ADR-854 has nothing to gate.
export async function sendGuestEventCancelledEmail(params: {
  to:           string
  guestName:    string | null
  eventTitle:   string
  whenAbsolute: string
  eventUrl:     string
  /** True for a guest TICKET holder: their refund is queued, and the copy says so. Default false. */
  refunded?:    boolean
}) {
  const { to, guestName, eventTitle, whenAbsolute, eventUrl } = params
  const refunded = params.refunded === true
  const greeting = guestGreeting(guestName)
  const releasedHtml = refunded
    ? `<p data-fq="fq-p" style="${pStyle}"><strong>A full refund has been requested for your ticket.</strong> Check your original payment method for the refund.</p>`
    : ''
  const releasedText = refunded
    ? `\nA full refund has been requested for your ticket. Check your original payment method for the refund.\n`
    : ''
  const reason = refunded ? 'buy a ticket to' : 'hold a place at'

  await enqueueEmail({
    to,
    subject: `Cancelled: ${eventTitle}`,
    html: emailShell(`
      ${emailKicker(`Event cancelled`)}
      <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(eventTitle)}</h1>
      <p data-fq="fq-p" style="${pStyle}">
        ${escapeHtml(greeting)}this event has been cancelled and will not be going ahead.
        You do not need to attend.
      </p>
      ${releasedHtml}
      ${emailFacts([{ label: 'When', html: escapeHtml(whenAbsolute) }])}
      ${emailButton(`View event`, `${eventUrl}`)}
      <hr data-fq="fq-rule" style="${dividerStyle}">
      <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">
        You are getting this because this address was used to ${reason} ${escapeHtml(eventTitle)}.
      </p>
    `, { text: `This email is about your place at ${escapeHtml(eventTitle)}.`, unsubscribe: false }),
    text: `Event cancelled: ${eventTitle}

${greeting}this event has been cancelled and will not be going ahead. You do not need to attend.
${releasedText}
When: ${whenAbsolute}

View event: ${eventUrl}

You are getting this because this address was used to ${reason} ${eventTitle}.
`,
  })
}


// ── Guest event reminder email ────────────────────────────────────────────────
//
// The guest leg of the reminder cron. Email only: the other two channels the cron drives are push
// (needs a registered device) and SMS (needs a consent record under the A2P track), and a guest has
// neither, so there is nothing to gate and nothing to send on those.
//
// TWO WAYS A GUEST HOLDS A PLACE (LIVE-320). `held` says which row the address came from, and it
// decides only the intro line, the footer and the one offer:
//   'rsvp'   (default) an event_rsvps guest seat: "this address was used to RSVP", and plans can
//            change on the event page. The message this sender always rendered, unchanged.
//   'ticket' an event_tickets guest purchase: the footer the ticket RECEIPT uses ("this address was
//            used to buy a ticket", "if that was not you, reply"), plus the receipt's one account
//            offer, `claimUrl`, which is a magic link at /sign-in and nothing else (the tap is what
//            proves the address; lib/events/guest-ticket-email.ts owns why). No preference link and
//            no unsubscribe link, because a guest has no profile for either to key on.
//
// 🔴 `location` MUST ARRIVE ALREADY GATED, exactly as in sendGuestRsvpConfirmationEmail: a guest
// never satisfies the going/waitlist/ticket test that unlocks a withheld address on the event page,
// so a hidden-address event sends the city line here too. A reminder is the easiest place to leak
// an address by accident, because it is sent by a cron rather than composed by a person.
export async function sendGuestEventReminderEmail(params: {
  to:           string
  guestName:    string | null
  eventTitle:   string
  whenLabel:    string
  whenAbsolute: string
  location:     string | null
  eventUrl:     string
  /** Which row holds this guest's place. Defaults to 'rsvp'. 'reminder' (LIVE-3546) holds no place at all:
   *  the address asked for one reminder about a listing Frequency put up for an organizer (no RSVP there). */
  held?:        'rsvp' | 'ticket' | 'reminder'
  /** The receipt's account offer, for a ticket only: a /sign-in magic link carrying the address. */
  claimUrl?:    string | null
  /** LIVE-3546: a reminder asked for now is queued for later (runAfter), once per address and event (dedupeKey). */
  queue?:       { runAfter?: Date; dedupeKey?: string }
}) {
  const { to, guestName, eventTitle, whenLabel, whenAbsolute, location, eventUrl } = params
  const held = params.held ?? 'rsvp'
  const claimUrl = held === 'ticket' && params.claimUrl ? params.claimUrl : null
  const greeting = guestGreeting(guestName)

  const intro = held === 'ticket'
    ? 'a quick reminder that you have a ticket for this one.'
    : held === 'reminder'
      ? 'here is the reminder you asked for. The organizer runs this one, so check the event page for the latest details.'
      : 'a quick reminder that you said you were coming.'

  const accountOfferHtml = claimUrl ? `
      <hr data-fq="fq-rule" style="${dividerStyle}">
      <p data-fq="fq-p" style="${pStyle}">
        <strong>Put this ticket in an account.</strong> Tap below and we will email you a sign in link
        at this address. Once you are in, this ticket is on your account with everything else you have
        said yes to.
      </p>
      <p style="margin:0 0 8px;">
        <a href="${claimUrl}" style="color:${palette.emailPrimaryStrong};font-weight:600;">Add this ticket to an account</a>
      </p>` : ''

  const footerHtml = held === 'ticket'
    ? `You are getting this because this address was used to buy a ticket to ${escapeHtml(eventTitle)}.
        If that was not you, reply to this email and we will sort it out.`
    : held === 'reminder'
      ? `You are getting this because this address asked for a reminder about ${escapeHtml(eventTitle)}.
        This is the only email we send for it.`
      : `You are getting this because this address was used to RSVP to ${escapeHtml(eventTitle)}.
        Plans change, and that is okay. You can say so on the event page.`

  const footerText = held === 'ticket'
    ? `You are getting this because this address was used to buy a ticket to ${eventTitle}.
If that was not you, reply to this email and we will sort it out.`
    : held === 'reminder'
      ? `You are getting this because this address asked for a reminder about ${eventTitle}.
This is the only email we send for it.`
      : `You are getting this because this address was used to RSVP to ${eventTitle}.
Plans change, and that is okay. You can say so on the event page.`

  const accountOfferText = claimUrl
    ? `
Put this ticket in an account. Open the link below and we will email you a sign in link at
this address. Once you are in, this ticket is on your account with everything else you have
said yes to.
Add this ticket to an account: ${claimUrl}
`
    : ''

  await enqueueEmail({
    to,
    subject: `${whenLabel}: ${eventTitle}`,
    html: emailShell(`
      ${emailKicker(`${escapeHtml(whenLabel)}`)}
      <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(eventTitle)}</h1>
      <p data-fq="fq-p" style="${pStyle}">${escapeHtml(greeting)}${intro}</p>
      ${emailFacts([{ label: 'When', html: escapeHtml(whenAbsolute) }, { label: 'Where', html: location ? `${escapeHtml(location)}` : '' }])}
      ${emailButton(`View event`, `${eventUrl}`)}${accountOfferHtml}
      <hr data-fq="fq-rule" style="${dividerStyle}">
      <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">
        ${footerHtml}
      </p>
    `, { text: held === 'reminder' ? `Your reminder for ${escapeHtml(eventTitle)}.` : `This email is about your place at ${escapeHtml(eventTitle)}.`, unsubscribe: false }),
    text: `${whenLabel}: ${eventTitle}

${greeting}${intro}

When: ${whenAbsolute}
${location ? `Where: ${location}\n` : ''}
View event: ${eventUrl}
${accountOfferText}
${footerText}
`,
  }, params.queue)
}


// ── "Did you make it?" after a gathering (LIVE-802, LIVE-803, ADR-1720) ──────────────────
//
// The invite loop. The day after a gathering, everyone who said yes hears from us once: did you
// make it? Yes records attendance (app/api/events/made-it). The note carries the group's next
// date and a bring-a-friend link, so the answer points at the next room with people in it.
//
// A GUEST (no account) also gets one Join free button, a /sign-in link carrying the address,
// which moves the RSVP into an account. ADR-854 lets an unproven address receive a delivery about
// the thing it said yes to and nothing else; this note is about that event, once (the caller's
// dedupe key). The suppression list is the gate, checked by the caller and again at drain.
// A MEMBER gets the events-category unsubscribe, like every other event email.
export async function sendMadeItEmail(params: {
  to:            string
  name:          string | null
  eventTitle:    string
  eventUrl:      string
  /** The signed Yes link (lib/events/made-it.ts madeItUrl). */
  madeItUrl:     string
  /** The group's next gathering, when there is one. */
  next:          { title: string; whenAbsolute: string; url: string; shareUrl: string } | null
  /** Guests only: the /sign-in link carrying the address. */
  joinUrl?:      string | null
  /** Members only: the events-category one-click unsubscribe. */
  unsubscribeUrl?: string | null
  dedupeKey:     string
}) {
  const { to, name, eventTitle, eventUrl, madeItUrl, next, dedupeKey } = params
  const joinUrl = params.joinUrl ?? null
  const unsubscribeUrl = params.unsubscribeUrl ?? null
  const greeting = guestGreeting(name)
  const intro = `did you make it to ${eventTitle}? Tap yes and the Host knows you came.`
  const nextLine = next ? `It meets next on ${next.whenAbsolute}: ${next.title}.` : null
  const friendLine = next ? 'Know someone who would like it? Send them this link and come together.' : null
  const offer = joinUrl
    ? 'Want more like this? Join free with this same address. Your RSVPs move into one account, and you can see what is on near you each week.'
    : null
  const footer = joinUrl
    ? `You are receiving this follow-up because this address was used for ${eventTitle}.`
    : `You are getting this because you said yes to ${eventTitle}.`

  await enqueueEmail({
    to,
    subject: `Did you make it to ${eventTitle}?`,
    ...(unsubscribeUrl ? { headers: listUnsubscribeHeaders(unsubscribeUrl) } : {}),
    html: emailShell(`
      <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(eventTitle)}</h1>
      <p data-fq="fq-p" style="${pStyle}">${escapeHtml(greeting)}${escapeHtml(intro)}</p>
      ${emailButton(`Yes, I made it`, `${madeItUrl}`)}
      <p data-fq="fq-p" style="${pStyle}margin-top:16px;"><a href="${eventUrl}" style="color:${palette.emailPrimaryStrong};">Not this time</a></p>${next ? `
      <hr data-fq="fq-rule" style="${dividerStyle}">
      <p data-fq="fq-p" style="${pStyle}">${escapeHtml(nextLine ?? '')}</p>
      <p data-fq="fq-p" style="${pStyle}"><a href="${next.url}" style="color:${palette.emailPrimaryStrong};font-weight:700;">See the next one</a></p>
      <p data-fq="fq-p" style="${pStyle}">${escapeHtml(friendLine ?? '')}<br><a href="${next.shareUrl}" style="color:${palette.emailPrimaryStrong};overflow-wrap:anywhere;word-break:break-all;">${escapeHtml(next.shareUrl)}</a></p>` : ''}${offer ? `
      <hr data-fq="fq-rule" style="${dividerStyle}">
      <p data-fq="fq-p" style="${pStyle}">${escapeHtml(offer)}</p>
      <p style="margin:0 0 8px;"><a href="${joinUrl}" style="color:${palette.emailPrimaryStrong};font-weight:600;">Set up your account</a></p>` : ''}
      <hr data-fq="fq-rule" style="${dividerStyle}">
      <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">${escapeHtml(footer)}${unsubscribeUrl ? ` <a href="${unsubscribeUrl}" style="color:${palette.textMuted};">Unsubscribe from event emails</a>` : ''}</p>
    `, { text: escapeHtml(footer), unsubscribe: !joinUrl }),
    text: `Did you make it to ${eventTitle}?

${greeting}${intro}

Yes, I made it: ${madeItUrl}
Not this time: ${eventUrl}
${next ? `
${nextLine}
See the next one: ${next.url}
${friendLine}
${next.shareUrl}
` : ''}${offer ? `
${offer}
Set up your account: ${joinUrl}
` : ''}
${footer}${unsubscribeUrl ? `
Unsubscribe from event emails: ${unsubscribeUrl}` : ''}
`,
  }, { dedupeKey })
}

// ── Guest event update email (a host broadcast to a guest ticket holder, LIVE-320) ──────
//
// The guest half of sendEventUpdateEmail below, for the platform-hosted broadcast lane: the host
// of an event a GUEST bought a ticket to writes to everyone holding one. A guest has no profile,
// so there is no 'dispatches' preference to read and no profile-keyed unsubscribe token to mint;
// the address-level suppression list is the one gate (isSuppressed, checked by the caller and
// again inside sendRawEmail at drain). The footer therefore says what this is and how to stop it
// in the only way a guest can: by replying. Under ADR-854 an unproven address may receive a
// delivery about the thing it bought and nothing else, and a host's update about that very event
// is that delivery. The host-Space lane does not use this sender: it carries guests through the
// campaign seam, which mints its own per-recipient unsubscribe.
export async function sendGuestEventUpdateEmail(params: {
  to:          string
  eventTitle:  string
  updateTitle: string | null
  body:        string
  eventUrl:    string
}) {
  const { to, eventTitle, updateTitle, body, eventUrl } = params

  await enqueueEmail({
    to,
    subject: updateTitle ? `${eventTitle}: ${updateTitle}` : `Update from ${eventTitle}`,
    html: emailShell(`
      ${emailKicker(`Event update`)}
      <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(updateTitle ?? eventTitle)}</h1>
      ${updateTitle ? `<p data-fq="fq-p" style="${pStyle}"><strong>${escapeHtml(eventTitle)}</strong></p>` : ''}
      <p data-fq="fq-p" style="${pStyle}">Hi,</p>
      <p data-fq="fq-p" style="${pStyle}">${escapeHtml(body).replace(/\n/g, '<br>')}</p>
      ${emailButton(`View event`, `${eventUrl}`)}
      <hr data-fq="fq-rule" style="${dividerStyle}">
      <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">
        You are getting this because this address was used to buy a ticket to ${escapeHtml(eventTitle)},
        and the host sent an update to everyone holding one. If that was not you, or you would rather
        not hear from this event again, reply to this email and we will sort it out.
      </p>
    `, { text: `This email is about your ticket to ${escapeHtml(eventTitle)}.`, unsubscribe: false }),
    text: `Event update: ${updateTitle ? `${eventTitle}: ${updateTitle}` : eventTitle}

Hi,

${body}

View event: ${eventUrl}

You are getting this because this address was used to buy a ticket to ${eventTitle}, and the host
sent an update to everyone holding one. If that was not you, or you would rather not hear from this
event again, reply to this email and we will sort it out.
`,
  })
}


// ── Event update email (host Dispatch → guests, ADR-255 email channel) ────────
// A host update that goes on the event wall AND out to guests by email. Rides the
// 'dispatches' preference category (the same one push + SMS use), so a guest's
// email preference + suppression both hold; the caller runs shouldSend per guest.

export async function sendEventUpdateEmail(params: {
  to:                 string
  recipientName:      string
  recipientProfileId: string
  eventTitle:         string
  updateTitle:        string | null
  body:               string
  eventUrl:           string
}) {
  const { to, recipientName, recipientProfileId, eventTitle, updateTitle, body, eventUrl } = params

  const unsubscribeUrl = buildUnsubscribeUrl({
    baseUrl:   BASE_URL,
    profileId: recipientProfileId,
    category:  'dispatches',
  })

  await enqueueEmail({
    to,
    subject: updateTitle ? `${eventTitle}: ${updateTitle}` : `Update from ${eventTitle}`,
    headers: listUnsubscribeHeaders(unsubscribeUrl),
    html: eventUpdateHtml({ recipientName, eventTitle, updateTitle, body, eventUrl, unsubscribeUrl }),
    text: eventUpdateText({ recipientName, eventTitle, updateTitle, body, eventUrl, unsubscribeUrl }),
  })
}

function eventUpdateHtml({ recipientName, eventTitle, updateTitle, body, eventUrl, unsubscribeUrl }: {
  recipientName: string; eventTitle: string; updateTitle: string | null; body: string
  eventUrl: string; unsubscribeUrl: string
}): string {
  return emailShell(`
    ${emailKicker(`Event update`)}
    <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(updateTitle ?? eventTitle)}</h1>
    ${updateTitle ? `<p data-fq="fq-p" style="${pStyle}"><strong>${escapeHtml(eventTitle)}</strong></p>` : ''}
    <p data-fq="fq-p" style="${pStyle}">Hi ${escapeHtml(recipientName)},</p>
    <p data-fq="fq-p" style="${pStyle}">${escapeHtml(body).replace(/\n/g, '<br>')}</p>
    ${emailButton(`View event`, `${eventUrl}`)}
    <hr data-fq="fq-rule" style="${dividerStyle}">
    <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">
      You're receiving this because you RSVP'd to this event.
      <a href="${BASE_URL}/settings/notifications" style="color:${palette.textMuted};">Manage preferences</a>
      · <a href="${unsubscribeUrl}" style="color:${palette.textMuted};">Unsubscribe from dispatch emails</a>.
    </p>
  `)
}

function eventUpdateText({ recipientName, eventTitle, updateTitle, body, eventUrl, unsubscribeUrl }: {
  recipientName: string; eventTitle: string; updateTitle: string | null; body: string
  eventUrl: string; unsubscribeUrl: string
}): string {
  return `Event update: ${updateTitle ? `${eventTitle}: ${updateTitle}` : eventTitle}

Hi ${recipientName},

${body}

View event: ${eventUrl}

You're receiving this because you RSVP'd to this event.
Manage preferences: ${BASE_URL}/settings/notifications
Unsubscribe from dispatch emails: ${unsubscribeUrl}
`
}


// ── Booking emails (1:1 booking lifecycle, ADR-605 P3) ─────────────────────────
// Confirmation (to the member + the owner, with an .ics attachment), reminder, and
// cancellation. Same enqueueEmail outbox + suppression guard as every other send.
// Voice: plain, camp-counselor, no em/en dashes. whenAbsolute is pre-formatted in
// the Space timezone by the caller (labeled), so these builders stay tz-agnostic.

/** BOOK-010: where a booked session happens, as the owner set it on the service. */
export interface BookingWhere {
  kind: 'in_person' | 'phone' | 'video'
  value: string
}

/** The "Where" line for a booking email, as plain text. Pure. */
function bookingWhereText(where: BookingWhere): string {
  if (where.kind === 'phone') return `Phone call: ${where.value}`
  if (where.kind === 'video') return `Video call: ${where.value}`
  return `In person: ${where.value}`
}

/** The "Where" line as HTML. A video link is a link. Pure. */
function bookingWhereHtml(where: BookingWhere | null | undefined): string {
  if (!where) return ''
  const label = where.kind === 'phone' ? 'Phone call' : where.kind === 'video' ? 'Video call' : 'In person'
  const value =
    where.kind === 'video' && /^https?:\/\//i.test(where.value)
      ? `<a href="${escapeHtml(where.value)}" style="overflow-wrap:anywhere;">${escapeHtml(where.value)}</a>`
      : escapeHtml(where.value)
  return `<p data-fq="fq-p" style="${pStyle}"><strong>${label}:</strong> ${value}</p>`
}

/** LIVE-3887: the Space's booking policy as the booker's email prints it, the owner's own lines kept as
 *  lines. '' when the Space wrote none. */
function bookingPolicyHtml(policy: string | null | undefined): string {
  const text = (policy ?? '').trim()
  if (!text) return ''
  return `<p data-fq="fq-muted" style="${pStyle}font-size:13px;color:${palette.textMuted};margin-top:24px;"><strong>Booking policy</strong><br>${escapeHtml(text).replace(/\n/g, '<br>')}</p>`
}

function bookingPolicyText(policy: string | null | undefined): string {
  const text = (policy ?? '').trim()
  return text ? `\nBooking policy:\n${text}\n` : ''
}

/** BOOK-035: how the owner reaches the booker, printed on the owner's booking notices. `email` is the
 *  address a website guest typed (null for a member); `answers` are the booking questions, a phone one
 *  flagged so it prints as a tap-to-call link. */
export interface BookerContact {
  email: string | null
  answers: { label: string; value: string; phone: boolean }[]
}

function telLink(raw: string): string | null {
  const digits = raw.replace(/\D/g, '')
  if (digits.length < 7 || digits.length > 15) return null
  return `tel:${raw.trim().startsWith('+') ? '+' : ''}${digits}`
}

function bookerContactHtml(c: BookerContact | null | undefined): string {
  if (!c || (!c.email && c.answers.length === 0)) return ''
  const lines: string[] = []
  if (c.email) lines.push(`<strong>Email:</strong> <a href="mailto:${escapeHtml(c.email)}">${escapeHtml(c.email)}</a>`)
  for (const a of c.answers) {
    const tel = a.phone ? telLink(a.value) : null
    const value = tel ? `<a href="${escapeHtml(tel)}">${escapeHtml(a.value)}</a>` : escapeHtml(a.value).replace(/\n/g, '<br>')
    lines.push(`<strong>${escapeHtml(a.label)}:</strong> ${value}`)
  }
  return `<p data-fq="fq-p" style="${pStyle}">${lines.join('<br>')}</p>`
}

function bookerContactText(c: BookerContact | null | undefined): string {
  if (!c || (!c.email && c.answers.length === 0)) return ''
  const lines: string[] = []
  if (c.email) lines.push(`Email: ${c.email}`)
  for (const a of c.answers) lines.push(`${a.label}: ${a.value}`)
  return `${lines.join('\n')}\n`
}

export async function sendBookingConfirmationEmail(params: {
  to: string
  recipientName: string
  audience: 'member' | 'owner'
  recipientIsGuest?: boolean
  spaceName: string
  serviceName: string | null
  /** BOOK-010: where it happens. Omitted when the service names no place. */
  where?: BookingWhere | null
  whenAbsolute: string
  durationMinutes: number
  otherPartyName: string | null
  manageUrl: string
  icsBase64: string | null
  /** The "Made with Frequency" mark (LIVE-804); the customer's copy carries it, the owner's does not. */
  madeWith?: { label: string; url: string } | null
  /** LIVE-3887: the Space's booking policy, on the booker's copy. Omitted or '' prints none. */
  policy?: string | null
  /** BOOK-035: the owner's copy says how to reach the booker (email, phone, answers). Omitted prints none. */
  contact?: BookerContact | null
}) {
  const { to, serviceName, spaceName, audience } = params
  const subject =
    audience === 'owner'
      ? `New booking: ${serviceName ?? 'a session'}${params.otherPartyName ? ` with ${params.otherPartyName}` : ''}`
      : `You're booked: ${serviceName ?? spaceName}`
  await enqueueEmail({
    to,
    subject,
    html: bookingConfirmationHtml(params),
    text: bookingConfirmationText(params),
    ...(params.icsBase64
      ? { attachments: [{ filename: 'booking.ics', content: params.icsBase64 }] }
      : {}),
  })
}

// ── Guest booking hold: "Confirm your booking" (SCAN-834) ──────────────────────────────────────
// A website visitor typed a name and an email and picked a time. Nothing is booked until they click the
// link below, which is what proves the address is theirs: so this is a permission request (transactional),
// not a confirmation, and it carries no calendar file. A guest is not a member, so the footer says why
// they got it and offers no manage-emails control (there is nothing to manage; ignoring it is enough).

export async function sendGuestBookingConfirmEmail(params: {
  to: string
  guestName: string
  spaceName: string
  serviceName: string | null
  whenAbsolute: string
  durationMinutes: number
  confirmUrl: string
  holdMinutes: number
  /** LIVE-3887: the Space's booking policy, read before the guest confirms. Omitted or '' prints none. */
  policy?: string | null
}) {
  await enqueueEmail({
    to: params.to,
    subject: `Confirm your booking with ${params.spaceName}`,
    html: guestBookingConfirmHtml(params),
    text: guestBookingConfirmText(params),
  })
}

function guestBookingFooter(spaceName: string): EmailFooter {
  return {
    text: `You're receiving this because someone entered this email to book a time with ${escapeHtml(spaceName)}. If that was not you, ignore it and nothing happens.`,
    unsubscribe: false,
  }
}

function guestBookingConfirmHtml(p: {
  guestName: string
  spaceName: string
  serviceName: string | null
  whenAbsolute: string
  durationMinutes: number
  confirmUrl: string
  holdMinutes: number
  policy?: string | null
}): string {
  const title = p.serviceName ?? `Session with ${p.spaceName}`
  return emailShell(`
    ${emailKicker(`One quick step`)}
    <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(title)}</h1>
    <p data-fq="fq-p" style="${pStyle}">Hi ${escapeHtml(p.guestName)}, we are holding this time for you. Confirm it below and it is yours.</p>
    <p data-fq="fq-p" style="${pStyle}">
      <strong>${escapeHtml(p.whenAbsolute)}</strong><br>
      <span data-fq="fq-muted" style="color:${palette.textMuted};">${p.durationMinutes} minute session with ${escapeHtml(p.spaceName)}</span>
    </p>
    <p style="margin:0 0 28px;">
      ${emailButton(`Confirm my booking`, `${p.confirmUrl}`)}
    </p>
    ${bookingPolicyHtml(p.policy)}
    <p data-fq="fq-muted" style="${pStyle}font-size:13px;color:${palette.textMuted};">
      The hold lasts ${p.holdMinutes} minutes. After that the time opens up again and you can book a fresh one.<br>
      If the button doesn't work, paste this into your browser:<br>
      <a href="${p.confirmUrl}" style="color:${palette.textMuted};overflow-wrap:anywhere;word-break:break-all;">${p.confirmUrl}</a>
    </p>
  `, guestBookingFooter(p.spaceName))
}

function guestBookingConfirmText(p: {
  guestName: string
  spaceName: string
  serviceName: string | null
  whenAbsolute: string
  durationMinutes: number
  confirmUrl: string
  holdMinutes: number
  policy?: string | null
}): string {
  return `One quick step: ${p.serviceName ?? p.spaceName}

Hi ${p.guestName}, we are holding this time for you. Confirm it here and it is yours:

${p.confirmUrl}

When: ${p.whenAbsolute}
Length: ${p.durationMinutes} minute session with ${p.spaceName}
${bookingPolicyText(p.policy)}
The hold lasts ${p.holdMinutes} minutes. After that the time opens up again and you can book a fresh one.

If that was not you, ignore this email and nothing happens.`
}

// ── Booking request, to the owner and host (BOOK-026) ─────────────────────────────────────────
// A website guest picked a time and is holding it until they click their confirm link. Before this, the
// owner heard nothing until that click, so a guest who mistyped their address (the confirm email bounces)
// vanished without a trace. This tells the owner and the host at once, with the address the guest typed,
// so they can write back. No .ics: nothing is booked yet; the confirmed booking sends its own.

export async function sendBookingRequestOwnerEmail(params: {
  to: string
  recipientName: string
  spaceName: string
  serviceName: string | null
  whenAbsolute: string
  durationMinutes: number
  guestName: string
  guestEmail: string
  holdMinutes: number
  bookingsUrl: string
  /** BOOK-035: the phone and other answers the guest gave. Omitted prints only the email. */
  answers?: BookerContact['answers']
}) {
  await enqueueEmail({
    to: params.to,
    subject: `Booking request: ${params.serviceName ?? 'a session'} with ${params.guestName}`,
    html: bookingRequestOwnerHtml(params),
    text: bookingRequestOwnerText(params),
  })
}

function bookingRequestOwnerHtml(p: {
  recipientName: string
  spaceName: string
  serviceName: string | null
  whenAbsolute: string
  durationMinutes: number
  guestName: string
  guestEmail: string
  holdMinutes: number
  bookingsUrl: string
  answers?: BookerContact['answers']
}): string {
  const title = p.serviceName ?? `Session with ${p.spaceName}`
  return emailShell(`
    ${emailKicker(`Booking request`)}
    <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(title)}</h1>
    <p data-fq="fq-p" style="${pStyle}">Hi ${escapeHtml(p.recipientName)}, ${escapeHtml(p.guestName)} just picked a time.</p>
    <p data-fq="fq-p" style="${pStyle}">
      <strong>${escapeHtml(p.whenAbsolute)}</strong><br>
      <span data-fq="fq-muted" style="color:${palette.textMuted};">${p.durationMinutes} minute session</span>
    </p>
    <p data-fq="fq-p" style="${pStyle}"><strong>Email they gave:</strong> <a href="mailto:${escapeHtml(p.guestEmail)}">${escapeHtml(p.guestEmail)}</a></p>
    ${bookerContactHtml({ email: null, answers: p.answers ?? [] })}
    <p data-fq="fq-p" style="${pStyle}">We sent them a link to confirm. The time is held for ${p.holdMinutes} minutes, and once they click it you get the booking with a calendar invite. If you never get that, the address may have a typo, so reach out to them directly.</p>
    ${emailButton(`See your bookings`, `${p.bookingsUrl}`)}
  `)
}

function bookingRequestOwnerText(p: {
  recipientName: string
  spaceName: string
  serviceName: string | null
  whenAbsolute: string
  durationMinutes: number
  guestName: string
  guestEmail: string
  holdMinutes: number
  bookingsUrl: string
  answers?: BookerContact['answers']
}): string {
  return `Booking request: ${p.serviceName ?? p.spaceName}

Hi ${p.recipientName}, ${p.guestName} just picked a time.

When: ${p.whenAbsolute}
Length: ${p.durationMinutes} minute session
Email they gave: ${p.guestEmail}
${bookerContactText({ email: null, answers: p.answers ?? [] })}
We sent them a link to confirm. The time is held for ${p.holdMinutes} minutes, and once they click it you get the booking with a calendar invite. If you never get that, the address may have a typo, so reach out to them directly.

See your bookings: ${p.bookingsUrl}`
}

function bookingConfirmationHtml(p: {
  recipientName: string
  audience: 'member' | 'owner'
  recipientIsGuest?: boolean
  spaceName: string
  serviceName: string | null
  where?: BookingWhere | null
  whenAbsolute: string
  durationMinutes: number
  otherPartyName: string | null
  manageUrl: string
  madeWith?: { label: string; url: string } | null
  policy?: string | null
  contact?: BookerContact | null
}): string {
  const eyebrow = p.audience === 'owner' ? 'New booking' : "You're booked"
  const title = p.serviceName ?? `Session with ${p.spaceName}`
  const intro =
    p.audience === 'owner'
      ? `Hi ${escapeHtml(p.recipientName)}, ${escapeHtml(p.otherPartyName ?? 'a member')} just booked a time with you.`
      : `Hi ${escapeHtml(p.recipientName)}, your time with ${escapeHtml(p.spaceName)} is set. Your booking details are below.`
  return emailShell(`
    ${emailKicker(`${eyebrow}`)}
    <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(String(title))}</h1>
    <p data-fq="fq-p" style="${pStyle}">${intro}</p>
    <p data-fq="fq-p" style="${pStyle}">
      <strong>${escapeHtml(p.whenAbsolute)}</strong><br>
      <span data-fq="fq-muted" style="color:${palette.textMuted};">${p.durationMinutes} minute session</span>
    </p>
    ${bookingWhereHtml(p.where)}
    ${p.audience === 'owner' ? bookerContactHtml(p.contact) : ''}
    ${emailButton(`View booking`, `${p.manageUrl}`)}
    ${p.audience === 'member' ? bookingPolicyHtml(p.policy) : ''}
    ${
      p.madeWith
        ? `<p data-fq="fq-muted" style="font-size:12px;color:${palette.textMuted};margin:28px 0 0;"><a href="${p.madeWith.url}" style="color:${palette.textMuted};">${escapeHtml(p.madeWith.label)}</a></p>`
        : ''
    }
  `, p.recipientIsGuest ? { text: `This email is about your booking with ${escapeHtml(p.spaceName)}.`, unsubscribe: false } : undefined)
}

function bookingConfirmationText(p: {
  recipientName: string
  audience: 'member' | 'owner'
  spaceName: string
  serviceName: string | null
  where?: BookingWhere | null
  whenAbsolute: string
  durationMinutes: number
  otherPartyName: string | null
  manageUrl: string
  madeWith?: { label: string; url: string } | null
  policy?: string | null
  contact?: BookerContact | null
}): string {
  const intro =
    p.audience === 'owner'
      ? `Hi ${p.recipientName}, ${p.otherPartyName ?? 'a member'} just booked a time with you.`
      : `Hi ${p.recipientName}, your time with ${p.spaceName} is set.`
  return `${p.audience === 'owner' ? 'New booking' : "You're booked"}: ${p.serviceName ?? p.spaceName}

${intro}

When: ${p.whenAbsolute}
Length: ${p.durationMinutes} minute session
${p.where ? `${bookingWhereText(p.where)}\n` : ''}${p.audience === 'owner' ? bookerContactText(p.contact) : ''}
View booking: ${p.manageUrl}
${p.audience === 'member' ? bookingPolicyText(p.policy) : ''}${p.madeWith ? `\n${p.madeWith.label}: ${p.madeWith.url}\n` : ''}`
}

interface BookingReminderEmailParams {
  to: string
  recipientName: string
  spaceName: string
  serviceName: string | null
  /** BOOK-010: where it happens. Omitted when the service names no place. */
  where?: BookingWhere | null
  whenAbsolute: string
  manageUrl: string
}

/** Render the booking-reminder email into an outbox-ready payload. PURE (no IO), so the
 *  notification router (ADR-627) can transport it and a caller can enqueue it directly. */
export function buildBookingReminderEmail(params: BookingReminderEmailParams): EmailPayload {
  return {
    to: params.to,
    subject: `Reminder: ${params.serviceName ?? params.spaceName}`,
    html: emailShell(`
      ${emailKicker(`Reminder`)}
      <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(params.serviceName ?? params.spaceName)}</h1>
      <p data-fq="fq-p" style="${pStyle}">Hi ${escapeHtml(params.recipientName)}, this is a reminder of your upcoming session.</p>
      <p data-fq="fq-p" style="${pStyle}"><strong>${escapeHtml(params.whenAbsolute)}</strong></p>
      ${bookingWhereHtml(params.where)}
      ${emailButton(`View booking`, `${params.manageUrl}`)}
    `),
    text: `Reminder: ${params.serviceName ?? params.spaceName}

Hi ${params.recipientName}, this is a reminder of your upcoming session.

When: ${params.whenAbsolute}
${params.where ? `${bookingWhereText(params.where)}\n` : ''}
View booking: ${params.manageUrl}
`,
  }
}

// ── The follow-up after a session (BOOK-020) ─────────────────────────────────
// Built, not sent: lib/spaces/booking-notify.ts (runBookingFollowUp) sends it a couple of hours after a
// booked session ends, inside the lifecycle caps. Thanks, book the same thing again, leave a review. The
// owner's own line rides above the buttons when they wrote one. Plain voice, no feelings narrated.

interface BookingFollowUpEmailParams {
  to: string
  recipientName: string
  spaceName: string
  serviceName: string | null
  /** The owner's own line. Empty when they wrote none. */
  note: string
  /** Opens the Book page on the same service. */
  bookAgainUrl: string
  /** Opens the Space's reviews. */
  reviewUrl: string
  unsubscribeUrl: string
}

export function buildBookingFollowUpEmail(params: BookingFollowUpEmailParams): EmailPayload {
  const what = params.serviceName ?? 'your session'
  const subject = `Thanks for coming to ${params.spaceName}`
  const lead = `Hi ${params.recipientName}, thanks for booking ${what} with ${params.spaceName}.`
  const ask = `If it was worth your time, a short review helps the next person decide.`
  return {
    to: params.to,
    subject,
    headers: listUnsubscribeHeaders(params.unsubscribeUrl),
    html: emailShell(`
      ${emailKicker(`Thank you`)}
      <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(subject)}</h1>
      <p data-fq="fq-p" style="${pStyle}">${escapeHtml(lead)}</p>
      ${params.note ? `<p data-fq="fq-p" style="${pStyle}">${escapeHtml(params.note)}</p>` : ''}
      ${emailButton(`Book again`, `${params.bookAgainUrl}`)}
      <p data-fq="fq-p" style="${pStyle}">${escapeHtml(ask)}</p>
      <p data-fq="fq-p" style="${pStyle}"><a href="${params.reviewUrl}" style="color:${palette.emailPrimaryStrong};font-weight:600;">Leave a review</a></p>
      <p data-fq="fq-p" style="${pStyle}">Not for you? <a href="${params.unsubscribeUrl}">Stop these follow-ups</a>.</p>
    `),
    text: `${subject}

${lead}
${params.note ? `\n${params.note}\n` : ''}
Book again: ${params.bookAgainUrl}

${ask}
Leave a review: ${params.reviewUrl}

Stop these follow-ups: ${params.unsubscribeUrl}
`,
  }
}

// ── Housing match alert (DEF-HOUS, ADR-1278) ──────────────────────────────────
// Built, not sent: the notification router (lib/notifications/router.ts) transports it on the
// `matches` category once the member's own switch and the suppression list have been read, and
// lib/listings/housing-match-alerts.ts is the one caller. Same one-click unsubscribe shape as
// every category email. Voice: plain, one concrete fact (who, where), no feelings narrated.

interface HousingMatchEmailParams {
  to: string
  recipientName: string
  recipientProfileId: string
  /** The member who lined up with the recipient, by display name. */
  counterpartName: string
  /** `seeker`: they are looking too. `listing`: they line up with the recipient's room. `room`: they posted a room. */
  kind: 'seeker' | 'listing' | 'room'
  city: string | null
  /** Site-relative path the button opens (made absolute here). */
  matchPath: string
}

export function buildHousingMatchEmail(params: HousingMatchEmailParams): EmailPayload {
  const { to, recipientName, recipientProfileId, counterpartName, kind, city, matchPath } = params
  const unsubscribeUrl = buildUnsubscribeUrl({ baseUrl: BASE_URL, profileId: recipientProfileId, category: 'matches' })
  const matchUrl = `${BASE_URL}${matchPath}`
  const where = city ? ` in ${city}` : ''
  const subject = kind === 'seeker'
    ? `New roommate match: ${counterpartName}`
    : kind === 'room'
      ? 'A new room lines up with your search'
      : `${counterpartName} lines up with your room`
  const lead = kind === 'seeker'
    ? `${counterpartName} is looking for a place${where} too, and their search lines up with yours on Roommate matches.`
    : kind === 'room'
      ? `${counterpartName} listed a room${where} that fits what you are looking for.`
      : `${counterpartName} is looking for a room${where}, and their search lines up with your listing.`
  const cta = kind === 'seeker' ? 'See the match' : kind === 'room' ? 'See the room' : 'See their profile'
  const name = escapeHtml(recipientName)
  return {
    to,
    subject,
    headers: listUnsubscribeHeaders(unsubscribeUrl),
    html: emailShell(`
      ${emailKicker(`Roommate matches`)}
      <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(subject)}</h1>
      <p data-fq="fq-p" style="${pStyle}">Hi ${name}, ${escapeHtml(lead)}</p>
      <p data-fq="fq-p" style="${pStyle}">You hear about each person once. Matching stays opt-in on both sides, and you can switch these notes off any time.</p>
      ${emailButton(`${cta}`, `${matchUrl}`)}
    `),
    text: `${subject}

Hi ${recipientName}, ${lead}

You hear about each person once. Matching stays opt-in on both sides, and you can switch these notes off any time.

${cta}: ${matchUrl}

Unsubscribe from match emails: ${unsubscribeUrl}
`,
  }
}

// ── A direct message waiting (EMAIL-055) ───────────────────────────────────────────────────────
// Built, not sent: the notification router transports it on the `mentions` category once the
// recipient's own email switch and the suppression list have been read. lib/messages/dm-notify.ts is
// the one caller, and it only asks for the FIRST message of a burst, so a back-and-forth is one
// email, not one per line. Voice: who wrote, a short preview, one button.

interface DirectMessageEmailParams {
  to: string
  recipientName: string
  recipientProfileId: string
  senderName: string
  /** The message, already trimmed to a preview by the caller. */
  preview: string
  /** Site-relative path the button opens (made absolute here). */
  threadPath: string
}

export function buildDirectMessageEmail(params: DirectMessageEmailParams): EmailPayload {
  const { to, recipientName, recipientProfileId, senderName, preview, threadPath } = params
  const unsubscribeUrl = buildUnsubscribeUrl({ baseUrl: BASE_URL, profileId: recipientProfileId, category: 'mentions' })
  const threadUrl = `${BASE_URL}${threadPath}`
  const subject = `${senderName} sent you a message`
  return {
    to,
    subject,
    headers: listUnsubscribeHeaders(unsubscribeUrl),
    html: emailShell(`
      ${emailKicker('Messages')}
      <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(subject)}</h1>
      <p data-fq="fq-p" style="${pStyle}">Hi ${escapeHtml(recipientName)}, here is what they said:</p>
      <p data-fq="fq-p" style="${pStyle}">&ldquo;${escapeHtml(preview)}&rdquo;</p>
      ${emailButton('Reply', threadUrl)}
    `),
    text: `${subject}

Hi ${recipientName}, here is what they said:

"${preview}"

Reply: ${threadUrl}

Unsubscribe from message emails: ${unsubscribeUrl}
`,
  }
}

// ── A tag left unread (EMAIL-091) ──────────────────────────────────────────────
// The third rung of the notice ladder: someone tagged you on a Plan, an item thread or a room and
// the bell has sat unread for twenty minutes. One email per thread per half hour, sent on the
// `mentions` category so the member's own Mentions email switch and unsubscribe decide.

interface HubTagEmailParams {
  to: string
  recipientName: string
  recipientProfileId: string
  /** The notice's own title, e.g. "Sam mentioned you on Spring Market". */
  title: string
  preview: string
  /** In-app path of the thread. */
  path: string
  /** A signed reply address, when the thread takes replies by email (EMAIL-090). */
  replyTo?: string
}

export function buildHubTagEmail(params: HubTagEmailParams): EmailPayload {
  const { to, recipientName, recipientProfileId, title, preview, path, replyTo } = params
  const unsubscribeUrl = buildUnsubscribeUrl({ baseUrl: BASE_URL, profileId: recipientProfileId, category: 'mentions' })
  const threadUrl = `${BASE_URL}${path.startsWith('/') ? path : `/${path}`}`
  const replyLine = replyTo ? 'Reply to this email and your words land in the thread.' : ''
  return {
    to,
    subject: title,
    headers: listUnsubscribeHeaders(unsubscribeUrl),
    ...(replyTo ? { replyTo } : {}),
    html: emailShell(`
      ${emailKicker('Mentions')}
      <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(title)}</h1>
      <p data-fq="fq-p" style="${pStyle}">Hi ${escapeHtml(recipientName)}, here is what they said:</p>
      <p data-fq="fq-p" style="${pStyle}">&ldquo;${escapeHtml(preview)}&rdquo;</p>
      ${replyLine ? `<p data-fq="fq-p" style="${pStyle}">${escapeHtml(replyLine)}</p>` : ''}
      ${emailButton('Open the thread', threadUrl)}
    `),
    text: `${title}

Hi ${recipientName}, here is what they said:

"${preview}"
${replyLine ? `\n${replyLine}\n` : ''}
Open the thread: ${threadUrl}

Unsubscribe from mention emails: ${unsubscribeUrl}
`,
  }
}

// ── A reply in a thread you follow (EMAIL-191) ──────────────────────────────────
// The email rung for item.comment, the twin of buildHubTagEmail: one email per thread per half hour,
// only while the reply is still unread after twenty minutes, on the Comments category so the member's
// own Comments email switch and its unsubscribe link govern it. Built by runHubLadder, never stored.

export function buildThreadReplyEmail(params: HubTagEmailParams): EmailPayload {
  const { to, recipientName, recipientProfileId, title, preview, path, replyTo } = params
  const unsubscribeUrl = buildUnsubscribeUrl({ baseUrl: BASE_URL, profileId: recipientProfileId, category: 'comments' })
  const threadUrl = `${BASE_URL}${path.startsWith('/') ? path : `/${path}`}`
  const replyLine = replyTo ? 'Reply to this email and your words land in the thread.' : ''
  return {
    to,
    subject: title,
    headers: listUnsubscribeHeaders(unsubscribeUrl),
    ...(replyTo ? { replyTo } : {}),
    html: emailShell(`
      ${emailKicker('Replies')}
      <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(title)}</h1>
      <p data-fq="fq-p" style="${pStyle}">Hi ${escapeHtml(recipientName)}, here is the new reply:</p>
      <p data-fq="fq-p" style="${pStyle}">&ldquo;${escapeHtml(preview)}&rdquo;</p>
      ${replyLine ? `<p data-fq="fq-p" style="${pStyle}">${escapeHtml(replyLine)}</p>` : ''}
      ${emailButton('Open the thread', threadUrl)}
    `),
    text: `${title}

Hi ${recipientName}, here is the new reply:

"${preview}"
${replyLine ? `\n${replyLine}\n` : ''}
Open the thread: ${threadUrl}

Unsubscribe from reply emails: ${unsubscribeUrl}
`,
  }
}

// ── A Hunt finish (FH-031V) ────────────────────────────────────────────────────
// Owner ruling 2026-11-30: finishers are told once, in app and by email. Words approved by the owner
// on the same day (decision card "Approve as written"). Built, not sent: the Hunt outbox worker hands
// it to the notification router on the `lifecycle` category, so the member's own switch decides.

interface HuntFinishedEmailParams {
  to: string
  recipientProfileId: string
  trailTitle: string
  eventTitle: string
}

export function huntFinishedSubject(trailTitle: string): string {
  return `You finished ${trailTitle}`
}

export function buildHuntFinishedEmail(params: HuntFinishedEmailParams): EmailPayload {
  const { to, recipientProfileId, trailTitle, eventTitle } = params
  const unsubscribeUrl = buildUnsubscribeUrl({ baseUrl: BASE_URL, profileId: recipientProfileId, category: 'lifecycle' })
  const profileUrl = `${BASE_URL}/profile`
  const subject = huntFinishedSubject(trailTitle)
  const body = `You made it. Every stop on ${trailTitle} is yours, and you closed it out at ${eventTitle}. Your badge is waiting on your profile. Thanks for walking it with us.`
  return {
    to,
    subject,
    headers: listUnsubscribeHeaders(unsubscribeUrl),
    html: emailShell(`
      ${emailKicker('Hunts')}
      <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(subject)}</h1>
      <p data-fq="fq-p" style="${pStyle}">${escapeHtml(body)}</p>
      ${emailButton('See my profile', profileUrl)}
    `),
    text: `${subject}

${body}

See my profile: ${profileUrl}

Unsubscribe from these emails: ${unsubscribeUrl}
`,
  }
}

// ── A Plan share, offered or answered (PROG-CAL7 Together, LIVE-545) ──────────
// Built, not sent: the notification router transports it on the `lifecycle` category once the
// approver's own switch and the suppression list have been read; lib/calendar/plan-notify.ts is
// the one caller. Voice: plain, who and what, and where to answer or look. `requested` IS the
// co-host invite (calendar suite pass 8, LIVE-1709): pain point first, the handoff's own promise
// ("it lands on your calendar, and both teams can edit it"), and an honest way out.

interface PlanShareEmailParams {
  to: string
  recipientName: string
  recipientProfileId: string
  /** `requested`: the other Space offered a Plan. `accepted` / `declined`: they answered ours. */
  moment: 'requested' | 'accepted' | 'declined'
  /** The Space on the other side, by name. */
  otherSpaceName: string
  planTitle: string
  /** Site-relative path of the recipient's own calendar settings (made absolute here). */
  calendarPath: string
}

export function buildPlanShareEmail(params: PlanShareEmailParams): EmailPayload {
  const { to, recipientName, recipientProfileId, moment, otherSpaceName, planTitle, calendarPath } = params
  const unsubscribeUrl = buildUnsubscribeUrl({ baseUrl: BASE_URL, profileId: recipientProfileId, category: 'lifecycle' })
  const url = `${BASE_URL}${calendarPath}`
  const subject =
    moment === 'requested'
      ? `${otherSpaceName} wants you to co-host "${planTitle}"`
      : moment === 'accepted'
        ? `${otherSpaceName} said yes to "${planTitle}"`
        : `${otherSpaceName} passed on "${planTitle}"`
  const lead =
    moment === 'requested'
      ? `Putting on something alone is a lot, so ${otherSpaceName} asked you to co-host "${planTitle}" with them. Say yes and it lands on your calendar, and both teams can edit it. Say no and nothing changes on your side.`
      : moment === 'accepted'
        ? `${otherSpaceName} is working "${planTitle}" with you now. Both teams see the Plan, its to-dos and the thread under it.`
        : `${otherSpaceName} passed on "${planTitle}" this time. You can offer it again later.`
  const cta = moment === 'requested' ? 'Answer the invite' : 'Open the calendar'
  const name = escapeHtml(recipientName)
  return {
    to,
    subject,
    headers: listUnsubscribeHeaders(unsubscribeUrl),
    html: emailShell(`
      ${emailKicker(`Working together`)}
      <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(subject)}</h1>
      <p data-fq="fq-p" style="${pStyle}">Hi ${name}, ${escapeHtml(lead)}</p>
      ${emailButton(`${cta}`, `${url}`)}
    `),
    text: `${subject}

Hi ${recipientName}, ${lead}

${cta}: ${url}

Unsubscribe from these emails: ${unsubscribeUrl}
`,
  }
}

// FIND A TIME BY EMAIL (EMAIL-092). An outside collaborator (a venue, a guest teacher) gets one link
// that opens the Plan's candidate dates with no account; the link itself is the authorisation
// (lib/calendar/time-vote-token.ts). Transactional and one to one, asked for by the Space's team, so
// it carries no unsubscribe: there is no list to leave. The sender is the platform; the Space is named.
interface TimeVoteInviteEmailParams {
  to: string
  recipientName: string | null
  spaceName: string
  planTitle: string
  /** The dates on offer, already formatted ("Sat, Dec 6, 7:00 PM"). */
  whenLabels: string[]
  /** The signed link's path (timeVotePath). */
  votePath: string
  /** The member who asked, by name. */
  askedBy: string | null
}

export function buildTimeVoteInviteEmail(params: TimeVoteInviteEmailParams): EmailPayload {
  const { to, recipientName, spaceName, planTitle, whenLabels, votePath, askedBy } = params
  const url = `${BASE_URL}${votePath}`
  const subject = `Which date works for ${planTitle}?`
  const who = askedBy ? `${askedBy} at ${spaceName}` : spaceName
  const lead = `${who} is picking a date for ${planTitle} and wants to know what works for you. Mark each date yes, if need be or no. No account needed, and it takes a minute.`
  const hi = recipientName ? `Hi ${recipientName}, ` : 'Hi, '
  const list = whenLabels.map((w) => `<li style="margin:0 0 6px;">${escapeHtml(w)}</li>`).join('')
  return {
    to,
    subject,
    html: emailShell(`
      ${emailKicker('Find a time')}
      <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(subject)}</h1>
      <p data-fq="fq-p" style="${pStyle}">${escapeHtml(hi + lead)}</p>
      <ul style="${pStyle}padding-left:20px;">${list}</ul>
      ${emailButton('Pick your dates', url)}
      <p data-fq="fq-p" style="${pStyle}">The link is yours alone and works for three weeks.</p>
    `),
    text: `${subject}

${hi}${lead}

${whenLabels.map((w) => `- ${w}`).join('\n')}

Pick your dates: ${url}

The link is yours alone and works for three weeks.
`,
  }
}

// THE DATE IS SET (EMAIL-093). Once the team confirms a Find a time date, everyone who answered gets
// the date and an .ics to drop into their own calendar, members and outside collaborators alike, as
// booking confirmations already do. Transactional and one to one: no list, so no unsubscribe.
interface TimeConfirmedEmailParams {
  to: string
  recipientName: string | null
  spaceName: string
  planTitle: string
  whenLabel: string
  /** The calendar invite: an .ics file, base64. */
  invite: { filename: string; content: string }
  /** A member's way back to the Space's calendar; null for someone outside the team. */
  calendarPath: string | null
}

export function buildTimeConfirmedEmail(params: TimeConfirmedEmailParams): EmailPayload {
  const { to, recipientName, spaceName, planTitle, whenLabel, invite, calendarPath } = params
  const subject = `${planTitle} is set for ${whenLabel}`
  const hi = recipientName ? `Hi ${recipientName}, ` : 'Hi, '
  const lead = `${spaceName} picked the date for ${planTitle}: ${whenLabel}. Thanks for saying what works. The invite is attached, so it can go straight into your calendar.`
  const url = calendarPath ? `${BASE_URL}${calendarPath}` : null
  return {
    to,
    subject,
    html: emailShell(`
      ${emailKicker('Find a time')}
      <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(subject)}</h1>
      <p data-fq="fq-p" style="${pStyle}">${escapeHtml(hi + lead)}</p>
      ${url ? emailButton('Open the calendar', url) : ''}
    `),
    text: `${subject}

${hi}${lead}
${url ? `\nOpen the calendar: ${url}\n` : ''}`,
    attachments: [invite],
  }
}

export async function sendBookingCancelledEmail(params: {
  to: string
  recipientName: string
  audience: 'member' | 'owner'
  recipientIsGuest?: boolean
  spaceName: string
  serviceName: string | null
  whenAbsolute: string
  reason: string | null
  bookUrl: string
  /** BOOK-008: a METHOD:CANCEL calendar file that removes the event from the recipient's calendar. */
  icsBase64?: string | null
}) {
  const reasonLine = params.reason
    ? `<p data-fq="fq-p" style="${pStyle}">Reason given: ${escapeHtml(params.reason)}</p>`
    : ''
  await enqueueEmail({
    to: params.to,
    subject: `Cancelled: ${params.serviceName ?? params.spaceName}`,
    html: emailShell(`
      ${emailKicker(`Booking cancelled`)}
      <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(params.serviceName ?? params.spaceName)}</h1>
      <p data-fq="fq-p" style="${pStyle}">Hi ${escapeHtml(params.recipientName)}, this booking has been cancelled.</p>
      <p data-fq="fq-p" style="${pStyle}"><strong>${escapeHtml(params.whenAbsolute)}</strong></p>
      ${reasonLine}
      ${emailButton(`Book another time`, `${params.bookUrl}`)}
    `, params.recipientIsGuest ? { text: `This email is about your booking with ${escapeHtml(params.spaceName)}.`, unsubscribe: false } : undefined),
    text: `Booking cancelled: ${params.serviceName ?? params.spaceName}

Hi ${params.recipientName}, this booking has been cancelled.

When: ${params.whenAbsolute}
${params.reason ? `Reason given: ${params.reason}\n` : ''}
Book another time: ${params.bookUrl}
`,
    ...(params.icsBase64 ? { attachments: [{ filename: 'booking.ics', content: params.icsBase64 }] } : {}),
  })
}

// ── Dispatch notification email ────────────────────────────────────────────────

export async function sendDispatchNotificationEmail(params: {
  to:                 string
  recipientName:      string
  recipientProfileId: string
  authorName:         string
  dispatchTitle:      string
  excerpt:            string
  dispatchUrl:        string
}) {
  const { to, recipientName, recipientProfileId, authorName, dispatchTitle, excerpt, dispatchUrl } = params

  const unsubscribeUrl = buildUnsubscribeUrl({
    baseUrl:   BASE_URL,
    profileId: recipientProfileId,
    category:  'dispatches',
  })

  await enqueueEmail({
    to,
    subject: `New dispatch: ${dispatchTitle}`,
    headers: listUnsubscribeHeaders(unsubscribeUrl),
    html:    dispatchHtml({ recipientName, authorName, dispatchTitle, excerpt, dispatchUrl, unsubscribeUrl }),
    text:    dispatchText({ authorName, dispatchTitle, excerpt, dispatchUrl, unsubscribeUrl }),
  })
}

// ── Outreach note (a steward's direct note to the members they lead) ──────────
// NOT a dispatch (SCAN-730). Outreach writes no post, so the dispatch template's "New dispatch"
// subject, "Read dispatch" button and "posted to your community" footer all pointed at a feed where
// the note does not exist. This carries the whole note, no CTA, and says why it arrived. It still
// gates and unsubscribes under 'dispatches', the category Outreach has always sent in.

export async function sendOutreachNoteEmail(params: {
  to:                 string
  recipientName:      string
  recipientProfileId: string
  authorName:         string
  body:               string
  /** Outbox idempotency key (one per recipient per note), so a retried send is a no-op. */
  dedupeKey?:         string
}) {
  const { to, recipientName, recipientProfileId, authorName, body, dedupeKey } = params
  const unsubscribeUrl = buildUnsubscribeUrl({ baseUrl: BASE_URL, profileId: recipientProfileId, category: 'dispatches' })
  await enqueueEmail(
    {
      to,
      subject: `A note from ${authorName}`,
      headers: listUnsubscribeHeaders(unsubscribeUrl),
      html:    outreachNoteHtml({ recipientName, authorName, body, unsubscribeUrl }),
      text:    outreachNoteText({ authorName, body, unsubscribeUrl }),
    },
    { lane: 'bulk', dedupeKey },
  )
}

function outreachNoteHtml({ recipientName, authorName, body, unsubscribeUrl }: {
  recipientName: string; authorName: string; body: string; unsubscribeUrl: string
}): string {
  const paragraphs = body
    .split(/\n{2,}/)
    .map((para) => `<p data-fq="fq-p" style="${pStyle}">${escapeHtml(para).replace(/\n/g, '<br>')}</p>`)
    .join('')
  return emailShell(`
    ${emailKicker(`A note from ${escapeHtml(authorName)}`)}
    ${paragraphs}
    <hr data-fq="fq-rule" style="${dividerStyle}">
    <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">
      Hi ${escapeHtml(recipientName)}, you are getting this because ${escapeHtml(authorName)} leads your Circle on Frequency.
      <a href="${BASE_URL}/notifications" style="color:${palette.textMuted};">See it in your notifications</a>
      · <a href="${BASE_URL}/settings/notifications" style="color:${palette.textMuted};">Manage preferences</a>
      · <a href="${unsubscribeUrl}" style="color:${palette.textMuted};">Unsubscribe from notes like this</a>.
    </p>
  `)
}

function outreachNoteText({ authorName, body, unsubscribeUrl }: { authorName: string; body: string; unsubscribeUrl: string }): string {
  return `A note from ${authorName}

${body}

You are getting this because ${authorName} leads your Circle on Frequency.
See it in your notifications: ${BASE_URL}/notifications
Manage preferences: ${BASE_URL}/settings/notifications
Unsubscribe from notes like this: ${unsubscribeUrl}
`
}

// The beta waitlist's two emails lived here: a double-opt-in "confirm your spot" and an
// "a spot just opened, you're in" invite. Both went away with the waitlist. The subscribe
// opt-in below is a DIFFERENT funnel (newsletter consent) and is still live.

// ── Subscribe opt-in (inbound double opt-in) ──────────────────────────────────
// ONE transactional confirm email: a permission request, not marketing, so it sends
// on the transactional carve-out (lib/comms/send-gate.ts). Copy is plain + honest per
// docs/CONTENT-VOICE (no em dashes, no narrated feelings, skeptic test).

export async function sendOptinConfirmEmail(params: { to: string; confirmUrl: string; firstName?: string | null }) {
  const { to, confirmUrl, firstName } = params
  await enqueueEmail({
    to,
    subject: 'Confirm your email to hear from Frequency',
    html: optinConfirmHtml({ confirmUrl, firstName: firstName ?? null }),
    text: optinConfirmText({ confirmUrl, firstName: firstName ?? null }),
  })
}

function optinConfirmHtml({ confirmUrl, firstName }: { confirmUrl: string; firstName: string | null }): string {
  const hi = firstName ? `${escapeHtml(firstName)}, one quick step.` : 'One quick step.'
  return emailShell(`
    <h1 data-fq="fq-h1" style="${h1Style}">${hi}</h1>
    <p data-fq="fq-p" style="${pStyle}">
      Someone entered this email to hear from Daniel Tyack, through Frequency. If that was
      you, confirm it below and you're on the list. Notes on Circles, practices, and events,
      a few times a month. You can unsubscribe from these notes anytime.
    </p>
    <p style="margin:0 0 28px;">
      ${emailButton(`Confirm my email`, `${confirmUrl}`)}
    </p>
    <p data-fq="fq-muted" style="${pStyle}font-size:13px;color:${palette.textMuted};">
      If the button doesn't work, paste this into your browser:<br>
      <a href="${confirmUrl}" style="color:${palette.textMuted};overflow-wrap:anywhere;word-break:break-all;">${confirmUrl}</a>
    </p>
    <hr data-fq="fq-rule" style="${dividerStyle}">
    <p data-fq="fq-muted" style="${pStyle}font-size:13px;color:${palette.textMuted};margin-bottom:0;">
      Did not request this? You can ignore this email. Confirmation is required to join this list.
    </p>
  `, { text: `You are receiving this because this address was used to request Frequency notes.`, unsubscribe: false })
}

function optinConfirmText({ confirmUrl, firstName }: { confirmUrl: string; firstName: string | null }): string {
  const hi = firstName ? `${firstName}, one quick step.` : 'One quick step.'
  return `${hi}

Someone entered this email to hear from Daniel Tyack, through Frequency. If that was you, confirm it here and you're on the list:

${confirmUrl}

Notes on Circles, practices, and events, a few times a month. You can unsubscribe from these notes anytime.

Did not request this? You can ignore this email. Confirmation is required to join this list.`
}

// ── Course credential (Attended / Certified, or a Community Book returned) ─────
// Transactional: the holder earned a credential (lib/courses/credentials.ts) or a reviewer sent their
// Community Book back with a note. `level` null with a note is the "returned" email.

export async function sendCredentialEmail(params: {
  to: string
  name: string | null
  courseTitle: string
  level: 'attended' | 'certified' | null
  credentialUrl: string | null
  note: string | null
  retryUrl: string
  courseUrl: string
  /** One send per credential (the cron re-reads a Run; the queue's dedupe keeps it to one). */
  dedupeKey?: string
}) {
  const { to, name, courseTitle, level, credentialUrl, note, retryUrl, courseUrl } = params
  const label = level === 'certified' ? 'Certified' : level === 'attended' ? 'Attended' : null
  // The lead line, written once for plain text and escaped for HTML (never stripped from HTML: CodeQL).
  const leadFor = (who: string, course: string) =>
    label
      ? level === 'certified'
        ? `${who}a reviewer read your Community Book and signed off. You’re Certified in ${course}.`
        : `${who}you came to every live session. You’ve Attended ${course}.`
      : `${who}a reviewer read your Community Book for ${course} and sent it back with a note.`
  const subject = level === 'certified' ? `You’re certified: ${courseTitle}` : level === 'attended' ? `You attended ${courseTitle}` : `Your Community Book for ${courseTitle}`
  const lead = leadFor(name ? `${escapeHtml(name)}, ` : '', escapeHtml(courseTitle))
  const leadText = leadFor(name ? `${name}, ` : '', courseTitle)
  const html = emailShell(
    `
    <h1 data-fq="fq-h1" style="${h1Style}">${level === 'certified' ? 'You’re certified.' : level === 'attended' ? 'You attended every session.' : 'One more pass.'}</h1>
    <p data-fq="fq-p" style="${pStyle}">${lead}</p>
    ${note ? `<p data-fq="fq-p" style="${pStyle}"><strong>The note:</strong> ${escapeHtml(note)}</p>` : ''}
    ${
      credentialUrl
        ? `<p data-fq="fq-p" style="${pStyle}">Your credential has its own page anyone can check, and a badge you can add to your Space or your site.</p>
    <p style="margin:0 0 28px;">${emailButton('See your credential', credentialUrl)}</p>`
        : `<p style="margin:0 0 28px;">${emailButton(label ? 'See the course' : 'Send it again', label ? courseUrl : retryUrl)}</p>`
    }
    ${level === 'attended' ? `<p data-fq="fq-p" style="${pStyle}">Want Certified too? Send in your Community Book: <a href="${retryUrl}">${retryUrl}</a></p>` : ''}
  `,
    { text: `You are receiving this because of your work in ${escapeHtml(courseTitle)} on Frequency.`, unsubscribe: false },
  )
  const text = [
    level === 'certified' ? 'You’re certified.' : level === 'attended' ? 'You attended every session.' : 'One more pass.',
    '',
    leadText,
    ...(note ? ['', `The note: ${note}`] : []),
    '',
    credentialUrl ? `See your credential: ${credentialUrl}` : label ? `See the course: ${courseUrl}` : `Send it again: ${retryUrl}`,
    ...(level === 'attended' ? ['', `Want Certified too? Send in your Community Book: ${retryUrl}`] : []),
  ].join('\n')
  await enqueueEmail({ to, subject, html, text }, params.dedupeKey ? { dedupeKey: params.dedupeKey } : undefined)
}

// ── Event replay ("Here's the replay") ────────────────────────────────────────
// Sent once per address per event by the follow-up cron's replay pass (app/api/cron/event-followups),
// to everyone who saved a seat, whether or not they came. Members pass the events-category send gate and
// carry its one-click unsubscribe; guests get the transactional footer of the seat they took.

export async function sendEventReplayEmail(params: {
  to: string
  eventTitle: string
  eventUrl: string
  replayUrl: string
  next: { title: string; whenAbsolute: string; url: string } | null
  unsubscribeUrl?: string | null
  dedupeKey: string
}) {
  const { to, eventTitle, eventUrl, replayUrl, next, dedupeKey } = params
  const unsubscribeUrl = params.unsubscribeUrl ?? null
  const footer = `You are getting this because you saved a seat for ${eventTitle}.`
  await enqueueEmail(
    {
      to,
      subject: `The replay: ${eventTitle}`,
      ...(unsubscribeUrl ? { headers: listUnsubscribeHeaders(unsubscribeUrl) } : {}),
      html: emailShell(
        `
      <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(eventTitle)}</h1>
      <p data-fq="fq-p" style="${pStyle}">The replay is up. Watch it whenever suits you, whether you came or not.</p>
      ${emailButton('Watch the replay', replayUrl)}
      <p data-fq="fq-p" style="${pStyle}margin-top:16px;"><a href="${eventUrl}" style="color:${palette.emailPrimaryStrong};">The session page</a></p>${
        next
          ? `
      <hr data-fq="fq-rule" style="${dividerStyle}">
      <p data-fq="fq-p" style="${pStyle}">Next up: ${escapeHtml(next.title)}, ${escapeHtml(next.whenAbsolute)}. Your seat is saved.</p>
      <p data-fq="fq-p" style="${pStyle}"><a href="${next.url}" style="color:${palette.emailPrimaryStrong};font-weight:700;">See the next session</a></p>`
          : ''
      }
      <hr data-fq="fq-rule" style="${dividerStyle}">
      <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">${escapeHtml(footer)}${unsubscribeUrl ? ` <a href="${unsubscribeUrl}" style="color:${palette.textMuted};">Unsubscribe from event emails</a>` : ''}</p>
    `,
        { text: escapeHtml(footer), unsubscribe: Boolean(unsubscribeUrl) },
      ),
      text: `${eventTitle}

The replay is up. Watch it whenever suits you, whether you came or not.

Watch the replay: ${replayUrl}
The session page: ${eventUrl}
${next ? `\nNext up: ${next.title}, ${next.whenAbsolute}. Your seat is saved.\nSee the next session: ${next.url}\n` : ''}
${footer}${unsubscribeUrl ? `\nUnsubscribe from event emails: ${unsubscribeUrl}` : ''}
`,
    },
    { dedupeKey },
  )
}

// ── Course preview ("Email me Week 1") ────────────────────────────────────────
// Transactional: the person asked for this one email from a course page (app/(marketing)/courses/actions.ts).
// It carries the Week 1 link and, when the course has a Run on the calendar, the dates and the seat link.
// Joining the notes list is a SEPARATE yes: the confirm link appears only for an address that is not on the
// list yet, and nothing changes until it is clicked.

export async function sendCoursePreviewEmail(params: {
  to: string
  courseTitle: string
  week1Url: string
  courseUrl: string
  run: { label: string; time: string; seatUrl: string } | null
  /** A paid course sold by call: the price line and the booking link replace the free seat. */
  offer?: { priceLine: string; callUrl: string } | null
  confirmUrl: string | null
}) {
  const { to, courseTitle, week1Url, courseUrl, run, offer, confirmUrl } = params
  const t = escapeHtml(courseTitle)
  const html = emailShell(
    `
    <h1 data-fq="fq-h1" style="${h1Style}">Here’s Week 1 of ${t}.</h1>
    <p data-fq="fq-p" style="${pStyle}">
      You asked for it on the course page. Read it now, no account needed. It takes about fifteen minutes.
    </p>
    <p style="margin:0 0 28px;">${emailButton('Read Week 1', week1Url)}</p>
    ${
      offer
        ? `<p data-fq="fq-p" style="${pStyle}">
      ${run ? `<strong>The next Run:</strong> ${escapeHtml(run.label)}, ${escapeHtml(run.time)}, on Zoom. ` : ''}${escapeHtml(offer.priceLine)}
      Book a 15-minute call and we will get you in.
    </p>
    <p style="margin:0 0 28px;">${emailButton('Book a call to join', offer.callUrl)}</p>`
        : run
        ? `<p data-fq="fq-p" style="${pStyle}">
      <strong>The next Run:</strong> ${escapeHtml(run.label)}, ${escapeHtml(run.time)}, on Zoom. Free.
      Save your seat once and you’re in for every session, with reminders and the replay.
    </p>
    <p style="margin:0 0 28px;">${emailButton('Save your seat', run.seatUrl)}</p>`
        : `<p data-fq="fq-p" style="${pStyle}">When you’re ready, the whole course is free on Frequency: <a href="${courseUrl}">${t}</a>.</p>`
    }
    ${
      confirmUrl
        ? `<hr data-fq="fq-rule" style="${dividerStyle}">
    <p data-fq="fq-p" style="${pStyle}">
      Want notes from Frequency when a new course or Run opens? It’s a separate yes. Nothing else comes from us
      unless you confirm.
    </p>
    <p style="margin:0 0 12px;">${emailButton('Yes, send me notes', confirmUrl)}</p>`
        : ''
    }
  `,
    { text: 'You are receiving this one email because this address asked for it on a Frequency course page.', unsubscribe: false },
  )
  const text = [
    `Here’s Week 1 of ${courseTitle}.`,
    '',
    `Read it now, no account needed: ${week1Url}`,
    '',
    offer
      ? `${run ? `The next Run: ${run.label}, ${run.time}, on Zoom. ` : ''}${offer.priceLine} Book a 15-minute call and we will get you in: ${offer.callUrl}`
      : run
      ? `The next Run: ${run.label}, ${run.time}, on Zoom. Free. Save your seat: ${run.seatUrl}`
      : `The whole course is free on Frequency: ${courseUrl}`,
    ...(confirmUrl ? ['', `Want notes from Frequency when a new course or Run opens? Confirm here: ${confirmUrl}`] : []),
    '',
    'You are receiving this one email because this address asked for it on a Frequency course page.',
  ].join('\n')
  await enqueueEmail({ to, subject: `Week 1 of ${courseTitle}`, html, text })
}

// ── Subscribe welcome ("you're in") ───────────────────────────────────────────
// The FIRST marketing email, sent once consent is confirmed. Carries a working
// List-Unsubscribe (the caller passes a per-contact unsubscribe URL) for CAN-SPAM.

export async function sendOptinWelcomeEmail(params: { to: string; firstName?: string | null; unsubscribeUrl: string }) {
  const { to, firstName, unsubscribeUrl } = params
  await enqueueEmail({
    to,
    subject: "You're on the list",
    headers: listUnsubscribeHeaders(unsubscribeUrl),
    html: optinWelcomeHtml({ firstName: firstName ?? null, unsubscribeUrl }),
    text: optinWelcomeText({ firstName: firstName ?? null, unsubscribeUrl }),
  })
}

function optinWelcomeHtml({ firstName, unsubscribeUrl }: { firstName: string | null; unsubscribeUrl: string }): string {
  const hi = firstName ? `You're in, ${escapeHtml(firstName)}.` : "You're in."
  const footer = `You're getting this because you confirmed your email at Frequency. <a href="${unsubscribeUrl}" style="color:${palette.textMuted};">Unsubscribe</a> any time.<br>${orgContactLine()}`
  return emailShell(`
    <h1 data-fq="fq-h1" style="${h1Style}">${hi}</h1>
    <p data-fq="fq-p" style="${pStyle}">
      Thanks for confirming. You'll get a note from Daniel a few times a month: what's happening
      in the Circles, a practice worth trying, and the odd invite when something opens near you.
    </p>
    <p data-fq="fq-p" style="${pStyle}">
      That is it. Real notes from a real person. You can unsubscribe from these notes below.
    </p>
  `, { text: footer, unsubscribe: false })
}

function optinWelcomeText({ firstName, unsubscribeUrl }: { firstName: string | null; unsubscribeUrl: string }): string {
  const hi = firstName ? `You're in, ${firstName}.` : "You're in."
  return `${hi}

Thanks for confirming. You'll get a note from Daniel a few times a month: what's happening in the Circles, a practice worth trying, and the odd invite when something opens near you.

Real notes from a real person. Unsubscribe any time:
${unsubscribeUrl}`
}

// ─────────────────────────────────────────────────────────────────────────────
// HTML templates
// Inline styles only — maximum email client compatibility.
// ─────────────────────────────────────────────────────────────────────────────

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'

// The email colours come from the design-keyed palette (lib/theme/palette.ts) as literal hex and the
// faces, gradients and shadows from lib/theme/email-type.ts, because email clients read no CSS
// variable. The layout is the MEMBER KIT's (design_handoff/frequency/templates/members): the linen
// page with the pastel wash, the wordmark, a raised white card at radius 24, Unbounded titles, Hanken
// body, the pastel --pa pill with ink text as the one action, ink links, a quiet footer. Standard:
// docs/EMAIL-LAYOUT.md (ADR-1800). The night room follows under prefers-color-scheme: dark.
const bodyBg         = `margin:0;padding:0;background:${palette.emailCanvas};`
const containerStyle = `width:100%;max-width:600px;border-collapse:collapse;`
const cardStyle      = `background:${palette.surface};border:1px solid ${palette.emailBorder};border-radius:24px;padding:0;overflow:hidden;font-family:${emailType.sans};${emailType.cardShadow ? `box-shadow:${emailType.cardShadow};` : ''}`
const cardBodyStyle  = `padding:40px 40px 36px;font-family:${emailType.sans};`
/** The stock hero crowning the card (emailType.hero): the photo, the wash and the wordmark in one image. */
const heroStyle      = `display:block;border:0;width:100%;max-width:600px;height:auto;border-radius:23px 23px 0 0;font-family:${emailType.display};font-size:16px;font-weight:600;color:${palette.emailHeading};`
const logoStyle      = `display:block;border:0;width:${emailType.wordmark.width}px;height:auto;font-family:${emailType.display};font-size:16px;font-weight:600;letter-spacing:0.02em;text-transform:uppercase;color:${palette.emailHeading};text-decoration:none;`
const taglineStyle   = `font-family:${emailType.display};font-size:11px;font-weight:500;color:${palette.textMuted};letter-spacing:0.14em;text-transform:uppercase;margin:0 0 12px;line-height:1;`
const h1Style        = `font-family:${emailType.display};font-size:38px;font-weight:${emailType.displayWeight};color:${palette.emailHeading};margin:0 0 18px;line-height:1.04;letter-spacing:${emailType.displayTracking};`
const pStyle         = `font-family:${emailType.sans};font-size:16px;color:${palette.emailBody};line-height:1.55;margin:0 0 20px;`
const leadStyle      = `font-family:${emailType.display};font-size:17px;font-weight:${emailType.displayWeight};color:${palette.emailHeading};margin:0 0 10px;line-height:1.2;letter-spacing:-0.025em;`
const btnStyle       = `display:inline-block;color:${palette.emailActionInk};font-family:${emailType.sans};font-size:15px;font-weight:600;line-height:1;text-decoration:none;padding:16px 24px;border-radius:999px;`
const footerStyle    = `font-family:${emailType.sans};font-size:13px;color:${palette.textMuted};padding:28px 20px 0;text-align:center;line-height:1.6;`
const unsubBtnStyle  = `color:${palette.textMuted};text-decoration:underline;`
const dividerStyle   = `border:none;border-top:1px solid ${palette.emailBorder};margin:28px 0;`

/** The label style (.k in the member kit): an eyebrow over a headline, a section kicker. */
const EMAIL_LABEL = taglineStyle
/** An inline link: ink, underlined (app.css a{color:var(--text-strong)}). */
const EMAIL_LINK = `color:${palette.emailPrimaryStrong};text-decoration:underline;text-underline-offset:3px;`
const EMAIL_SOFT_FILL = `background:${palette.emailAccentSoft};${emailType.softBackground ? `background-image:${emailType.softBackground};` : ''}`
/** The soft panel (.soft): a callout, an invite note, on the pastel wash. */
const EMAIL_SOFT = `background:${palette.emailAccentSoft};${emailType.softBackground ? `background-image:${emailType.softBackground};` : ''}border-radius:20px;padding:18px 20px;`
/** A chip (.chip): a quiet pill, for a secondary link such as a calendar add. */
const EMAIL_CHIP = `display:inline-block;background:${palette.emailSurfaceElevated};color:${palette.emailBody};font-family:${emailType.sans};font-size:14px;font-weight:500;line-height:1;text-decoration:none;padding:13px 16px;border-radius:999px;`

// The evolved layer (EMAIL-029): structure that makes mail scan at a glance without adding words. A kicker
// pill over the headline, a facts panel for the when and where, section titles in the display face, and
// list rows with a round pastel go. Every piece is one table or one block of inline styles, so it holds in
// Gmail, Apple Mail and Outlook, and each carries a data-fq hook for the night room.

/** The kicker (.k as a pill): a small pastel pill with the dot, over a headline. `text` is trusted HTML. */
export function emailKicker(text: string): string {
  const dot = `<span style="display:inline-block;width:6px;height:6px;border-radius:3px;background:${palette.emailAction};margin:0 8px 1px 0;vertical-align:middle;font-size:0;line-height:0;">&nbsp;</span>`
  return `<p style="margin:0 0 18px;line-height:1;"><span data-fq="fq-soft" style="display:inline-block;${EMAIL_SOFT_FILL}border-radius:999px;padding:8px 14px 8px 12px;font-family:${emailType.display};font-size:11px;font-weight:500;letter-spacing:0.14em;text-transform:uppercase;color:${palette.emailHeading};line-height:1;">${dot}${text}</span></p>`
}

/** A section title inside a card: display face, sentence case, no shouting. `text` is trusted HTML. */
export function emailSection(text: string, top = 36): string {
  return `<h2 data-fq="fq-strong" style="font-family:${emailType.display};font-size:18px;font-weight:${emailType.displayWeight};letter-spacing:-0.03em;line-height:1.2;color:${palette.emailHeading};margin:${top}px 0 14px;">${text}</h2>`
}

/** The facts panel: when, where, host as labelled rows on a soft rounded field. Values are trusted HTML. */
export function emailFacts(rows: { label: string; html: string }[]): string {
  const body = rows
    .filter((r) => r.html)
    .map(
      (r, i, all) => `<tr><td style="padding:${i === 0 ? 18 : 14}px 22px ${i === all.length - 1 ? 18 : 14}px;${i > 0 ? `border-top:1px solid ${palette.emailCanvas};` : ''}"><p data-fq="fq-muted" style="${EMAIL_LABEL}margin:0 0 6px;">${r.label}</p><p data-fq="fq-strong" style="margin:0;font-family:${emailType.sans};font-size:17px;font-weight:600;line-height:1.35;color:${palette.emailHeading};">${r.html}</p></td></tr>`,
    )
    .join('')
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" data-fq="fq-panel" style="width:100%;border-collapse:separate;${EMAIL_SOFT_FILL}border-radius:20px;margin:0 0 24px;">${body}</table>`
}

/** One list row: a title and a quiet line, with a round pastel go on the right. Values are trusted HTML. */
export function emailRow(title: string, meta: string, href: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" data-fq="fq-panel" style="width:100%;border-collapse:separate;background:${palette.emailSurfaceElevated};border:1px solid ${palette.emailBorder};border-radius:18px;margin:0 0 10px;"><tr><td style="padding:16px 8px 16px 20px;"><p data-fq="fq-strong" style="margin:0 0 3px;font-family:${emailType.sans};font-size:16px;font-weight:600;line-height:1.3;color:${palette.emailHeading};">${title}</p><p data-fq="fq-muted" style="margin:0;font-family:${emailType.sans};font-size:14px;line-height:1.4;color:${palette.textMuted};">${meta}</p></td><td width="64" align="center" style="padding:0 16px 0 8px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr><td data-fq="fq-btn" bgcolor="${palette.emailAction}" width="36" height="36" align="center" style="width:36px;height:36px;border-radius:18px;background:${palette.emailAction};${emailType.actionBackground ? `background-image:${emailType.actionBackground};` : ''}"><a href="${href}" style="display:block;width:36px;height:36px;line-height:36px;text-align:center;color:${palette.emailActionInk};font-family:${emailType.sans};font-size:16px;font-weight:600;text-decoration:none;">&rarr;</a></td></tr></table></td></tr></table>`
}

/** The head every shell shares: charset, viewport, both colour-scheme metas, the web fonts for the clients
 *  that honour them, and one style block for the phone gutter and the night room. Inline styles carry the
 *  light layout on their own, so a client that drops the block still renders the email as designed. */
export function emailHead(title = ''): string {
  const fonts = emailType.stylesheet
    ? `<!--[if !mso]><!--><link rel="stylesheet" href="${emailType.stylesheet}"><!--<![endif]-->`
    : ''
  return `<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">${title ? `<title>${escapeHtml(title)}</title>` : ''}${fonts}<style>
body{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
@media only screen and (max-width:620px){[data-fq=fq-wrap]{padding:0 0 24px!important}[data-fq=fq-head]{padding-top:20px!important}[data-fq=fq-card]{border-radius:0!important;border-left:0!important;border-right:0!important;box-shadow:none!important}[data-fq=fq-hero]{border-radius:0!important}[data-fq=fq-body]{padding:28px 22px 26px!important}[data-fq=fq-h1]{font-size:30px!important}}
@media (prefers-color-scheme:dark){
body,[data-fq=fq-bg]{background:${palette.emailNightCanvas}!important}
[data-fq=fq-card],[data-fq=fq-panel]{background:${palette.emailNightSurface}!important;border-color:${palette.emailNightBorder}!important}
[data-fq=fq-h1],[data-fq=fq-strong],[data-fq=fq-logo]{color:${palette.emailNightStrong}!important}
img[data-fq=fq-logo][src="${BASE_URL}${emailType.wordmark.path}"]{filter:brightness(0) invert(1)!important}
[data-fq=fq-p],[data-fq=fq-body]{color:${palette.emailNightBody}!important}
[data-fq=fq-muted],[data-fq=fq-foot],[data-fq=fq-foot] a,[data-fq=fq-foot] p:not([data-fq]){color:${palette.emailNightMuted}!important}
[data-fq=fq-rule]{border-color:${palette.emailNightBorder}!important}
[data-fq=fq-btn]{background:${palette.emailNightAction}!important;background-image:none!important;box-shadow:none!important}
[data-fq=fq-link],[data-fq=fq-body] a{color:${palette.emailNightLink}!important}
[data-fq=fq-btn] a{color:${palette.emailNightOnAction}!important}
[data-fq=fq-soft]{background:${palette.emailNightBorder}!important;background-image:none!important;color:${palette.emailNightStrong}!important}
[data-fq=fq-outline]{border-color:${palette.emailNightMuted}!important}
[data-fq=fq-outline] a{color:${palette.emailNightStrong}!important}
[data-fq=fq-bg]{background-image:none!important}
}
</style></head>`
}

/** A hidden preheader: the inbox preview line, then filler so the client does not pull body copy in. */
function emailPreheader(text: string): string {
  if (!text) return ''
  return `<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${escapeHtml(text)}${'&nbsp;&zwnj;'.repeat(60)}</div>`
}

/** The primary action as a bulletproof pill: a table cell carries the fill and radius, the anchor the padding,
 *  so Outlook paints a tappable 48px target too. One per email (docs/EMAIL-LAYOUT.md). */
export function emailButton(label: string, href: string, align: 'left' | 'center' = 'left'): string {
  const fill = `background:${palette.emailAction};${emailType.actionBackground ? `background-image:${emailType.actionBackground};` : ''}border-radius:999px;${emailType.actionGlow ? `box-shadow:${emailType.actionGlow};` : ''}`
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;"><tr><td align="${align}" style="padding:4px 0 24px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr><td data-fq="fq-btn" bgcolor="${palette.emailAction}" style="${fill}"><a href="${href}" style="${btnStyle}">${label}</a></td></tr></table></td></tr></table>`
}

// The shell's parts, for the React Email base template (lib/email-react/shell.tsx, LIVE-695), so
// the React render and `emailShell` read one set of styles and cannot drift.
export const EMAIL_SHELL_STYLES = {
  body: bodyBg,
  container: containerStyle,
  card: cardStyle,
  cardBody: cardBodyStyle,
  hero: heroStyle,
  logo: logoStyle,
  tagline: taglineStyle,
  footer: footerStyle,
  unsub: unsubBtnStyle,
  /** The outer cell: the canvas gutter around the column. */
  wrap: `padding:36px 0 48px;`,
  /** The header cell above the card. */
  header: `padding:0 20px 22px;text-align:left;`,
} as const
export const EMAIL_BASE_URL = BASE_URL
/** The CAN-SPAM postal line, unescaped (React escapes it). */
export function emailPostalAddress(): string {
  return postalAddress()
}

// The same palette as named parts, for the modules that compose their OWN body and hand it to
// `emailShell` (the money receipts in lib/billing/*). They lived as three private copies in three
// files until 2026-09-16; one source is what keeps a receipt looking like every other Frequency
// email. Literal hex from lib/theme/palette.ts, not tokens: mail clients read no design tokens.
export const EMAIL_INK        = palette.emailBody
export const EMAIL_MUTED      = palette.textMuted
export const EMAIL_RULE       = palette.emailBorder
/** The headline style every email's h1 shares (the shells and the modules that compose their own body). */
export const EMAIL_H1         = h1Style
export const EMAIL_ACTION     = palette.emailAction
export const EMAIL_ACTION_INK = palette.emailActionInk
/** One body paragraph, minus its colour: callers append `color:${EMAIL_INK};` or the muted one. */
export const EMAIL_P = `font-family:${emailType.sans};font-size:16px;line-height:1.55;margin:0 0 20px;`

/** Escape member-written text (a name, an event title, a post) for an email's HTML body. */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/**
 * A footer that replaces the default member one, and says whether the unsubscribe control belongs
 * under it. A plain string keeps the control, which is what every marketing-adjacent override wants.
 */
export type EmailFooter = { text: string; unsubscribe: boolean }

/**
 * The footer every MONEY RECEIPT carries (LIVE-365).
 *
 * Two things are wrong with the member default on a receipt, and they are answered together here
 * because they have the same cause: a receipt does not follow from membership, it follows from a
 * payment.
 *
 *  1. "you joined Frequency" is a FACTUAL CLAIM, and it is false for the two loops that serve
 *     people who deliberately have no account: a signed-out donor (giving requires no account by
 *     design) and a guest payer through the guest door. A confused recipient acts on the only line
 *     telling them why they got the mail, and the action is "mark as spam" -- which costs
 *     deliverability on the receipts that ARE correct.
 *  2. The unsubscribe control does not belong on one. A receipt is transactional, so CAN-SPAM
 *     exempts it from the opt-out requirement (the sender's physical address, which the shell
 *     prints separately, is NOT exempt and stays). Offering the control anyway implies a buyer can
 *     opt out of proof of payment, and for a guest it points at a settings page they cannot reach.
 */
export const RECEIPT_FOOTER: EmailFooter = {
  text: 'This is a receipt for a payment you made through Frequency.',
  unsubscribe: false,
}

/** Options a caller may add to the shell beyond the footer: the inbox preview line and the document title. */
interface EmailShellOptions {
  preheader?: string
  title?: string
  /** Which stock hero to crown the card with; unset picks one at random per dispatch. */
  hero?: number
}

/** The hero row at the top of the card: the stock hero image linked to the site, or '' when the design
 *  has none (the wordmark header above the card shows instead). */
function emailHeroRow(pick?: number): string {
  const hero = pickStockHero(pick)
  if (!hero) return ''
  return `<tr><td style="padding:0;line-height:0;"><a href="${BASE_URL}" style="text-decoration:none;"><img src="${BASE_URL}${hero.path}" alt="Frequency, ${EMAIL_TAGLINE}" width="${hero.width}" height="${hero.height}" data-fq="fq-hero" style="${heroStyle}"></a></td></tr>`
}

/**
 * THE brand wrapper for every Frequency email: doctype, head, charset + viewport, the wordmark and
 * tagline, the card, and the footer with the unsubscribe control and the CAN-SPAM contact line.
 *
 * EXPORTED (2026-09-16) because it was not, and three money-email modules each hand-rolled a bare
 * `<div>` instead: no `<html>`, no charset, no logo, no footer. A receipt is the most consequential
 * mail we send and it looked the least like us. Compose your BODY, hand it here, and the wrapper is
 * the same one a ticket receipt gets.
 *
 * @param footer overrides the default member footer -- used by non-member transactional mail
 *   (e.g. the scan intro) that must NOT claim membership and needs its own unsubscribe line, and by
 *   the money receipts, which pass `RECEIPT_FOOTER` to drop the control as well as the claim.
 */
export function emailShell(content: string, footer?: string | EmailFooter, opts: EmailShellOptions = {}): string {
  const foot =
    (typeof footer === 'string' ? footer : footer?.text) ??
    `You're receiving this because you joined Frequency, the community collective.`
  const showUnsub = typeof footer === 'object' ? footer.unsubscribe : true
  return `<!DOCTYPE html>
<html lang="en">
${emailHead(opts.title)}
<body data-fq="fq-bg" style="${bodyBg}">
  ${emailPreheader(opts.preheader ?? '')}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" data-fq="fq-bg" style="width:100%;border-collapse:collapse;background:${palette.emailCanvas};${emailType.wash ? `background-image:${emailType.wash};` : ''}">
    <tr><td align="center" data-fq="fq-wrap" style="${EMAIL_SHELL_STYLES.wrap}">
      <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="${containerStyle}">
        ${emailType.hero ? '' : `<tr><td data-fq="fq-head" style="${EMAIL_SHELL_STYLES.header}">
          <a href="${BASE_URL}" style="text-decoration:none;"><img src="${BASE_URL}${emailType.wordmark.path}" alt="Frequency, ${EMAIL_TAGLINE}" width="${emailType.wordmark.width}" height="${emailType.wordmark.height}" data-fq="fq-logo" style="${logoStyle}"></a>
        </td></tr>`}
        <tr><td data-fq="fq-card" style="${cardStyle}">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
            ${emailHeroRow(opts.hero)}
            <tr><td data-fq="fq-body" style="${cardBodyStyle}">
          ${content}
            </td></tr>
          </table>
        </td></tr>
        <tr><td data-fq="fq-foot" style="${footerStyle}">
          <p style="margin:0 0 10px;">${foot}</p>
          ${showUnsub ? `<p style="margin:0 0 10px;"><a href="${BASE_URL}/settings/notifications" style="${unsubBtnStyle}">Unsubscribe or manage emails</a></p>` : ''}
          <p data-fq="fq-muted" style="margin:0;font-size:12px;color:${palette.textMuted};">${orgContactLine()}</p>
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`
}

// My Code (/codes) is a member page that the proxy does not send through sign-in, so a signed-out
// reader (a welcome email opened on another device) was bounced to the home page by the (main)
// layout. The sign-in door with `next` lands a signed-in reader straight on /codes and walks a
// signed-out one through sign-in first (app/sign-in/page.tsx, lib/auth/safe-next.ts).
const MY_CODE_URL = `${BASE_URL}/sign-in?next=/codes`

// Welcome ─────────────────────────────────────────────────────────────────────

function welcomeHtml({ displayName, inviterName }: { displayName: string; inviterName?: string | null }): string {
  const name = escapeHtml(displayName)
  const link = EMAIL_LINK
  const inviter = inviterName ? escapeHtml(inviterName) : null
  return emailShell(`
    ${emailKicker(`Welcome`)}
    <h1 data-fq="fq-h1" style="${h1Style}">You're in, <span style="font-family:${emailType.serif};font-style:italic;font-weight:400;letter-spacing:-0.02em;">${name}.</span></h1>
    ${inviter ? `<p data-fq="fq-soft" style="${EMAIL_SOFT}margin:0 0 20px;font-family:${emailType.sans};font-size:15px;line-height:1.5;color:${palette.emailHeading};">${inviter} invited you in. Find them in your people and say hi when you're settled.</p>` : ''}
    <p data-fq="fq-p" style="${pStyle}">
      It's hard to meet people as an adult. The easiest start is one thing near you this week.
    </p>
    ${emailButton(`Find something this week`, `${BASE_URL}/events`)}

    <hr data-fq="fq-rule" style="${dividerStyle}">

    <p data-fq="fq-strong" style="${leadStyle}">Find your people</p>
    <ul data-fq="fq-muted" style="font-size:15px;color:${palette.textMuted};line-height:1.75;padding-left:20px;margin:0 0 4px;">
      <li><a href="${BASE_URL}/circles" style="${link}">Circles</a>: find a group around something you want to do.</li>
      <li><a href="${BASE_URL}/events" style="${link}">Events</a>: choose a gathering and check the time and place.</li>
      <li><a href="${BASE_URL}/practices" style="${link}">Practices</a>: try a walk, a sit, or another small activity.</li>
      <li><a href="${BASE_URL}/crew" style="${link}">The Quest</a>: log practices and follow the season with your Circle.</li>
    </ul>

    <hr data-fq="fq-rule" style="${dividerStyle}">

    <p data-fq="fq-strong" style="${leadStyle}">Bring a friend along</p>
    <p data-fq="fq-p" style="${pStyle}">
      You've got a personal code. A friend who joins with it gets a few Zaps to start,
      and you earn Zaps once they join a Circle or pick up a Practice. Find yours under
      <a href="${MY_CODE_URL}" style="${link}">My Code</a>.
    </p>
    <p data-fq="fq-p" style="${pStyle}">See you out there.</p>
  `, undefined, { preheader: 'Groups and events near you, and one easy place to start.' })
}

function welcomeText({ displayName, inviterName }: { displayName: string; inviterName?: string | null }): string {
  return `Welcome to Frequency, ${displayName}.
${inviterName ? `\n${inviterName} invited you in. Find them in your people and say hi when you're settled.\n` : ''}
It's hard to meet people as an adult. The easiest start is one thing near you this week.

Find something this week: ${BASE_URL}/events

Find your people:
- Circles (find a group around something you want to do): ${BASE_URL}/circles
- Events (choose a gathering and check the time and place): ${BASE_URL}/events
- Practices (try a walk, a sit, or another small activity): ${BASE_URL}/practices
- The Quest (log practices and follow the season with your Circle): ${BASE_URL}/crew

Bring a friend along: a friend who joins with your personal code gets a few Zaps to start, and you earn Zaps once they join a Circle or pick up a Practice. Find yours under My Code: ${MY_CODE_URL}

See you out there.
The Frequency Team
`
}

// Invite ──────────────────────────────────────────────────────────────────────

/** The one descriptor line, tuned per context. Circle: get-together framing. Space: joining
 *  a team. Plain, no em dashes, proper nouns doing the work (CONTENT-VOICE §10). */
function inviteDescriptor(contextName: string, kind: 'circle' | 'space'): string {
  return kind === 'space'
    ? `You've been invited to help run <strong>${contextName}</strong> on Frequency. Accept the invite to join the team.`
    : `You've been invited to join <strong>${contextName}</strong> on Frequency, a place to get together and do things on purpose.`
}

function inviteDescriptorText(contextName: string, kind: 'circle' | 'space'): string {
  return kind === 'space'
    ? `You've been invited to help run ${contextName} on Frequency. Accept the invite to join the team.`
    : `You've been invited to join ${contextName} on Frequency, a place to get together and do things on purpose.`
}

function inviteHtml({ inviterName, contextName, inviteUrl, contextKind }: {
  inviterName: string; contextName: string; inviteUrl: string; contextKind: 'circle' | 'space'
}): string {
  const who = escapeHtml(inviterName)
  const name = escapeHtml(contextName)
  return emailShell(`
    <h1 data-fq="fq-h1" style="${h1Style}">${who} invited you to join ${name}.</h1>
    <p data-fq="fq-p" style="${pStyle}">
      ${inviteDescriptor(name, contextKind)}
    </p>
    ${emailButton(`Accept invite`, `${inviteUrl}`)}
    <hr data-fq="fq-rule" style="${dividerStyle}">
    <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">
      Or paste this link in your browser:<br>
      <span data-fq="fq-p" style="font-family:monospace;color:${palette.textMuted};overflow-wrap:anywhere;word-break:break-all;">${inviteUrl}</span>
    </p>
  `, { text: `${who} invited this address to ${name} on Frequency.`, unsubscribe: false })
}

function inviteText({ inviterName, contextName, inviteUrl, contextKind }: {
  inviterName: string; contextName: string; inviteUrl: string; contextKind: 'circle' | 'space'
}): string {
  return `${inviterName} invited you to join ${contextName} on Frequency.

Accept your invite here:
${inviteUrl}

${inviteDescriptorText(contextName, contextKind)}
`
}

// ── Posted-event claim invite (to a third-party organizer) ──────────────────────
// Sent once when a member posts an event they found on behalf of the real organizer
// and we have the organizer's EMAIL. A non-member transactional message: it must not
// claim membership, carries its own footer, and its CTA is the one-time claim link
// that makes the organizer the host. Voice: plain, sentence case, no em dashes.

export async function sendEventClaimInviteEmail(params: {
  to: string
  organizerName: string | null
  posterName: string | null
  eventTitle: string
  whenLine: string | null
  location: string | null
  claimUrl: string
  eventUrl: string
}) {
  const { to, eventTitle } = params
  await enqueueEmail({
    to,
    subject: `Claim your event on Frequency: ${eventTitle}`,
    html: claimInviteHtml(params),
    text: claimInviteText(params),
  })
}

function claimInviteHtml({ organizerName, posterName, eventTitle, whenLine, location, claimUrl, eventUrl }: {
  organizerName: string | null; posterName: string | null; eventTitle: string
  whenLine: string | null; location: string | null; claimUrl: string; eventUrl: string
}): string {
  const greeting = organizerName ? `Hi ${escapeHtml(organizerName)},` : 'Hi there,'
  const who = posterName ? escapeHtml(posterName) : 'A neighbor'
  const title = escapeHtml(eventTitle)
  const meta = [whenLine, location].filter(Boolean).map((s) => escapeHtml(s as string)).join(' · ')
  const footer = `${who} listed your event on Frequency, a place to find and host local gatherings. You're getting this once so you can claim it or ignore it. Not your event? No action needed, it stays as a community listing.<br>${orgContactLine()}`
  return emailShell(`
    <h1 data-fq="fq-h1" style="${h1Style}">Is this your event?</h1>
    <p data-fq="fq-p" style="${pStyle}">${greeting}</p>
    <p data-fq="fq-p" style="${pStyle}">
      ${who} added <strong>${title}</strong>${meta ? ` (${meta})` : ''} to Frequency so people nearby can find it.
    </p>
    <p data-fq="fq-p" style="${pStyle}">
      If you're the organizer, claim it to become the host. You can edit the details, see who is coming, and message your guests.
    </p>
    ${emailButton(`Claim your event`, `${claimUrl}`)}
    <hr data-fq="fq-rule" style="${dividerStyle}">
    <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">
      Want to see it first? <a href="${eventUrl}" style="color:${palette.emailPrimaryStrong};text-decoration:none;font-weight:600;">View the event</a>.
    </p>
    <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">
      Or paste this link in your browser:<br>
      <span data-fq="fq-p" style="font-family:monospace;color:${palette.textMuted};overflow-wrap:anywhere;word-break:break-all;">${claimUrl}</span>
    </p>
  `, footer)
}

function claimInviteText({ organizerName, posterName, eventTitle, whenLine, location, claimUrl, eventUrl }: {
  organizerName: string | null; posterName: string | null; eventTitle: string
  whenLine: string | null; location: string | null; claimUrl: string; eventUrl: string
}): string {
  const greeting = organizerName ? `Hi ${organizerName},` : 'Hi there,'
  const who = posterName || 'A neighbor'
  const meta = [whenLine, location].filter(Boolean).join(' · ')
  return `${greeting}

${who} added "${eventTitle}"${meta ? ` (${meta})` : ''} to Frequency so people nearby can find it.

If you're the organizer, claim it to become the host. You can edit the details, see who is coming, and message your guests.

Claim your event:
${claimUrl}

Want to see it first? View the event: ${eventUrl}

${who} listed your event on Frequency, a place to find and host local gatherings. You're getting this once so you can claim it or ignore it. Not your event? No action needed.
${postalAddress()}
`
}

// ── One-tap claim receipt (LIVE-3501) ───────────────────────────────────────────
//
// One-tap claim signs the organizer in from the link we mailed them, with no sign-up form. This note goes to
// the same address right after, so if the link reached the wrong person the real organizer hears about it at
// once and can tell us. Transactional, like the claim invite: no consent claimed, no marketing footer.
export async function sendEventClaimedReceiptEmail(params: { to: string; eventTitle: string; eventUrl: string }) {
  const { to, eventTitle, eventUrl } = params
  const title = escapeHtml(eventTitle)
  const html = emailShell(`
    <h1 data-fq="fq-h1" style="${h1Style}">It's yours now</h1>
    <p data-fq="fq-p" style="${pStyle}">You just claimed <strong>${title}</strong> on Frequency, so you're the host. You can edit the details, see who is coming and message your guests.</p>
    ${emailButton('Open your event', eventUrl)}
    <hr data-fq="fq-rule" style="${dividerStyle}">
    <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">Wasn't you? Reply to this email and we'll undo it right away.</p>
  `, `You're getting this because your event was claimed on Frequency.<br>${orgContactLine()}`)
  const text = `It's yours now

You just claimed "${eventTitle}" on Frequency, so you're the host. You can edit the details, see who is coming and message your guests.

Open your event: ${eventUrl}

Wasn't you? Reply to this email and we'll undo it right away.

${postalAddress()}
`
  await enqueueEmail({ to, subject: `You claimed ${eventTitle}`, html, text, replyTo: CLAIM_REPLY_TO })
}
const CLAIM_REPLY_TO = 'hello@frequencylocal.com'

/** FOUNDER WELCOME (LIVE-4230, owner card 2026-12-16 "Move the code after payment"). A buyer who paid a Founding Year
 *  with only an email is signed in on the device that paid; this is their way back from any other one. The button opens
 *  their Space's welcome step, which asks a signed-out visitor to sign in and sends the code. No price, no figures. */
export async function sendFounderWelcomeEmail(params: { to: string; welcomeUrl: string }) {
  const { to, welcomeUrl } = params
  const html = emailShell(`
    <h1 data-fq="fq-h1" style="${h1Style}">Welcome, Founder</h1>
    <p data-fq="fq-p" style="${pStyle}">Your Founding Year is in, and your Space is waiting. Book your 15-minute setup call and we will set it up with you.</p>
    ${emailButton('Book my setup call', welcomeUrl)}
    <p data-fq="fq-p" style="${pStyle}">On another device, sign in with this email address and we will send you a code.</p>
    <hr data-fq="fq-rule" style="${dividerStyle}">
    <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">Wasn't you? Reply to this email and we'll sort it out right away.</p>
  `, `You're getting this because you claimed a Founding Year on Frequency.<br>${orgContactLine()}`)
  const text = `Welcome, Founder

Your Founding Year is in, and your Space is waiting. Book your 15-minute setup call and we will set it up with you.

Book my setup call: ${welcomeUrl}

On another device, sign in with this email address and we will send you a code.

Wasn't you? Reply to this email and we'll sort it out right away.

${postalAddress()}
`
  await enqueueEmail({ to, subject: 'Welcome, Founder: book your setup call', html, text, replyTo: CLAIM_REPLY_TO })
}

// Weekly community digest ──────────────────────────────────────────────────────

function formatDigestDate(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

function formatDigestTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

function digestHtml({ recipientName, dispatches, upcomingEvents, nearbyEvents = [], topStreak, rank, goAgain, unsubscribeUrl }: {
  recipientName: string
  dispatches:     { title: string; excerpt: string | null; url: string; authorName: string }[]
  upcomingEvents: { title: string; startsAt: string; location: string | null; url: string }[]
  nearbyEvents?:  { title: string; startsAt: string; location: string | null; url: string }[]
  topStreak:      { type: string; count: number } | null
  rank:           { name: string | null; zaps: number } | null
  goAgain:        { title: string; url: string }[]
  unsubscribeUrl: string
}): string {
  const dispatchesHtml = dispatches.length ? `
    ${emailSection(`This week's dispatches`, 32)}
    ${dispatches.map((d) => emailRow(escapeHtml(d.title), `${escapeHtml(d.authorName)}${d.excerpt ? ` · ${escapeHtml(d.excerpt)}` : ''}`, d.url)).join('')}
  ` : ''

  const eventsHtml = upcomingEvents.length ? `
    ${emailSection(`This week on your calendar`, 32)}
    ${upcomingEvents.map((e) => emailRow(escapeHtml(e.title), `${formatDigestDate(e.startsAt)} · ${formatDigestTime(e.startsAt)}${e.location ? ` · ${escapeHtml(e.location)}` : ''}`, e.url)).join('')}
  ` : ''

  // Leads the email: what is on near you this week that you have not said yes to yet.
  const nearbyHtml = nearbyEvents.length ? `
    ${emailSection(`On near you this week`, 24)}
    ${nearbyEvents.map((e) => emailRow(escapeHtml(e.title), `${formatDigestDate(e.startsAt)} · ${formatDigestTime(e.startsAt)}${e.location ? ` · ${escapeHtml(e.location)}` : ''}`, e.url)).join('')}
  ` : ''

  const statusHtml = (topStreak || rank) ? `
    <div data-fq="fq-soft" style="${EMAIL_SOFT}margin:24px 0;">
      <p data-fq="fq-muted" style="${EMAIL_LABEL}margin:0 0 4px;">Your standing</p>
      ${rank ? `<p data-fq="fq-p" style="margin:6px 0 0;font-size:14px;color:${palette.text};"><strong>${rank.zaps} Zaps</strong> · ${rank.name}</p>` : ''}
      ${topStreak ? `<p data-fq="fq-p" style="margin:4px 0 0;font-size:14px;color:${palette.text};"><strong>${topStreak.count}-day ${topStreak.type} streak</strong></p>` : ''}
    </div>
  ` : ''

  const goAgainHtml = goAgain.length ? `
    ${emailSection(`Go again?`, 32)}
    ${goAgain.map((g) => `
      <p data-fq="fq-p" style="margin:0 0 10px;font-size:14px;color:${palette.text};">
        You finished your run of <strong>${escapeHtml(g.title)}</strong>.
        <a href="${g.url}" style="font-weight:600;color:${palette.emailPrimaryStrong};text-decoration:none;">Take it on again →</a>
      </p>
    `).join('')}
  ` : ''

  return emailShell(`
    ${emailKicker(`Your week`)}
    <h1 data-fq="fq-h1" style="${h1Style}">Hi ${recipientName},</h1>
    <p data-fq="fq-p" style="${pStyle}">Here's what's happening near you and what you said yes to this week.</p>
    ${nearbyHtml}
    ${statusHtml}
    ${goAgainHtml}
    ${dispatchesHtml}
    ${eventsHtml}
    <hr data-fq="fq-rule" style="${dividerStyle}">
    <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">
      ${emailButton(`Open Frequency`, `${BASE_URL}/feed`)}
    </p>
    <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">
      <a href="${BASE_URL}/settings/notifications" style="color:${palette.textMuted};">Manage preferences</a>
      · <a href="${unsubscribeUrl}" style="color:${palette.textMuted};">Unsubscribe from weekly digest</a>.
    </p>
  `)
}

function digestText({ recipientName, dispatches, upcomingEvents, nearbyEvents = [], topStreak, rank, goAgain, unsubscribeUrl }: {
  recipientName: string
  dispatches:     { title: string; excerpt: string | null; url: string; authorName: string }[]
  upcomingEvents: { title: string; startsAt: string; location: string | null; url: string }[]
  nearbyEvents?:  { title: string; startsAt: string; location: string | null; url: string }[]
  topStreak:      { type: string; count: number } | null
  rank:           { name: string | null; zaps: number } | null
  goAgain:        { title: string; url: string }[]
  unsubscribeUrl: string
}): string {
  const lines: string[] = [`Hi ${recipientName}, here's your week on Frequency.\n`]

  if (nearbyEvents.length) {
    lines.push('Near you this week')
    for (const e of nearbyEvents) {
      lines.push(`  · ${e.title}, ${formatDigestDate(e.startsAt)} ${formatDigestTime(e.startsAt)}${e.location ? ` · ${e.location}` : ''}`)
      lines.push(`    ${e.url}`)
    }
    lines.push('')
  }

  if (rank || topStreak) {
    lines.push('Your standing')
    if (rank)      lines.push(`  ${rank.zaps} Zaps · ${rank.name}`)
    if (topStreak) lines.push(`  ${topStreak.count}-day ${topStreak.type} streak`)
    lines.push('')
  }

  if (goAgain.length) {
    lines.push('Go again?')
    for (const g of goAgain) {
      lines.push(`  · You finished your run of ${g.title}. Take it on again: ${g.url}`)
    }
    lines.push('')
  }

  if (dispatches.length) {
    lines.push('This week\'s dispatches')
    for (const d of dispatches) {
      lines.push(`  · ${d.title} (${d.authorName})`)
      if (d.excerpt) lines.push(`    ${d.excerpt}`)
      lines.push(`    ${d.url}`)
    }
    lines.push('')
  }

  if (upcomingEvents.length) {
    lines.push('This week on your calendar')
    for (const e of upcomingEvents) {
      lines.push(`  · ${e.title}, ${formatDigestDate(e.startsAt)} ${formatDigestTime(e.startsAt)}${e.location ? ` · ${e.location}` : ''}`)
      lines.push(`    ${e.url}`)
    }
    lines.push('')
  }

  lines.push(`Open Frequency: ${BASE_URL}/feed`)
  lines.push(`Manage preferences: ${BASE_URL}/settings/notifications`)
  lines.push(`Unsubscribe from weekly digest: ${unsubscribeUrl}`)

  return lines.join('\n') + '\n'
}


// Event reminder ──────────────────────────────────────────────────────────────

function eventReminderHtml({ recipientName, eventTitle, whenLabel, whenAbsolute, location, eventUrl, lead, unsubscribeUrl }: {
  recipientName: string; eventTitle: string; whenLabel: string; whenAbsolute: string;
  location: string | null; eventUrl: string; lead: '24h' | '2h'; unsubscribeUrl: string
}): string {
  const eyebrow = lead === '24h' ? 'Reminder · tomorrow' : 'Starting soon'
  return emailShell(`
    ${emailKicker(`${eyebrow}`)}
    <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(eventTitle)}</h1>
    <p data-fq="fq-p" style="${pStyle}">
      Hi ${escapeHtml(recipientName)}, your event is ${escapeHtml(whenLabel)}.
    </p>
    ${emailFacts([{ label: 'When', html: escapeHtml(whenAbsolute) }, { label: 'Where', html: location ? `${escapeHtml(location)}` : '' }])}
    ${emailButton(`View event`, `${eventUrl}`)}
    <hr data-fq="fq-rule" style="${dividerStyle}">
    <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">
      You're receiving this because you RSVP'd to attend.
      <a href="${BASE_URL}/settings/notifications" style="color:${palette.textMuted};">Manage preferences</a>
      · <a href="${unsubscribeUrl}" style="color:${palette.textMuted};">Unsubscribe from event reminders</a>.
    </p>
  `)
}

function eventReminderText({ eventTitle, whenLabel, whenAbsolute, location, eventUrl, lead, unsubscribeUrl }: {
  eventTitle: string; whenLabel: string; whenAbsolute: string;
  location: string | null; eventUrl: string; lead: '24h' | '2h'; unsubscribeUrl: string
}): string {
  const eyebrow = lead === '24h' ? 'Reminder: tomorrow' : 'Starting soon'
  return `${eyebrow}: ${eventTitle}

Your event is ${whenLabel}.

${whenAbsolute}${location ? `\n${location}` : ''}

View event: ${eventUrl}

You're receiving this because you RSVP'd.
Manage preferences: ${BASE_URL}/settings/notifications
Unsubscribe from event reminders: ${unsubscribeUrl}
`
}


// Event RSVP confirmation ───────────────────────────────────────────────────────

function rsvpHostLine(hostName: string | null, circleName: string | null): string {
  if (hostName && circleName) return `Hosted by ${escapeHtml(hostName)} · ${escapeHtml(circleName)}`
  if (circleName)             return `Hosted by ${escapeHtml(circleName)}`
  if (hostName)               return `Hosted by ${escapeHtml(hostName)}`
  return ''
}

function rsvpConfirmationHtml({
  recipientName, eventTitle, whenAbsolute, location, hostName, circleName,
  eventUrl, icsUrl, googleCalUrl, status, unsubscribeUrl,
}: {
  recipientName: string; eventTitle: string; whenAbsolute: string; location: string | null
  hostName: string | null; circleName: string | null; eventUrl: string
  icsUrl: string | null; googleCalUrl: string | null
  status: 'going' | 'waitlist'; unsubscribeUrl: string
}): string {
  const eyebrow = status === 'going' ? "You're going" : "You're on the waitlist"
  const intro = status === 'going'
    ? `Hi ${escapeHtml(recipientName)}, you're confirmed. We'll see you there, and we'll send a reminder as it gets close.`
    : `Hi ${escapeHtml(recipientName)}, this one's full, so you're on the waitlist. If a spot opens up we'll move you in automatically and let you know. No action needed.`
  const hostLine = rsvpHostLine(hostName, circleName)

  // Add-to-calendar only for confirmed seats — pointless on a waitlist hold.
  const calendarBlock = status === 'going' && (icsUrl || googleCalUrl) ? `
    <p data-fq="fq-muted" style="${EMAIL_LABEL}margin:24px 0 10px;">Add to your calendar</p>
    <p style="margin:0 0 8px;">
      ${googleCalUrl ? `<a href="${googleCalUrl}" data-fq="fq-soft" style="${EMAIL_CHIP}margin:0 8px 8px 0;">Google Calendar</a>` : ''}
      ${icsUrl ? `<a href="${icsUrl}" data-fq="fq-soft" style="${EMAIL_CHIP}margin:0 8px 8px 0;">Apple / Outlook (.ics)</a>` : ''}
    </p>
  ` : ''

  return emailShell(`
    ${emailKicker(`${eyebrow}`)}
    <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(eventTitle)}</h1>
    <p data-fq="fq-p" style="${pStyle}">${intro}</p>
    ${emailFacts([{ label: 'When', html: escapeHtml(whenAbsolute) }, { label: 'Where', html: location ? `${escapeHtml(location)}` : '' }, { label: 'Host', html: hostLine ? hostLine.replace(/^Hosted by /, '') : '' }])}
    ${calendarBlock}
    ${emailButton(`View event`, `${eventUrl}`)}
    <hr data-fq="fq-rule" style="${dividerStyle}">
    <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">
      You're receiving this because you RSVP'd to attend. Plans change, and that's okay,
      <a href="${eventUrl}" style="color:${palette.textMuted};">update your RSVP</a> any time.
      <a href="${BASE_URL}/settings/notifications" style="color:${palette.textMuted};">Manage preferences</a>
      · <a href="${unsubscribeUrl}" style="color:${palette.textMuted};">Unsubscribe from event reminders</a>.
    </p>
  `)
}

function rsvpConfirmationText({
  recipientName, eventTitle, whenAbsolute, location, hostName, circleName,
  eventUrl, icsUrl, googleCalUrl, status, unsubscribeUrl,
}: {
  recipientName: string; eventTitle: string; whenAbsolute: string; location: string | null
  hostName: string | null; circleName: string | null; eventUrl: string
  icsUrl: string | null; googleCalUrl: string | null
  status: 'going' | 'waitlist'; unsubscribeUrl: string
}): string {
  const eyebrow = status === 'going' ? "You're going" : "You're on the waitlist"
  const intro = status === 'going'
    ? `Hi ${recipientName}, you're confirmed. We'll see you there, and we'll send a reminder as it gets close.`
    : `Hi ${recipientName}, this one's full, so you're on the waitlist. If a spot opens up we'll move you in automatically and let you know. No action needed.`

  const hostPlain =
    hostName && circleName ? `Hosted by ${hostName} · ${circleName}` :
    circleName             ? `Hosted by ${circleName}` :
    hostName               ? `Hosted by ${hostName}` : ''

  const lines: string[] = [
    `${eyebrow}: ${eventTitle}`,
    '',
    intro,
    '',
    `When: ${whenAbsolute}`,
  ]
  if (location)  lines.push(`Where: ${location}`)
  if (hostPlain) lines.push(hostPlain)
  lines.push('', `View event: ${eventUrl}`)

  if (status === 'going' && (googleCalUrl || icsUrl)) {
    lines.push('', 'Add to your calendar:')
    if (googleCalUrl) lines.push(`  Google Calendar: ${googleCalUrl}`)
    if (icsUrl)       lines.push(`  Apple / Outlook (.ics): ${icsUrl}`)
  }

  lines.push(
    '',
    "Plans change, and that's okay, update your RSVP any time.",
    `Manage preferences: ${BASE_URL}/settings/notifications`,
    `Unsubscribe from event reminders: ${unsubscribeUrl}`,
  )

  return lines.join('\n') + '\n'
}


// The guest pair. Same furniture as the member templates above, three differences: it greets
// someone who may have no name, it closes with signing up instead of managing preferences (a guest
// has no preferences to manage), and it carries the "if this wasn't you" line that an UNVERIFIED
// address makes necessary. Everything printed here was gated by the caller.

/** Greeting for someone who may not have given a name. Never invents one. */
function guestGreeting(guestName: string | null): string {
  const trimmed = (guestName ?? '').trim()
  return trimmed ? `Hi ${trimmed}, ` : 'Hi, '
}

function guestRsvpConfirmationHtml({
  guestName, eventTitle, whenAbsolute, location, hostName, circleName,
  eventUrl, icsUrl, googleCalUrl, signUpUrl, seatUrl, status,
}: {
  guestName: string | null; eventTitle: string; whenAbsolute: string; location: string | null
  hostName: string | null; circleName: string | null; eventUrl: string
  icsUrl: string | null; googleCalUrl: string | null; signUpUrl: string; seatUrl: string | null
  status: 'going' | 'waitlist' | 'pending'
}): string {
  const eyebrow =
    status === 'going'   ? "You're going" :
    status === 'waitlist' ? "You're on the waitlist" :
                            'Request sent'
  const greeting = escapeHtml(guestGreeting(guestName))
  const intro =
    status === 'going'
      ? `${greeting}your spot is saved. No account needed to come along, just turn up.`
      : status === 'waitlist'
        ? `${greeting}this one is full, so you are on the waitlist. If a spot opens we will move you in and let you know. Nothing for you to do.`
        : `${greeting}the host approves each person for this one, so your request is with them now. You do not have a spot until the host approves your request.`
  const hostLine = rsvpHostLine(hostName, circleName)

  const calendarBlock = status === 'going' && (icsUrl || googleCalUrl) ? `
    <p data-fq="fq-muted" style="${EMAIL_LABEL}margin:24px 0 10px;">Add to your calendar</p>
    <p style="margin:0 0 8px;">
      ${googleCalUrl ? `<a href="${googleCalUrl}" data-fq="fq-soft" style="${EMAIL_CHIP}margin:0 8px 8px 0;">Google Calendar</a>` : ''}
      ${icsUrl ? `<a href="${icsUrl}" data-fq="fq-soft" style="${EMAIL_CHIP}margin:0 8px 8px 0;">Apple / Outlook (.ics)</a>` : ''}
    </p>
  ` : ''

  // The one-seat link (PROG-GD2). The page it opens renders the seat and waits for a tap: nothing
  // happens on arrival, so a mail scanner that pre-clicks it changes nothing. Plain about what it
  // does, and honest that it stops working once the gathering ends.
  const seatBlock = seatUrl ? `
    <hr data-fq="fq-rule" style="${dividerStyle}">
    <p data-fq="fq-p" style="${pStyle}">
      <strong>Plans change?</strong> ${status === 'going' ? 'Add or drop plus-ones, answer the host, or give the spot back so the next person moves in.' : 'Answer the host, or give the spot back so the next person moves in.'}
      The link works until the gathering ends.
    </p>
    <p style="margin:0 0 8px;">
      <a href="${seatUrl}" style="color:${palette.emailPrimaryStrong};font-weight:600;">Manage your spot</a>
    </p>
  ` : ''

  return emailShell(`
    ${emailKicker(`${eyebrow}`)}
    <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(eventTitle)}</h1>
    <p data-fq="fq-p" style="${pStyle}">${intro}</p>
    ${emailFacts([{ label: 'When', html: escapeHtml(whenAbsolute) }, { label: 'Where', html: location ? `${escapeHtml(location)}` : '' }, { label: 'Host', html: hostLine ? hostLine.replace(/^Hosted by /, '') : '' }])}
    ${calendarBlock}
    ${emailButton(`View event`, `${eventUrl}`)}
    ${seatBlock}
    <hr data-fq="fq-rule" style="${dividerStyle}">
    <p data-fq="fq-p" style="${pStyle}">
      <strong>Want more like this?</strong> Join free with this same address. This RSVP
      moves into your account, and you can see what is on near you each week.
    </p>
    <p style="margin:0 0 8px;">
      <a href="${signUpUrl}" style="color:${palette.emailPrimaryStrong};font-weight:600;">Set up your account</a>
    </p>
    <hr data-fq="fq-rule" style="${dividerStyle}">
    <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">
      You are getting this because this address was used to RSVP to ${escapeHtml(eventTitle)}.
      If that was not you, you can ignore this confirmation.
    </p>
  `, { text: `This email confirms a request or place for ${escapeHtml(eventTitle)}.`, unsubscribe: false })
}

function guestRsvpConfirmationText({
  guestName, eventTitle, whenAbsolute, location, hostName, circleName,
  eventUrl, icsUrl, googleCalUrl, signUpUrl, seatUrl, status,
}: {
  guestName: string | null; eventTitle: string; whenAbsolute: string; location: string | null
  hostName: string | null; circleName: string | null; eventUrl: string
  icsUrl: string | null; googleCalUrl: string | null; signUpUrl: string; seatUrl: string | null
  status: 'going' | 'waitlist' | 'pending'
}): string {
  const eyebrow =
    status === 'going'   ? "You're going" :
    status === 'waitlist' ? "You're on the waitlist" :
                            'Request sent'
  const greeting = guestGreeting(guestName)
  const intro =
    status === 'going'
      ? `${greeting}your spot is saved. No account needed to come along, just turn up.`
      : status === 'waitlist'
        ? `${greeting}this one is full, so you are on the waitlist. If a spot opens we will move you in and let you know. Nothing for you to do.`
        : `${greeting}the host approves each person for this one, so your request is with them now. You do not have a spot until the host approves your request.`

  const hostPlain =
    hostName && circleName ? `Hosted by ${hostName} · ${circleName}` :
    circleName             ? `Hosted by ${circleName}` :
    hostName               ? `Hosted by ${hostName}` : ''

  const lines: string[] = [
    `${eyebrow}: ${eventTitle}`,
    '',
    intro,
    '',
    `When: ${whenAbsolute}`,
  ]
  if (location)  lines.push(`Where: ${location}`)
  if (hostPlain) lines.push(hostPlain)
  lines.push('', `View event: ${eventUrl}`)

  if (status === 'going' && (googleCalUrl || icsUrl)) {
    lines.push('', 'Add to your calendar:')
    if (googleCalUrl) lines.push(`  Google Calendar: ${googleCalUrl}`)
    if (icsUrl)       lines.push(`  Apple / Outlook (.ics): ${icsUrl}`)
  }

  if (seatUrl) {
    lines.push(
      '',
      status === 'going'
        ? 'Plans change? Add or drop plus-ones, answer the host, or give the spot back so the next person moves in.'
        : 'Plans change? Answer the host, or give the spot back so the next person moves in.',
      'The link works until the gathering ends.',
      `Manage your spot: ${seatUrl}`,
    )
  }

  lines.push(
    '',
    'Want more like this? Join free with this same address. This RSVP moves into',
    'your account, and you can see what is on near you each week.',
    `Set up your account: ${signUpUrl}`,
    '',
    `You are getting this because this address was used to RSVP to ${eventTitle}.`,
    'If that was not you, you can ignore this confirmation.',
  )

  return lines.join('\n') + '\n'
}


// The TICKET RECEIPT pair: ONE message, TWO identities (LIVE-316). Same furniture as the RSVP pairs
// above. The body (title, when, where, host, what was bought, the event button) is shared. Around it,
// the identity decides three things: the greeting, what the reader is offered (a member gets the
// calendar, a guest gets the one account offer), and the footer, because a guest's address is
// UNVERIFIED and so carries the "if this was not you" line while a member's does not. Everything
// printed was gated by the caller. No em dashes (docs/CONTENT-VOICE.md).

type TicketReceiptCommon = {
  eventTitle: string; whenAbsolute: string; location: string | null
  hostName: string | null; circleName: string | null; eventUrl: string
  qty: number; tierName: string | null; amountLabel: string | null
}

type TicketReceiptIdentity =
  | { kind: 'guest'; claimUrl: string }
  | { kind: 'member'; recipientName: string; addressHidden: boolean; icsUrl: string | null; googleCalUrl: string | null }

/** The one line that says what was bought. Plural only when it is; the tier named when there is one. */
function ticketCountLine(qty: number, amountLabel: string | null, tierName: string | null = null): string {
  const n = Number.isFinite(qty) && qty > 0 ? Math.floor(qty) : 1
  const tickets = n === 1 ? '1 ticket' : `${n} tickets`
  const named = tierName ? `${tickets} (${tierName})` : tickets
  return amountLabel ? `${named}, ${amountLabel}` : named
}

/** Where the exact address went, said once, only to the reader who can go and get it. */
const ADDRESS_ON_PAGE_LINE = 'The exact address is on the event page for ticket holders.'

function ticketReceiptHtml(
  { eventTitle, whenAbsolute, location, hostName, circleName, eventUrl, qty, tierName, amountLabel }: TicketReceiptCommon,
  who: TicketReceiptIdentity,
): string {
  const hostLine = rsvpHostLine(hostName, circleName)
  const intro = who.kind === 'member'
    ? `Hi ${escapeHtml(who.recipientName)}, payment received. This ticket is on your account, and this email is your receipt.`
    : 'Payment received. Keep this email, it is your ticket.'

  const addressLine = who.kind === 'member' && who.addressHidden
    ? `<p data-fq="fq-p" style="${pStyle}">${ADDRESS_ON_PAGE_LINE}</p>`
    : ''

  const calendarBlock = who.kind === 'member' && (who.icsUrl || who.googleCalUrl) ? `
    <p data-fq="fq-muted" style="${EMAIL_LABEL}margin:24px 0 10px;">
      Add to your calendar
    </p>
    <p style="margin:0 0 8px;">
      ${who.googleCalUrl ? `<a href="${who.googleCalUrl}" data-fq="fq-soft" style="${EMAIL_CHIP}margin:0 8px 8px 0;">Google Calendar</a>` : ''}
      ${who.icsUrl ? `<a href="${who.icsUrl}" data-fq="fq-soft" style="${EMAIL_CHIP}margin:0 8px 8px 0;">Apple / Outlook (.ics)</a>` : ''}
    </p>
  ` : ''

  const accountOffer = who.kind === 'guest' ? `
    <hr data-fq="fq-rule" style="${dividerStyle}">
    <p data-fq="fq-p" style="${pStyle}">
      <strong>Put this ticket in an account.</strong> Tap below and we will email you a sign in link
      at this address. Once you are in, this ticket is on your account with everything else you have
      said yes to.
    </p>
    <p style="margin:0 0 8px;">
      <a href="${who.claimUrl}" style="color:${palette.emailPrimaryStrong};font-weight:600;">Add this ticket to an account</a>
    </p>` : ''

  // THE SHELL'S FOOTER, not a second one in the body (ADR-1376). This line used to print inside
  // the card above its own rule, and then `emailShell` added the member footer underneath it: two
  // "why you got this" sentences, the lower one asserting the reader joined Frequency -- false for
  // every guest who bought a ticket without an account, which is most of them. Handing it to the
  // shell leaves ONE footer that is true for whoever is reading, and drops the unsubscribe control
  // that does not belong on a receipt (transactional mail is CAN-SPAM exempt from the opt-out, and
  // a guest cannot reach the settings page it points at anyway).
  const footer = who.kind === 'guest'
    ? `You are getting this because this address was used to buy a ticket to ${escapeHtml(eventTitle)}.
      If that was not you, reply to this email and we will sort it out.`
    : `You are getting this because you bought a ticket to ${escapeHtml(eventTitle)} on Frequency.
      Questions about this ticket? Reply to this email.`

  return emailShell(`
    ${emailKicker(`Your ticket`)}
    <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(eventTitle)}</h1>
    <p data-fq="fq-p" style="${pStyle}">${intro}</p>
    ${emailFacts([{ label: 'When', html: escapeHtml(whenAbsolute) }, { label: 'Where', html: location ? `${escapeHtml(location)}` : '' }, { label: 'Host', html: hostLine ? hostLine.replace(/^Hosted by /, '') : '' }, { label: 'Tickets', html: escapeHtml(ticketCountLine(qty, amountLabel, tierName)) }])}
    ${addressLine}
    ${emailButton(`View event`, `${eventUrl}`)}
    ${calendarBlock}${accountOffer}
  `, { text: footer, unsubscribe: false })
}

function ticketReceiptText(
  { eventTitle, whenAbsolute, location, hostName, circleName, eventUrl, qty, tierName, amountLabel }: TicketReceiptCommon,
  who: TicketReceiptIdentity,
): string {
  const hostPlain =
    hostName && circleName ? `Hosted by ${hostName} · ${circleName}` :
    circleName             ? `Hosted by ${circleName}` :
    hostName               ? `Hosted by ${hostName}` : ''

  const lines: string[] = [
    `Your ticket: ${eventTitle}`,
    '',
    who.kind === 'member'
      ? `Hi ${who.recipientName}, payment received. This ticket is on your account, and this email is your receipt.`
      : 'Payment received. Keep this email, it is your ticket.',
    '',
    `When: ${whenAbsolute}`,
  ]
  if (location)  lines.push(`Where: ${location}`)
  if (hostPlain) lines.push(hostPlain)
  lines.push(`Ticket: ${ticketCountLine(qty, amountLabel, tierName)}`)
  if (who.kind === 'member' && who.addressHidden) lines.push('', ADDRESS_ON_PAGE_LINE)
  lines.push('', `View event: ${eventUrl}`)

  if (who.kind === 'member' && (who.googleCalUrl || who.icsUrl)) {
    lines.push('', 'Add to your calendar:')
    if (who.googleCalUrl) lines.push(`  Google Calendar: ${who.googleCalUrl}`)
    if (who.icsUrl)       lines.push(`  Apple / Outlook (.ics): ${who.icsUrl}`)
  }

  if (who.kind === 'guest') {
    lines.push(
      '',
      'Put this ticket in an account. Open the link below and we will email you a sign in link at',
      'this address. Once you are in, this ticket is on your account with everything else you have',
      'said yes to.',
      `Add this ticket to an account: ${who.claimUrl}`,
      '',
      `You are getting this because this address was used to buy a ticket to ${eventTitle}.`,
      'If that was not you, reply to this email and we will sort it out.',
    )
  } else {
    lines.push(
      '',
      `You are getting this because you bought a ticket to ${eventTitle} on Frequency.`,
      'Questions about this ticket? Reply to this email.',
    )
  }

  return lines.join('\n') + '\n'
}


// Dispatch notification ────────────────────────────────────────────────────────

function dispatchHtml({ recipientName, authorName, dispatchTitle, excerpt, dispatchUrl, unsubscribeUrl }: {
  recipientName: string; authorName: string; dispatchTitle: string; excerpt: string; dispatchUrl: string; unsubscribeUrl: string
}): string {
  return emailShell(`
    ${emailKicker(`New dispatch from ${escapeHtml(authorName)}`)}
    <h1 data-fq="fq-h1" style="${h1Style}">${escapeHtml(dispatchTitle)}</h1>
    <p data-fq="fq-p" style="${pStyle}">${escapeHtml(excerpt)}</p>
    ${emailButton(`Read dispatch`, `${dispatchUrl}`)}
    <hr data-fq="fq-rule" style="${dividerStyle}">
    <p data-fq="fq-muted" style="font-size:13px;color:${palette.textMuted};">
      Hi ${escapeHtml(recipientName)}, this dispatch was posted to your community on Frequency.
      <a href="${BASE_URL}/settings/notifications" style="color:${palette.textMuted};">Manage preferences</a>
      · <a href="${unsubscribeUrl}" style="color:${palette.textMuted};">Unsubscribe from dispatches</a>.
    </p>
  `)
}

function dispatchText({ authorName, dispatchTitle, excerpt, dispatchUrl, unsubscribeUrl }: {
  authorName: string; dispatchTitle: string; excerpt: string; dispatchUrl: string; unsubscribeUrl: string
}): string {
  return `New dispatch from ${authorName}: ${dispatchTitle}

${excerpt}

Read the full dispatch: ${dispatchUrl}

Manage preferences: ${BASE_URL}/settings/notifications
Unsubscribe from dispatches: ${unsubscribeUrl}
`
}
