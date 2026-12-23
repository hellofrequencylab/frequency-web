// Durable async job queue — the "async lane" (ENGAGEMENT-ARCHITECTURE §5; ROADMAP
// P7.29). Enqueue side-effects (push/email fan-out, fraud scoring, leaderboard
// recompute) instead of running them inline where a provider outage would drop
// them. A cron drains the queue with retries + exponential backoff. Server-only.

import { createAdminClient } from '@/lib/supabase/admin'
import { TerminalQueueError } from '@/lib/queue/terminal-error'
import type { Database, Json } from '@/lib/database.types'
import { shouldHoldResourceReceipt } from '@/lib/crm/lead-magnet-resource-policy'
import { getSlo, meetsSlo } from '@/lib/observability/slos'

interface QueueJob {
  id: string
  kind: string
  payload: Record<string, unknown>
  attempts: number
  max_attempts: number
  /** Existing claim RPC returns the complete row, including legacy resource keys. */
  dedupe_key?: string | null
  /** When the job was first enqueued. claim_outbox_jobs already returns it (`returning q.*`);
   *  the retry policy needs it as the wall clock that bounds a deferral (see retryDelayFor). */
  created_at?: string | null
}

interface EmailJobContext { queueJobId: string; providerAcceptanceRequired?: boolean }
export type JobHandler = (payload: Record<string, unknown>, context?: EmailJobContext) => Promise<void>

// Positive list. Newly registered payment and workflow handlers remain cron-only.
const DELIVERY_KINDS = ['email', 'space-campaign-email', 'push', 'sms', 'inapp'] as const
function deliveryKind(kind: unknown): boolean {
  return DELIVERY_KINDS.some(allowed => allowed === kind)
}

// Server-only. Callers supply a single session-visible page of paid, cancelled bookings.
// Queue payloads and payment identifiers are never exposed to callers.
export async function bookingRefundStates(bookingIds: readonly string[]): Promise<Map<string,string>> {
  if (!bookingIds.length) return new Map()
  if (bookingIds.length > 25 || bookingIds.some(id => !id)) throw Error('Invalid booking history page')
  const keys = bookingIds.map(id => 'booking_refund:' + id)
  const { data, error } = await createAdminClient().from('notification_queue')
    .select('dedupe_key, status').eq('kind','booking_refund').in('dedupe_key', keys)
  if (error || !data) throw Error('Refund status unavailable')
  const states = new Map<string,string>()
  for (const row of data) {
    if (row.dedupe_key && keys.includes(row.dedupe_key)) states.set(row.dedupe_key,row.status)
  }
  return states
}

// Prevent a later automatic attempt after a definite mismatch on the
// interactive path. Never persist raw payment errors in the staff queue.
export async function holdPendingRefund(kind: 'commerce_order_refund' | 'booking_refund', key: string): Promise<void> {
  try {
    const { error } = await createAdminClient().from('notification_queue')
      .update({ status: 'failed', last_error: 'Check the original payment before retrying.', updated_at: new Date().toISOString() })
      .eq('kind', kind).eq('dedupe_key', key).eq('status', 'pending')
    if (error) throw Error()
  } catch {
    console.error('[commerce] Could not mark refund for review', { kind })
  }
}

export interface ProcessResult {
  processed: number
  done: number
  failed: number
  retried: number
  /** Jobs parked on the TIME axis (quota / rate limit) WITHOUT spending an attempt. Counted
   *  separately from `retried` so "we are waiting on a window" never reads as "we are failing". */
  deferred: number
}

const BACKOFF_BASE_MS = 60_000 // 1m → 2m → 4m → 8m …

/**
 * Terminal "dead-letter" state. A job lands here once it exhausts max_attempts;
 * it is never retried automatically. Operators recover dead-lettered jobs with
 * requeueDeadLettered() (e.g. after a provider outage) and watch the backlog
 * with countDeadLettered(). See ADR-043.
 */
export const DEAD_LETTER_STATUS = 'failed' as const

/** Pure retry policy: given the next attempt count, fail past the cap, else retry with exponential backoff. */
export function nextRetry(
  attempts: number,
  maxAttempts: number,
): { status: 'failed' | 'pending'; delayMs: number } {
  if (attempts >= maxAttempts) return { status: 'failed', delayMs: 0 }
  return { status: 'pending', delayMs: BACKOFF_BASE_MS * 2 ** (attempts - 1) }
}

// ── Classify the ERROR before you count the attempt (LIVE-091, ADR-043) ───────────────
//
// The attempt count is the wrong axis for a provider that rejects on a CLOCK. On 2026-07-17
// Resend answered every queued email with 429 daily_quota_exceeded. nextRetry never looked at
// the error, so all five attempts landed inside ~15 minutes against a quota that resets at
// midnight, and 359 emails dead-lettered in 1h43m: a 356-recipient campaign, plus two welcome
// emails and an event-claim invite that were never at fault. A quota is not a failure, it is a
// WAIT — the job is fine, the window is shut. So a quota or rate-limit error moves the job on
// the TIME axis and does NOT spend an attempt, while every other error keeps today's
// exponential-backoff-and-count policy byte for byte.

const DAY_MS = 86_400_000

/** Floor under any deferral: a Retry-After of 0, or a quota discovered one second before
 *  midnight, must not turn into a hot loop against the provider that just refused us. */
const MIN_DEFER_MS = 60_000

/** Ceiling on a delay the PROVIDER asked for. Retry-After is remote input; a wrong one must not
 *  park a welcome email for a month. A day is past every window we honour anyway. */
const MAX_DEFER_MS = DAY_MS

/** A plain rate limit (not a daily cap) clears in minutes, so wait minutes: long enough that five
 *  retries no longer fit inside a quarter of an hour, short enough to still be same-hour mail. */
const RATE_LIMIT_DELAY_MS = 15 * 60_000

