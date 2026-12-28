// Aikido live security alerts (SEC-063). Aikido POSTs a webhook to /api/webhooks/aikido when a finding
// opens, breaches its fix-time, or a CI gate fails; this module decides which of those reach staff and
// what the email says. PURE: no Next, no Supabase, so it is tested without a server.
//
// Why a webhook and not Aikido's own email alerts: Aikido's email forwarding and Slack alerts are on its
// paid plans only, while webhooks and the public API work on every plan (checked 2026-12-28 on the
// account's integrations page). The webhook is the alert path that survives a plan change.

import crypto from 'node:crypto'

/** How old a delivery may be before it is refused as a replay. Aikido's own sample allows 30 seconds;
 *  five minutes leaves room for a queued retry without opening a useful replay window. */
export const MAX_AGE_MS = 5 * 60 * 1000

export interface AikidoEvent {
  event_type?: string
  created_at?: number | string
  dispatched_at?: number | string
  workspace_id?: number
  payload?: {
    issue_id?: number
    type?: string
    severity_score?: number
    severity?: string
    status?: string
  }
}

function hmacHex(secret: string, body: string): string {
  return crypto.createHmac('sha256', secret).update(body).digest('hex')
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

/**
 * Aikido signs the body with HMAC-SHA256 (hex) in `X-Aikido-Webhook-Signature`. Its docs sign the body
 * as JSON.stringify(JSON.parse(body)), which can differ from the raw bytes in whitespace, so both forms
 * are accepted. Fail-closed: no secret, no signature, or unparsable JSON is never authentic.
 */
export function verifyAikidoSignature(secret: string | undefined, rawBody: string, signature: string | null): boolean {
  if (!secret || !signature) return false
  const sig = signature.trim().toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(sig)) return false
  if (same(hmacHex(secret, rawBody), sig)) return true
  try {
    return same(hmacHex(secret, JSON.stringify(JSON.parse(rawBody))), sig)
  } catch {
    return false
  }
}

/** Seconds or milliseconds since the epoch, or an ISO date. NaN when unreadable. */
export function toMs(v: unknown): number {
  if (typeof v === 'number') return v < 1e12 ? v * 1000 : v
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v)
    if (Number.isFinite(n)) return toMs(n)
    return Date.parse(v)
  }
  return NaN
}

/** A delivery with no readable dispatch time, or one older than MAX_AGE_MS, is a replay. */
export function isFresh(event: AikidoEvent, now: number): boolean {
  const at = toMs(event.dispatched_at)
  return Number.isFinite(at) && now - at <= MAX_AGE_MS && at - now <= MAX_AGE_MS
}

const ALERT_EVENTS = new Set(['issue.open.created', 'issue.sla.breached', 'ci.gate.failed', 'zen.attack', 'zen.attack_wave'])
const ALERT_SEVERITIES = new Set(['critical', 'high'])

/** Staff hear about a new or overdue critical/high finding, a failed CI gate, and any Zen attack.
 *  Medium and low findings stay in the Aikido feed and the weekly read. */
export function shouldAlert(event: AikidoEvent): boolean {
  const type = event.event_type ?? ''
  if (!ALERT_EVENTS.has(type)) return false
  if (type.startsWith('issue.')) return ALERT_SEVERITIES.has((event.payload?.severity ?? '').toLowerCase())
  return true
}

const KIND: Record<string, string> = {
  open_source: 'a vulnerable package',
  leaked_secret: 'a leaked secret',
  cloud: 'a cloud setting',
  iac: 'an infrastructure file',
  sast: 'risky code',
  surface_monitoring: 'something exposed on the live site',
  malware: 'a malicious package',
}

/** Subject and one plain line for the email. Sentences only, no em dashes (CONTENT-VOICE). */
export function alertCopy(event: AikidoEvent): { subject: string; line: string; dedupeKey: string } {
  const type = event.event_type ?? 'event'
  const sev = (event.payload?.severity ?? '').toLowerCase()
  const what = KIND[event.payload?.type ?? ''] ?? 'a security finding'
  const id = event.payload?.issue_id
  const key = `aikido:${type}:${id ?? toMs(event.created_at) ?? 'x'}`
  if (type === 'issue.open.created')
    return { subject: `Aikido found ${sev === 'critical' ? 'a critical' : 'a high'} issue: ${what}`, line: `Aikido opened a ${sev} finding for ${what}. Open the Aikido feed to see where it is and how to fix it.`, dedupeKey: key }
  if (type === 'issue.sla.breached')
    return { subject: `A ${sev} Aikido finding is past its fix time`, line: `A ${sev} finding for ${what} has been open longer than its fix time. Open the Aikido feed to pick it up.`, dedupeKey: key }
  if (type === 'ci.gate.failed')
    return { subject: 'Aikido blocked a pull request', line: 'Aikido failed a pull request check because it adds a security finding. Open the pull request to see which one.', dedupeKey: key }
  return { subject: 'Aikido saw an attack', line: 'Aikido reported an attack on a protected app. Open the Aikido firewall page to see what it blocked.', dedupeKey: key }
}

export const AIKIDO_FEED_URL = 'https://app.aikido.dev/queue'
