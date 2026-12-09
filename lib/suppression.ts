// Deliverability: the central email suppression list + event log (COMMS-CRM §2).
// The send path checks isSuppressed() before every send; the Resend webhook calls
// recordEmailEvent()/suppress(). Server-only. Both tables are in the generated DB
// types, so access goes through the typed client.
//
// PER-SPACE SCOPE (ENTITY-SPACES-BUILD Phase 3): email_suppressions gained a nullable
// space_id (20260714000000_space_email.sql). A row with space_id NULL is a GLOBAL
// suppression that applies to ALL Spaces (hard bounce / complaint / manual); a row with
// a space_id is scoped to that ONE Space (a per-Space unsubscribe / per-Space bounce).
// The spaceId params here are OPTIONAL and additive:
//   • isSuppressed(email)            -> global-only check (UNCHANGED behavior for every
//                                       existing caller, e.g. sendRawEmail).
//   • isSuppressed(email, spaceId)   -> true if a GLOBAL row OR a row for THIS Space exists.
//   • suppress(email, reason)        -> records a GLOBAL suppression (UNCHANGED).
//   • suppress(email, reason, spaceId) -> records a suppression scoped to that Space.

import { createAdminClient } from '@/lib/supabase/admin'
import type { Json } from '@/lib/database.types'

function db() {
  return createAdminClient()
}

const norm = (email: string) => email.trim().toLowerCase()

/**
 * The suppression rows that can block an address: the address itself, and a do-not-contact row for its whole
 * domain, stored as "@domain" (LIVE-3252: an organizer who asked us to stop speaks for her business, so a
 * second inbox at the same domain is not a new lead). Pure.
 */
export function suppressionKeys(email: string): string[] {
  const addr = norm(email)
  const at = addr.lastIndexOf('@')
  const domain = at > 0 ? addr.slice(at + 1) : ''
  return domain && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain) ? [addr, `@${domain}`] : [addr]
}

/**
 * True if the address must never be emailed.
 * - Without `spaceId`: only GLOBAL suppressions count (space_id IS NULL). This is the exact
 *   behavior every existing caller relied on (sendRawEmail's global guard).
 * - With `spaceId`: true if a GLOBAL suppression OR a suppression for THIS Space exists, so a
 *   per-Space send respects both the platform-wide blocklist and the Space's own opt-outs.
 * Reads the address's suppression rows and matches the scope in code (so one shape covers both
 * the global-only and global-or-space cases). FAIL-SAFE to suppressed (true) on a read error: a
 * read blip must never let us re-mail a possibly-bad address.
 */
export async function isSuppressed(email: string, spaceId?: string): Promise<boolean> {
  const addr = norm(email)
  try {
    const { data, error } = await db()
      .from('email_suppressions')
      .select('space_id')
      .in('email', suppressionKeys(addr))
    if (error) return true
    const rows = data ?? []
    if (!spaceId) {
      // Global-only: a row whose space_id is NULL.
      return rows.some((r) => r.space_id === null)
    }
    // Global OR this-Space.
    return rows.some((r) => r.space_id === null || r.space_id === spaceId)
  } catch {
    return true
  }
}

/**
 * Add an address to the suppression list (idempotent).
 * - Without `spaceId`: a GLOBAL suppression (space_id NULL) the whole platform honors (UNCHANGED).
 * - With `spaceId`: a suppression scoped to that one Space.
 * Idempotent without relying on a PostgREST conflict target: a pre-check skips the insert when a
 * row already exists for this (scope, address). The DB's unique index on
 * (coalesce(space_id, <zero-uuid>), lower(email)) is the final guard against a race.
 */
export async function suppress(email: string, reason: string, spaceId?: string): Promise<void> {
  const addr = norm(email)
  // Pre-check the exact (scope, address) row so re-running is a no-op. A read failure THROWS
  // (SCAN-763): the Resend webhook relies on a rejection to release its svix claim and 503 so the
  // bounce / complaint is redelivered, and the unsubscribe action relies on it to tell the member
  // the preference did not save. Swallowing here acked both as handled with no row written.
  const existing = await db()
    .from('email_suppressions')
    .select('space_id')
    .eq('email', addr)
  if (existing.error) throw new Error(existing.error.message)
  const rows = existing.data ?? []
  const wanted = spaceId ?? null
  if (rows.some((r) => r.space_id === wanted)) {
    await markContactOptedOut(addr, reason, spaceId)
    await stopDripsForSuppression(addr, reason, spaceId)
    return
  }

  const { error } = await db()
    .from('email_suppressions')
    .insert({ email: addr, reason, ...(spaceId ? { space_id: spaceId } : {}) })
  // A unique-index race (23505: the row was inserted concurrently) is the one expected failure,
  // and the row we wanted now exists, so returning keeps suppress() idempotent. Anything else
  // (a connection blip, a permission error) means NO row landed and the caller must know.
  if (error && error.code !== '23505') throw new Error(error.message)
  await markContactOptedOut(addr, reason, spaceId)
  await stopDripsForSuppression(addr, reason, spaceId)
}

/** LIVE-2930: an unsubscribe, bounce or complaint stops every live drip to the address, in that Space
 *  (a Space-scoped suppression) or everywhere (a global one). Every unsubscribe and every bounce or
 *  complaint webhook reaches suppress(), so this one hook covers them. Best-effort: the suppression has
 *  landed, and every send re-checks it anyway. */