/**
 * The bound on free deferrals. Not counting an attempt removes the very thing that used to stop a
 * retry loop, so each deferral class gets a WALL-CLOCK ceiling measured from the job's created_at —
 * the only clock the table already carries, so no new column and no migration. Past its ceiling the
 * same error falls back to the ordinary attempt-counting policy, which means a job whose "quota"
 * never clears still dead-letters onto the operator surface instead of retrying forever.
 *
 *   • A daily quota gets 72h: three full windows, so a Friday-evening cap survives the weekend,
 *     and at roughly one retry per window that is at most three free retries.
 *   • A generic rate limit gets 1h: at a 15-minute deferral, about four free retries. A provider
 *     still throttling us an hour later is not rate-limiting us, it is refusing us.
 */
const QUOTA_DEFER_MAX_AGE_MS = 72 * 60 * 60_000
const RATE_LIMIT_DEFER_MAX_AGE_MS = 60 * 60_000

/** What the drain decided to do with a failed job, and — the part nextRetry could not express —
 *  whether the attempt counts. `countsAsAttempt: false` is the deferral: same job, later clock. */
interface RetryDecision {
  status: 'failed' | 'pending'
  delayMs: number
  /** false ⇒ leave `attempts` untouched. The job did not fail, it was too early. */
  countsAsAttempt: boolean
  /** Why, for the log line and for the drain's lane logic. */
  reason: 'error' | 'rate_limit' | 'daily_quota'
}

/** Everything about an error a policy can read, flattened to one lowercase haystack. Providers
 *  throw wildly different shapes; ours arrives as `[email] send failed: {"statusCode":429,...}`
 *  (a JSON body stringified into an Error message), so the message alone is not enough. */
function errorText(err: unknown): string {
  const parts: string[] = []
  if (err instanceof Error) parts.push(err.message, err.name)
  else if (typeof err === 'string') parts.push(err)
  if (err && typeof err === 'object') {
    try {
      parts.push(JSON.stringify(err, Object.getOwnPropertyNames(err as object)))
    } catch {
      // A circular / unserializable error still classifies off its message.
    }
  }
  return parts.join(' ').toLowerCase()
}

/** The HTTP status, from a structured field if the thrower kept one, else from the serialized body. */
function statusCodeOf(err: unknown, text: string): number | null {
  if (err && typeof err === 'object') {
    for (const key of ['statusCode', 'status', 'httpStatus'] as const) {
      const v = (err as Record<string, unknown>)[key]
      if (typeof v === 'number' && v >= 100 && v < 600) return v
    }
  }
  const m = /"?(?:statuscode|status)"?\s*[:=]\s*"?(\d{3})/.exec(text)
  return m ? Number(m[1]) : null
}

/** A provider-stated Retry-After, in ms. Accepts the header (seconds or an HTTP date), a
 *  structured `retryAfter`, or the value serialized into the message. Bounded by the caller. */
function retryAfterMsOf(err: unknown, text: string, now: Date): number | null {
  const fromSeconds = (v: unknown): number | null => {
    const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
    return Number.isFinite(n) && n >= 0 ? n * 1000 : null
  }
  if (err && typeof err === 'object') {
    const o = err as Record<string, unknown>
    const direct = fromSeconds(o.retryAfter ?? o.retry_after)
    if (direct !== null) return direct
    const headers = o.headers as Record<string, unknown> | undefined
    const raw = headers?.['retry-after'] ?? headers?.['Retry-After']
    const secs = fromSeconds(raw)
    if (secs !== null) return secs
    if (typeof raw === 'string') {
      const at = Date.parse(raw)
      if (Number.isFinite(at)) return Math.max(0, at - now.getTime())
    }
  }
  const m = /retry[-_]?after"?\s*[:=]\s*"?(\d+)/.exec(text)
  return m ? Number(m[1]) * 1000 : null
}

/** Milliseconds until the next UTC midnight. A DAILY cap is stated in the provider's day, and UTC
 *  is the honest reading of "daily" when we do not know their reset timezone: worst case we wake a
 *  few hours late, never early into the same closed window. Exported for the test + the drain. */
export function msUntilNextUtcMidnight(now: Date): number {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0)
  return next - now.getTime()
}

/**
 * THE retry decision: how long to wait after `err`, and whether this counts as an attempt.
 * Pure and total — same inputs, same answer, no clock of its own (pass `now`).
 *
 * `attempts` is the count this failure WOULD take the job to; `ageMs` is how long the job has
 * existed (the bound on free deferrals, see above). Anything unrecognized is the old policy.
 */
export function retryDelayFor(
  err: unknown,
  ctx: { attempts: number; maxAttempts: number; ageMs: number; now?: Date },
): RetryDecision {
  const now = ctx.now ?? new Date()
  const text = errorText(err)
  const status = statusCodeOf(err, text)
  const askedMs = retryAfterMsOf(err, text, now)
  const clamp = (ms: number) => Math.min(Math.max(ms, MIN_DEFER_MS), MAX_DEFER_MS)

  // A DAILY cap: the window is a calendar day, so no amount of backing off inside the hour can
  // clear it. Wait past midnight, and do not charge the job for the provider's calendar.
  const dailyQuota =
    /daily_quota_exceeded/.test(text) ||
    (/daily/.test(text) && /(quota|sending limit|send limit)/.test(text))
  if (dailyQuota && ctx.ageMs < QUOTA_DEFER_MAX_AGE_MS) {
    // Honour Retry-After when the provider gave one (it knows its own reset), else next UTC midnight.
    return {
      status: 'pending',
      delayMs: clamp(askedMs ?? msUntilNextUtcMidnight(now)),
      countsAsAttempt: false,
      reason: 'daily_quota',
    }
  }

  // A generic throttle: real, but short. Back off well past the 1m base so five retries cannot all
  // land inside a quarter hour, and do not burn the attempt budget on a wait the provider imposed.
  const rateLimited = status === 429 || /rate[ _-]?limit/.test(text) || /too many requests/.test(text)
  if (rateLimited && ctx.ageMs < RATE_LIMIT_DEFER_MAX_AGE_MS) {
    return {
      status: 'pending',
      delayMs: clamp(askedMs ?? RATE_LIMIT_DELAY_MS),
      countsAsAttempt: false,
      reason: 'rate_limit',
    }
  }

  // Everything else — including a "quota" that outlived its ceiling, which is no longer a window
  // we are waiting on but a failure we should surface. Unchanged policy, unchanged dead-letter.
  return { ...nextRetry(ctx.attempts, ctx.maxAttempts), countsAsAttempt: true, reason: 'error' }
}

// ── The bulk share of a daily send limit (EMAIL-060) ─────────────────────────────────────
//
// The lane trip above only fires AFTER the provider refuses. On 2026-11-17 and 2026-11-18 the
// Founding Member campaign drained ~200 at the UTC day's start, which was the whole Resend daily
// quota; the transactional mail after it (event reminders, the Vera brief, a Message Member send)
// was ACCEPTED by the API and then failed asynchronously with `reached_daily_quota`, so the queue
// marked it done and nobody got it. A refusal never came back, so the trip never fired.
// The fix is to stop bulk BEFORE the quota: when EMAIL_DAILY_SEND_LIMIT is set, bulk may spend at
// most the limit minus a reserve each UTC day, and the reserve is left for one-to-one mail.

/** The reserve kept for transactional mail: a quarter of the limit, never fewer than 20 sends. */
export const TRANSACTIONAL_RESERVE_SHARE = 0.25
export const TRANSACTIONAL_RESERVE_MIN = 20

/** How many bulk sends a UTC day may spend under `dailyLimit`, or null when no limit is set
 *  (unknown limit = the old behaviour, gated only by the provider's own refusal). Pure. */
export function bulkDailyBudget(dailyLimit: number | null): number | null {
  if (!dailyLimit || !Number.isFinite(dailyLimit) || dailyLimit <= 0) return null
  const reserve = Math.max(TRANSACTIONAL_RESERVE_MIN, Math.ceil(dailyLimit * TRANSACTIONAL_RESERVE_SHARE))
  return Math.max(0, Math.floor(dailyLimit) - reserve)
}

/** A bulk-lane job that becomes an email to the provider (the only kinds the daily limit counts). */
function isBulkEmail(job: Pick<QueueJob, 'kind' | 'payload'>): boolean {
  return (job.kind === 'email' || job.kind === 'space-campaign-email') && laneFor(job.payload) === 'bulk'
}

function configuredDailyLimit(): number | null {
  const n = Number.parseInt((process.env.EMAIL_DAILY_SEND_LIMIT ?? '').trim(), 10)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Bulk email jobs the drain finished since the current UTC midnight (the provider's day). */
async function bulkSentToday(client: ReturnType<typeof db>, now: Date): Promise<number> {
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString()
  const { count, error } = await client
    .from('notification_queue')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'done')
    .eq(`payload->>${LANE_KEY}`, 'bulk')
    .gte('updated_at', since)
  // Fail closed for bulk: an unreadable count must not let a campaign spend the reserve.
  if (error) {
    console.error(`[outbox] bulk daily count failed, holding bulk this drain: ${error.message}`)
    return Number.POSITIVE_INFINITY
  }
  return count ?? 0
}

// ── Lanes: a campaign must never spend the quota a welcome email is waiting for ───────
//
// Bulk = a fan-out to a list (a campaign, a drip). Valuable, but nobody is sitting at an inbox
// waiting for it. Transactional = one message one person is waiting for right now (a welcome, an
// invite, a booking confirmation). On 2026-07-17 both shared one undifferentiated queue, so a
// 356-recipient campaign reached the daily cap first and two welcomes died behind it.

export type JobLane = 'transactional' | 'bulk'

/** Where the lane rides. `notification_queue` has no lane column and this change adds no migration,
 *  so the lane lives in the payload jsonb the table already stores. Underscore-prefixed so it can
 *  never collide with a handler's own field (handlers read named fields; an extra key is inert). */
export const LANE_KEY = '__lane'

/** Transactional unless the job says otherwise. The asymmetry is deliberate: a bulk job misread as
 *  transactional would re-create the starvation this exists to stop, while a transactional job
 *  misread as bulk only loses priority. Pure, so the drain and the tests agree. */
export function laneFor(payload: Record<string, unknown> | null | undefined): JobLane {
  if (!payload || typeof payload !== 'object') return 'transactional'
  if (payload[LANE_KEY] === 'bulk') return 'bulk'
  // Belt and braces for rows queued before the lane existed: the campaign fan-out has always
  // stamped a campaign_id tag for Resend attribution (lib/email-studio/send.ts), so the 356 rows
  // from the incident, and anything already in flight at deploy, still classify correctly.
  const tags = payload.tags
  if (Array.isArray(tags) && tags.some((t) => (t as { name?: unknown } | null)?.name === 'campaign_id')) {
    return 'bulk'
  }
  return 'transactional'
}

/**
 * How fast a bulk fan-out is allowed to become DUE, in jobs per minute.
 *
 * The claim (claim_outbox_jobs) is `order by run_after asc` and lane-blind, so the only way to keep
 * a campaign from sitting in front of a welcome is to stop the campaign from being due all at once.
 * The drain (/api/cron/process-queue) runs every 2 minutes and works for up to ~100 s of each run,
 * claiming 25 at a time (processQueueFor below). One send to the provider takes ~0.3-0.5 s, so it
 * clears roughly 150-200 jobs a minute against the provider's default 2 requests a second. Letting bulk
 * become due at 90/min stays under that, so the bulk backlog always drains and a transactional job
 * enqueued now is claimed on the next drain (≤2 min) instead of queueing behind older-due campaign
 * rows. A 10,000 recipient campaign spreads over ~110 minutes; the 356 recipient one that started this
 * (LIVE-091) over ~4. It used to be 10/min, which made 10,000 a 17 hour send.
 */
export const BULK_DUE_RATE_PER_MIN = 90

/** run_after for the Nth job of a bulk fan-out, dripping BULK_DUE_RATE_PER_MIN per minute. Pure. */
export function bulkRunAfter(index: number, startedAt: Date = new Date()): Date {
  const minute = Math.floor(Math.max(0, index) / BULK_DUE_RATE_PER_MIN)
  return new Date(startedAt.getTime() + minute * 60_000)
}

/** The provider ledger is available only for an actual claimed email job. Never accept a
 * replacement job ID from argument data; the SQL transaction repeats this check under lock. */
export async function claimedEmailProviderRpc(
  queueJobId: string,
  name: 'read_accepted_email_provider_attempt' | 'prepare_email_provider_attempt' | 'settle_email_provider_attempt',
  args: Record<string, unknown>,
): Promise<{ data: unknown; error: { code?: string; message?: string } | null }> {
  if (!['read_accepted_email_provider_attempt', 'prepare_email_provider_attempt', 'settle_email_provider_attempt'].includes(name)) {
    throw new TerminalQueueError('Unknown email provider ledger operation')
  }
  const client = createAdminClient()
  if (name === 'settle_email_provider_attempt') {
    // Provider acceptance can arrive after a lease/status change or queue cleanup. Never erase
    // that authoritative result; SQL fences non-acceptance outcomes using the attempt nonce.
    const { data: attempt, error } = await client.from('email_provider_attempts').select('queue_job_id')
      .eq('queue_job_id', queueJobId).maybeSingle()
    if (error) throw new Error('Email attempt lookup unavailable')
    if (!attempt) throw new TerminalQueueError('Provider settlement requires an existing attempt')
  } else {
    const { data: job, error } = await client.from('notification_queue').select('id,kind,status')
      .eq('id', queueJobId).eq('status', 'processing').in('kind', ['email', 'space-campaign-email']).maybeSingle()
    if (error) throw new Error('Claimed email job lookup unavailable')
    if (!job) throw new TerminalQueueError('Provider ledger requires a claimed email job')
  }
  const rpcClient = client as unknown as { rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: { code?: string; message?: string } | null }> }
  return rpcClient.rpc(name, { ...args, p_queue_job_id: queueJobId })
}