async function stopDripsForSuppression(email: string, reason: string, spaceId?: string): Promise<void> {
  try {
    const { stopDripEnrollments, dripStopReasonForSuppression } = await import('@/lib/spaces/drip-enroll')
    await stopDripEnrollments({ email, spaceId: spaceId ?? null, reason: dripStopReasonForSuppression(reason) })
  } catch {
    /* best-effort */
  }
}

/** EMAIL-083: suppression reasons that mean the PERSON said no (not that the address is undeliverable). */
export const OPT_OUT_REASONS: ReadonlySet<string> = new Set(['unsubscribe', 'complaint', 'flowweb_declined'])

/**
 * EMAIL-083: an unsubscribe, spam complaint or decline also marks the matching contact rows
 * consent_state='unsubscribed', so audience counts are right and no path that reads only the contact record
 * can mail them. Scoped like the suppression: a Space-scoped opt-out touches that Space's contacts, a global
 * one touches every contact with the address. A bounce is undeliverable, not a refusal, so it does not change
 * consent. BEST EFFORT: the suppression row (what every send checks) has already landed, so a failure here is
 * logged and never fails the caller (the Resend webhook would otherwise redeliver forever).
 */
export async function markContactOptedOut(email: string, reason: string, spaceId?: string): Promise<void> {
  if (!OPT_OUT_REASONS.has(reason)) return
  try {
    let q = db()
      .from('contacts')
      .update({ consent_state: 'unsubscribed' })
      .eq('email', norm(email))
      .neq('consent_state', 'unsubscribed')
    if (spaceId) q = q.eq('space_id', spaceId)
    const { error } = await q
    if (error) console.error('[suppression] contact opt-out sync failed', error.message)
  } catch (err) {
    console.error('[suppression] contact opt-out sync failed', err instanceof Error ? err.message : String(err))
  }
}

/**
 * Log a Resend delivery/engagement event.
 *
 * `campaignId` (optional) is the Email Studio campaign this event belongs to, extracted by the
 * webhook from the Resend payload (the X-Campaign-Id header / campaign_id tag we stamp at send).
 * When present it is written to email_events.campaign_id so getCampaignMetrics can attribute the
 * event EXACTLY. Additive: an event without a campaign id records exactly as before.
 */
export async function recordEmailEvent(input: {
  email: string
  eventType: string
  providerId?: string | null
  payload?: Record<string, unknown>
  campaignId?: string | null
}): Promise<void> {
  const { error } = await db()
    .from('email_events')
    .insert({
      email: norm(input.email),
      event_type: input.eventType,
      provider_id: input.providerId ?? null,
      // jsonb payload — narrowed to Json (webhook payloads have no generated shape).
      payload: (input.payload ?? {}) as Json,
      ...(input.campaignId ? { campaign_id: input.campaignId } : {}),
    })
  // supabase-js resolves with { error } rather than rejecting (SCAN-763). Throw so the webhook can
  // release its claim and 503; a swallowed failure would lose the event for good.
  if (error) throw new Error(error.message)
}

// ── Soft bounces are not hard bounces (EMAIL-052) ─────────────────────────────────────────────
//
// Resend relays Amazon SES bounce types: Permanent (the address does not exist), Transient (the
// mailbox is full, the server timed out, the message expired) and Undetermined. Until 2026-11-18
// every `email.bounced` became a permanent `hard_bounce` suppression, so nine real people with a
// full inbox or a slow mail server were blocked from every Frequency email for good. A Transient
// bounce now suppresses only once it repeats: SOFT_BOUNCE_LIMIT within SOFT_BOUNCE_WINDOW_DAYS.

/** Transient bounces in the window that turn into a suppression (this one included). */
export const SOFT_BOUNCE_LIMIT = 3
const SOFT_BOUNCE_WINDOW_DAYS = 30

/** 'transient' only when the provider says so; a missing or Undetermined type stays permanent,
 *  the safe reading for sender reputation. Pure. */
export function classifyBounce(data: unknown): 'permanent' | 'transient' {
  const bounce = (data as { bounce?: { type?: unknown } } | null | undefined)?.bounce
  return typeof bounce?.type === 'string' && bounce.type.toLowerCase() === 'transient' ? 'transient' : 'permanent'
}

/** The suppression reason a bounce earns, or null when it should not suppress yet. `priorTransient`
 *  is how many Transient bounces the address already logged in the window. Pure. */
export function bounceSuppressionReason(kind: 'permanent' | 'transient', priorTransient: number): string | null {
  if (kind === 'permanent') return 'hard_bounce'
  return priorTransient + 1 >= SOFT_BOUNCE_LIMIT ? 'soft_bounce_repeat' : null
}

/** Transient bounces already logged for this address in the window. THROWS on a read error, so the
 *  webhook releases its claim and Resend redelivers instead of guessing. */
export async function priorTransientBounces(email: string): Promise<number> {
  const since = new Date(Date.now() - SOFT_BOUNCE_WINDOW_DAYS * 86_400_000).toISOString()
  const { count, error } = await db()
    .from('email_events')
    .select('id', { count: 'exact', head: true })
    .eq('email', norm(email))
    .eq('event_type', 'bounced')
    .eq('payload->data->bounce->>type', 'Transient')
    .gte('created_at', since)
  if (error) throw new Error(error.message)
  return count ?? 0
}