function db() {
  return createAdminClient()
}

/** Postgres unique_violation. The only code enqueue reads: it is what a repeated dedupeKey raises. */
const UNIQUE_VIOLATION = '23505'

/** Enqueue a job. `runAfter` delays first execution; `maxAttempts` defaults to 5; `lane` marks a
 *  fan-out as bulk so it can never take the quota a transactional message is waiting for.
 *
 *  `dedupeKey` (scan two L2-02, migration 20270345000700) makes the enqueue idempotent: the key is
 *  unique on notification_queue where set, so a second enqueue carrying the same key does not land
 *  and resolves `{ enqueued: false }` instead of throwing. Callers that send once per period pass a
 *  key naming the period (`weekly-digest:<profile_id>:<ISO week>`) so a re-fired or retried run
 *  cannot double-send. Keyless calls behave exactly as before and always report `enqueued: true`. */
export async function enqueue(
  kind: string,
  payload: Record<string, unknown>,
  opts?: { runAfter?: Date; maxAttempts?: number; lane?: JobLane; dedupeKey?: string },
): Promise<{ enqueued: boolean }> {
  // Callers treat enqueue as durable (the whole point of the outbox is that a
  // provider outage can't drop the side-effect). supabase-js returns { error }
  // rather than throwing, so an unchecked failure would silently lose the job with
  // no log, no retry, no dead-letter. Throw so the caller sees the failure.
  const row = {
    kind,
    // The lane rides in the payload (no lane column, no migration). Only stamped for bulk:
    // transactional is the default everywhere, so an unstamped row reads correctly.
    payload: (opts?.lane === 'bulk' ? { ...payload, [LANE_KEY]: 'bulk' } : payload) as Json,
    run_after: (opts?.runAfter ?? new Date()).toISOString(),
    max_attempts: opts?.maxAttempts ?? 5,
    // Only stamped when given, so a keyless row is byte-identical to what it was before the
    // column existed. dedupe_key is not in the generated types yet (regenerate after applying
    // 20270345000700), hence the cast through the table's Insert type (ADR-246 convention).
    ...(opts?.dedupeKey ? { dedupe_key: opts.dedupeKey } : {}),
  } as unknown as Database['public']['Tables']['notification_queue']['Insert']
  const { error } = await db().from('notification_queue').insert(row)
  if (error) {
    // A repeated key is the idempotency working, not a failure: the earlier row is the send.
    if (opts?.dedupeKey && error.code === UNIQUE_VIOLATION) return { enqueued: false }
    throw new Error(`enqueue(${kind}) failed: ${error.message}`)
  }
  return { enqueued: true }
}

/** One job in an `enqueueMany` batch. */
interface EnqueueManyItem {
  payload: Record<string, unknown>
  runAfter?: Date
  dedupeKey?: string
}

/**
 * Enqueue many jobs of one kind in ONE insert (a campaign fan-out of 10,000 is a hundred round trips,
 * not ten thousand). Same row shape as `enqueue`. Returns how many rows are now in the queue for this
 * call's keys: a repeated dedupe key means an earlier attempt already queued that recipient, which
 * is the idempotency working, so it counts as queued and is never inserted twice.
 *
 * A batch that hits a unique violation (an earlier, interrupted run queued part of it) falls back to
 * one insert per row, where `enqueue` already treats the violation as success. Any other error throws,
 * like `enqueue`: the caller must not believe a job is durable when it is not.
 */
export async function enqueueMany(
  kind: string,
  items: EnqueueManyItem[],
  opts?: { lane?: JobLane; maxAttempts?: number },
): Promise<{ enqueued: number; duplicates: number }> {
  if (items.length === 0) return { enqueued: 0, duplicates: 0 }
  const now = new Date()
  const rows = items.map((item) => ({
    kind,
    payload: (opts?.lane === 'bulk' ? { ...item.payload, [LANE_KEY]: 'bulk' } : item.payload) as Json,
    run_after: (item.runAfter ?? now).toISOString(),
    max_attempts: opts?.maxAttempts ?? 5,
    ...(item.dedupeKey ? { dedupe_key: item.dedupeKey } : {}),
  })) as unknown as Database['public']['Tables']['notification_queue']['Insert'][]
  const { error } = await db().from('notification_queue').insert(rows)
  if (!error) return { enqueued: items.length, duplicates: 0 }
  if (error.code !== UNIQUE_VIOLATION) throw new Error(`enqueueMany(${kind}) failed: ${error.message}`)
  let enqueued = 0
  let duplicates = 0
  for (const item of items) {
    const r = await enqueue(kind, item.payload, { runAfter: item.runAfter, lane: opts?.lane, maxAttempts: opts?.maxAttempts, dedupeKey: item.dedupeKey })
    if (r.enqueued) enqueued++
    else duplicates++
  }
  return { enqueued, duplicates }
}

/**
 * Drain for a time budget instead of one batch: claim and run `batch` jobs at a time until the queue
 * is empty or `exhausted()` says the cron's clock is spent. One batch of 25 per 2-minute run capped
 * the whole platform at ~12 emails a minute (a 10,000 recipient campaign would have taken 13 hours);
 * a ~100 s budget clears a few hundred a run. Every batch is the same atomic claim as before, so
 * overlapping drains still never take the same job. Sequential on purpose: the provider's default
 * rate limit is 2 requests a second and a 429 is parked without spending an attempt.
 */
export async function processQueueFor(
  handlers: Record<string, JobHandler>,
  opts: { batch: number; exhausted: () => boolean },
): Promise<ProcessResult> {
  const total: ProcessResult = { processed: 0, done: 0, failed: 0, retried: 0, deferred: 0 }
  do {
    const r = await processQueue(handlers, opts.batch)
    total.processed += r.processed
    total.done += r.done
    total.failed += r.failed
    total.retried += r.retried
    total.deferred += r.deferred
    // A short batch means nothing else is due right now; a deferred-only batch means the provider
    // is closed to us (quota / rate limit), and asking again this run only burns requests.
    if (r.processed < opts.batch || (r.deferred > 0 && r.done === 0)) break
  } while (!opts.exhausted())
  return total
}

/**
 * Claim due jobs, run their handler, and mark done / failed / retried (with
 * exponential backoff). Unknown kinds fail the job. Returns counts.
 *
 * The claim is atomic: claim_outbox_jobs (UPDATE ... FOR UPDATE SKIP LOCKED) flips each
 * due job to 'processing' so overlapping drains (cron overlap, or a manual "send now"
 * racing the cron) never process the same job twice -> no double-send. The terminal
 * updates below move the row out of 'processing' (done, or back to pending/failed on
 * handler error). Jobs stranded in 'processing' by a crashed drain self-heal: the RPC
 * reclaims any 'processing' row older than 5 min on a later drain.
 *
 * Two rules protect the batch from the 2026-07-17 failure (LIVE-091):
 *   • Transactional jobs run FIRST within a claimed batch, so if the account has one send left
 *     in its quota it is spent on the welcome email, not on recipient 212 of a campaign.
 *   • The first quota refusal TRIPS THE LANE: every remaining bulk job in the batch is parked
 *     past the window without calling the provider and without spending an attempt. That is
 *     what turns "356 jobs each burn five attempts against a dead quota" into "one job finds
 *     the closed window, the rest wait for it to open".
 */
export async function processQueue(
  handlers: Record<string, JobHandler>,
  limit = 25,
  scope: 'all' | 'delivery' = 'all',
): Promise<ProcessResult> {
  const client = db()
  const persistStatus = async (id: string, patch: Database['public']['Tables']['notification_queue']['Update']): Promise<void> => {
    const { error } = await client.from('notification_queue').update(patch).eq('id', id)
    if (error) throw new Error(`[outbox] failed to persist ${patch.status} for job ${id}: ${error.message}`)
  }

  // Atomic claim: flip up to `limit` due jobs to 'processing' under FOR UPDATE SKIP LOCKED so
  // two overlapping drains never grab the same job -> no double-send (also reclaims jobs stranded
  // in 'processing' by a crashed drain). Not in the generated types yet, so call it through the
  // untyped rpc surface (repo convention for not-yet-typed DB objects).
  const { data: jobs, error: claimError } = await (client as unknown as {
    rpc: (
      fn: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: QueueJob[] | null; error: { message: string } | null }>
  }).rpc(scope === 'delivery' ? 'claim_delivery_jobs' : 'claim_outbox_jobs', { _limit: limit })

  // A failed claim is not an empty queue — surface it instead of silently
  // reporting "0 processed" while the backlog grows unworked.
  if (claimError) {
    console.error(`[outbox] claim RPC failed: ${claimError.message}`)
    throw new Error(`[outbox] claim RPC failed: ${claimError.message}`)
  }

  const claimed = (jobs ?? []) as QueueJob[]
  if (scope === 'delivery' && claimed.some(job => !deliveryKind(job.kind))) {
    throw new Error('Delivery claim returned an unrelated job. Stopping before dispatch.')
  }
  // Transactional first, bulk after, original order preserved inside each lane (the claim already
  // sorted by run_after, and this must not reshuffle a lane's own fairness).
  const list = [
    ...claimed.filter((j) => laneFor(j.payload) === 'transactional'),
    ...claimed.filter((j) => laneFor(j.payload) !== 'transactional'),
  ]
  let done = 0
  let failed = 0
  let retried = 0
  let deferred = 0

  // Set the moment this drain learns the account's send quota is spent. A quota is account-wide, so
  // every later bulk job in this batch is already answered: park it, do not ask again. Transactional
  // jobs still ask — they are few, a quota can lift between two calls, and a welcome email is worth
  // one refused request. Either way the refusal costs them nothing: it spends no attempt.
  let quotaClosedForMs: number | null = null

  // EMAIL-060: the bulk share of the day's send limit. Read once per batch, only when a limit is set
  // and the batch holds bulk email, then counted forward locally as bulk jobs finish.
  const bulkBudget = bulkDailyBudget(configuredDailyLimit())
  let bulkSpent = 0
  if (bulkBudget !== null && list.some((j) => isBulkEmail(j))) {
    bulkSpent = await bulkSentToday(client, new Date())
  }

  for (const job of list) {
    const attempts = job.attempts + 1
    const lane = laneFor(job.payload)
    const createdMs = job.created_at ? Date.parse(job.created_at) : NaN
    const ageMs = Number.isFinite(createdMs) ? Math.max(0, Date.now() - createdMs) : 0

    // A dark resource rollout parks only its canonical email family. Use the existing pending
    // deferral shape: release the claim, preserve attempts, and never acknowledge a held send.
    if (shouldHoldResourceReceipt(job)) {
      await persistStatus(job.id, {
        status: 'pending',
        run_after: new Date(Date.now() + 3_600_000).toISOString(),
        last_error: '[outbox] deferred: requested-resource email rollout is off',
        updated_at: new Date().toISOString(),
      })
      deferred++
      continue
    }

    // The lane trip: a bulk job behind a known-closed quota never touches the provider. It keeps
    // its attempts, keeps its place, and comes back when the window does.
    if (quotaClosedForMs !== null && lane === 'bulk') {
      await persistStatus(job.id, {
        status: 'pending',
        run_after: new Date(Date.now() + quotaClosedForMs).toISOString(),
        last_error: '[outbox] deferred: send quota closed earlier in this drain',
        updated_at: new Date().toISOString(),
      })
      deferred++
      continue
    }

    // EMAIL-060: the bulk share is spent for this UTC day. Park the job until midnight, unspent, so the
    // reserve stays free for the welcome, the reminder and the reply someone is waiting on.
    if (bulkBudget !== null && isBulkEmail(job) && bulkSpent >= bulkBudget) {
      await persistStatus(job.id, {
        status: 'pending',
        run_after: new Date(Date.now() + msUntilNextUtcMidnight(new Date())).toISOString(),
        last_error: '[outbox] deferred: the bulk share of the daily send limit is spent; the rest is kept for one-to-one mail',
        updated_at: new Date().toISOString(),
      })
      deferred++
      continue
    }

    try {
      const handler = handlers[job.kind]
      if (!handler) throw new Error(`no handler for kind '${job.kind}'`)
      if (job.kind === 'email' || job.kind === 'space-campaign-email') {
        await handler(job.payload, Object.freeze({ queueJobId: job.id, ...(job.payload.__providerAcceptanceRequired === true ? { providerAcceptanceRequired: true } : {}) }))
      } else await handler(job.payload)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      // Ask the ERROR, not just the counter. A closed window is a wait, not a failure.
      const retry = err instanceof TerminalQueueError
        ? { status: 'failed' as const, delayMs: 0, countsAsAttempt: true, reason: 'error' as const }
        : retryDelayFor(err, { attempts, maxAttempts: job.max_attempts, ageMs })
      if (retry.reason === 'daily_quota') quotaClosedForMs = retry.delayMs

      if (retry.status === 'failed') {
        // Dead-letter: exhausted all attempts. Log loudly — this is a dropped
        // side-effect (e.g. an email Resend never accepted) that no longer
        // retries on its own and needs operator attention (ADR-043).
        console.error(
          `[outbox] dead-lettered job ${job.id} kind=${job.kind} after ${attempts} attempts: ${msg}`,
        )
        await persistStatus(job.id, { status: DEAD_LETTER_STATUS, attempts, last_error: msg, updated_at: new Date().toISOString() })
        failed++
      } else if (!retry.countsAsAttempt) {
        // Deferral: the provider told us WHEN, not no. Leave `attempts` alone — writing it here is
        // precisely how five retries against a daily cap dead-lettered 359 emails inside two hours.
        console.warn(
          `[outbox] deferring job ${job.id} kind=${job.kind} lane=${lane} (${retry.reason}) by ${retry.delayMs}ms, attempt ${job.attempts}/${job.max_attempts} unspent: ${msg}`,
        )
        await persistStatus(job.id, {
          status: 'pending',
          last_error: msg,
          run_after: new Date(Date.now() + retry.delayMs).toISOString(),
          updated_at: new Date().toISOString(),
        })
        deferred++
      } else {
        console.warn(
          `[outbox] retrying job ${job.id} kind=${job.kind} attempt ${attempts}/${job.max_attempts} in ${retry.delayMs}ms: ${msg}`,
        )
        await persistStatus(job.id, {
          status: 'pending',
          attempts,
          last_error: msg,
          run_after: new Date(Date.now() + retry.delayMs).toISOString(),
          updated_at: new Date().toISOString(),
        })
        retried++
      }
      continue
    }
    // A failed acknowledgement is a drain/storage failure, not a handler failure. Surface it
    // without scheduling a handler that already completed. The existing stale-claim recovery applies.
    await persistStatus(job.id, { status: 'done', attempts, last_error: null, updated_at: new Date().toISOString() })
    done++
    if (isBulkEmail(job)) bulkSpent++
  }

  return { processed: list.length, done, failed, retried, deferred }
}

/** A dead-lettered job, as the operator DLQ surface shows it. */
interface DeadLetteredJob {
  id: string
  kind: string
  attempts: number
  maxAttempts: number
  lastError: string | null
  updatedAt: string
}

/** Group of dead-letters per kind — the at-a-glance health summary. */
interface DeadLetterSummary {
  kind: string
  count: number
}

/**
 * The most recent dead-lettered jobs (newest first), for the operator recovery view.
 * Read-only; recovery happens through requeueDeadLettered (gated in the server action).
 */
export async function listDeadLettered(limit = 100): Promise<DeadLetteredJob[]> {
  const { data, error } = await db()
    .from('notification_queue')
    .select('id, kind, attempts, max_attempts, last_error, updated_at')
    .eq('status', DEAD_LETTER_STATUS)
    .in('kind', DELIVERY_KINDS)
    .order('updated_at', { ascending: false })
    .limit(limit)
  if (error) {
    console.error(`[outbox] listDeadLettered failed: ${error.message}`)
    return []
  }
  return (data ?? []).map((r) => ({
    id: r.id as string,
    kind: r.kind as string,
    attempts: (r.attempts as number) ?? 0,
    maxAttempts: (r.max_attempts as number) ?? 0,
    lastError: (r.last_error as string | null) ?? null,
    updatedAt: r.updated_at as string,
  }))
}

/** Dead-letter counts grouped by job kind — the summary row on the health surface. */
export async function summarizeDeadLettered(): Promise<DeadLetterSummary[]> {
  const { data, error } = await db()
    .from('notification_queue')
    .select('kind')
    .eq('status', DEAD_LETTER_STATUS)
    .in('kind', DELIVERY_KINDS)
  if (error) {
    console.error(`[outbox] summarizeDeadLettered failed: ${error.message}`)
    return []
  }
  const counts = new Map<string, number>()
  for (const r of data ?? []) {
    const k = r.kind as string
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([kind, count]) => ({ kind, count }))
    .sort((a, b) => b.count - a.count)
}

/** Count pending (not-yet-drained) jobs — the live backlog signal beside the DLQ. */
export async function countPending(): Promise<number> {
  const { count, error } = await db()
    .from('notification_queue')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'pending')
  if (error) {
    console.error(`[outbox] countPending failed: ${error.message}`)
    return 0
  }
  return count ?? 0
}

/** Count dead-lettered jobs (optionally for one kind) — a health/alerting signal. */
export async function countDeadLettered(kind?: string): Promise<number> {
  let query = db()
    .from('notification_queue')
    .select('id', { count: 'exact', head: true })
    .eq('status', DEAD_LETTER_STATUS)
  if (kind) query = query.eq('kind', kind)
  const { count, error } = await query
  if (error) {
    console.error(`[outbox] countDeadLettered failed: ${error.message}`)
    return 0
  }
  return count ?? 0
}

// ── Queue health: the three numbers that reach a pager (LIVE-547, ADR-1571) ───────────────────
//
// countPending and countDeadLettered above had one reader, an admin widget a person has to open,
// and the queue-lag SLO in lib/observability/slos.ts (10 min, onBreach: page) was computed nowhere:
// the only created_at read in this file was the retry ceiling. The 359 dead-letters of the 2026-07-17
// campaign were found by a person, hours later. This reader is asked after every drain by
// app/api/cron/process-queue, which logs the numbers and, on a breach, reports on the two paths that
// already page (Sentry, tagged by job, and the heartbeat /fail ping through the wrapper).

/** The SLO this reader is measured against. The target lives in slos.ts, never here. */
export const QUEUE_LAG_SLO_ID = 'freshness.queue-lag'

export interface QueueHealth {
  /** Jobs still waiting to be drained, due or not. */
  pending: number
  /** Jobs in the terminal dead-letter state; each one needs an operator to requeue or discard it. */
  deadLettered: number
  /** Minutes the oldest DUE pending job has waited past its run_after: how far the worker is behind.
   *  0 when nothing is due. This, not created_at age, is what the lag SLO is compared against: a job
   *  parked by backoff or by a closed quota is waiting by design, and paging on it every two minutes
   *  for the hours a daily quota takes to reset is the alert fatigue LIVE-091 exists to avoid. */
  lagMin: number
  /** Minutes since that same due job was first enqueued, its backoff history included. null when
   *  nothing is due. Reported beside the lag so the log says how old the backlog really is. */
  oldestDueAgeMin: number | null
  /** false when any of the three reads failed. An unmeasured queue is not a healthy one. */
  measured: boolean
}

const minutesBetween = (fromIso: string | null | undefined, now: Date): number | null => {
  const ms = fromIso ? Date.parse(fromIso) : NaN
  if (!Number.isFinite(ms)) return null
  return Math.max(0, Math.round((now.getTime() - ms) / 60_000))
}

/**
 * Read the queue's health: dead-letter count, pending count, and the lag of the oldest due job.
 * Three reads on the service role, in parallel. Never throws: a failed read logs and leaves
 * `measured: false`, so the drain that asked can still return what it processed.
 */
export async function queueHealth(now: Date = new Date(), deliveryOnly = false): Promise<QueueHealth> {
  const health: QueueHealth = { pending: 0, deadLettered: 0, lagMin: 0, oldestDueAgeMin: null, measured: true }
  try {
    const client = db()
    const scope = <T extends { in: (column: 'kind', values: typeof DELIVERY_KINDS) => unknown }>(query: T) =>
      deliveryOnly ? query.in('kind', DELIVERY_KINDS) as T : query
    const [pendingRes, deadRes, oldestRes] = await Promise.all([
      scope(client.from('notification_queue').select('id', { count: 'exact', head: true })).eq('status', 'pending'),
      scope(client.from('notification_queue').select('id', { count: 'exact', head: true }))
        .eq('status', DEAD_LETTER_STATUS),
      // The oldest job the drain OWES: pending and already due. Ordered by run_after so the lag is the
      // time since the worker should have picked it up, not the time since it was enqueued.
      scope(client.from('notification_queue').select('created_at, run_after'))
        .eq('status', 'pending')
        .lte('run_after', now.toISOString())
        .order('run_after', { ascending: true })
        .limit(1)
        .maybeSingle(),
    ])
    for (const [name, res] of [['pending', pendingRes], ['deadLettered', deadRes], ['oldest due', oldestRes]] as const) {
      if (res.error) {
        console.error(`[outbox] queueHealth ${name} read failed: ${res.error.message}`)
        health.measured = false
      }
    }
    health.pending = pendingRes.count ?? 0
    health.deadLettered = deadRes.count ?? 0
    const oldest = oldestRes.data as { created_at?: string | null; run_after?: string | null } | null
    if (oldest) {
      health.lagMin = minutesBetween(oldest.run_after, now) ?? 0
      health.oldestDueAgeMin = minutesBetween(oldest.created_at, now)
    }
  } catch (err) {
    console.error(`[outbox] queueHealth failed: ${err instanceof Error ? err.message : String(err)}`)
    health.measured = false
  }
  return health
}

/**
 * Why a health reading breaches, in stable words, or an empty list when it is clean. Pure. The words
 * are stable on purpose: they become the Sentry fingerprint and the heartbeat header, so a breach that
 * lasts an hour is one issue, not thirty. The lag threshold is READ from slos.ts (`getSlo`), never a
 * second literal, so the code and the published SLO cannot disagree; an SLO that has gone missing is
 * itself a breach, because a deleted target would otherwise silently stop paging.
 */
export function queueHealthBreaches(health: QueueHealth): string[] {
  const out: string[] = []
  if (!health.measured) out.push('queue health could not be read')
  if (health.deadLettered > 0) out.push('dead-letters above zero')
  const slo = getSlo(QUEUE_LAG_SLO_ID)
  if (!slo) out.push(`${QUEUE_LAG_SLO_ID} is not declared in lib/observability/slos.ts`)
  else if (!meetsSlo(slo, health.lagMin)) out.push(`queue lag over the ${slo.target} ${slo.unit} SLO`)
  return out
}

/**
 * Reset dead-lettered jobs back to pending so the next drain retries them.
 * Use after a resolved provider outage to recover side-effects that exhausted
 * their attempts while the provider was down. Returns the number revived.
 */
export async function requeueDeadLettered(
  opts?: { kind?: string; limit?: number },
): Promise<number> {
  if (opts?.kind !== undefined && !deliveryKind(opts.kind)) throw new Error('Only delivery jobs can be managed here.')
  const client = db()
  let select = client
    .from('notification_queue')
    .select('id')
    .eq('status', DEAD_LETTER_STATUS)
  select = select.in('kind', opts?.kind ? [opts.kind] : DELIVERY_KINDS)
  select = select.order('updated_at', { ascending: true }).limit(opts?.limit ?? 100)

  const { data: rows, error: selErr } = await select
  if (selErr) {
    console.error(`[outbox] requeueDeadLettered select failed: ${selErr.message}`)
    return 0
  }
  const ids = (rows ?? []).map((r) => (r as { id: string }).id)
  if (ids.length === 0) return 0

  const { data: changed, error: updErr } = await client
    .from('notification_queue')
    .update({
      status: 'pending',
      attempts: 0,
      last_error: null,
      run_after: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .in('id', ids)
    .eq('status', DEAD_LETTER_STATUS)
    .in('kind', opts?.kind ? [opts.kind] : DELIVERY_KINDS)
    .select('id')
  if (updErr) {
    console.error(`[outbox] requeueDeadLettered update failed: ${updErr.message}`)
    return 0
  }
  // Log the count only, never the caller-supplied `kind` (a client-reachable value → log-injection
  // sink, CodeQL). The scoped kind is already reflected in the returned count + the deliverability UI.
  console.warn(`[outbox] requeued ${changed?.length ?? 0} dead-lettered job(s)`)
  return changed?.length ?? 0
}

/** A terminal status for a dead-letter an operator has consciously abandoned. Distinct from 'failed'
 *  (the recoverable dead-letter) so a poison job stops re-dead-lettering forever: requeueDeadLettered
 *  resets attempts=0, so a permanently-bad payload would loop failed → requeued → failed. Discarding it
 *  moves it OUT of the dead-letter view (which filters status='failed') and out of the drain (which only
 *  claims 'pending'), while keeping the row + last_error for the record instead of deleting it. */
export const DISCARDED_STATUS = 'discarded' as const

/**
 * Discard dead-lettered jobs (mark terminal). For a poison job that will never succeed on retry (a
 * malformed payload, a deleted recipient) so it stops cluttering the recovery queue. Gated in the
 * server action, exactly like requeueDeadLettered. Returns the number discarded.
 */
export async function discardDeadLettered(opts?: { kind?: string; limit?: number }): Promise<number> {
  if (opts?.kind !== undefined && !deliveryKind(opts.kind)) throw new Error('Only delivery jobs can be managed here.')
  const client = db()
  let select = client.from('notification_queue').select('id').eq('status', DEAD_LETTER_STATUS)
  select = select.in('kind', opts?.kind ? [opts.kind] : DELIVERY_KINDS)
  select = select.order('updated_at', { ascending: true }).limit(opts?.limit ?? 500)

  const { data: rows, error: selErr } = await select
  if (selErr) {
    console.error(`[outbox] discardDeadLettered select failed: ${selErr.message}`)
    return 0
  }
  const ids = (rows ?? []).map((r) => (r as { id: string }).id)
  if (ids.length === 0) return 0

  const { data: changed, error: updErr } = await client
    .from('notification_queue')
    .update({ status: DISCARDED_STATUS, updated_at: new Date().toISOString() })
    .in('id', ids)
    .eq('status', DEAD_LETTER_STATUS)
    .in('kind', opts?.kind ? [opts.kind] : DELIVERY_KINDS)
    .select('id')
  if (updErr) {
    console.error(`[outbox] discardDeadLettered update failed: ${updErr.message}`)
    return 0
  }
  // Count only, never the caller-supplied `kind` (log-injection sink, CodeQL).
  console.warn(`[outbox] discarded ${changed?.length ?? 0} dead-lettered job(s)`)
  return changed?.length ?? 0
}
