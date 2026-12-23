// Service-level objectives as code (H0-8 · docs/SLOs.md, docs/OBSERVABILITY-BASELINES.md §4).
//
// The SLO targets in OBSERVABILITY-BASELINES.md §4 are prose: a human reads the
// table and decides whether a deploy is within budget. This module makes the same
// contract MACHINE-READABLE so the targets stop drifting from the doc and can be
// consumed by code — a status/health endpoint, the cron heartbeat monitor, a CI
// check, or a dashboard — without re-typing a number that then rots.
//
// PURE DATA + PURE FUNCTIONS. This module holds no I/O, reads no env var, no secret,
// no DB. It is the single source of truth for "what good looks like"; deciding
// whether a live measurement meets an SLO is the caller's job, using the helpers
// here. Importing it has zero side effects.
//
// Authority order (unchanged): running code + supabase/migrations/ > the docs > Notion.
// docs/SLOs.md is the prose companion to this module; when they disagree, this code
// (being executable) is the one that gets checked against — keep the doc in step.

/** How a breached SLO is handled (OBSERVABILITY-BASELINES.md §4b). */
type SloAction =
  | 'page' // wired signal + a human is expected to respond immediately
  | 'track' // drift is reviewed; a sustained breach opens an investigation

/** The kind of objective, so consumers can group/format them sensibly. */
type SloKind = 'availability' | 'latency' | 'error-rate' | 'freshness'

export type Slo = {
  /** Stable identifier, dot-namespaced like log events (e.g. `latency.read-hot-paths`). */
  id: string
  /** Human label matching the OBSERVABILITY-BASELINES §4 row. */
  label: string
  kind: SloKind
  /** The target as a number, paired with `unit` (e.g. 99.9 + '%', 800 + 'ms'). */
  target: number
  /** Unit for `target`: '%' for ratios, 'ms' for latency, 'min' for lag. */
  unit: '%' | 'ms' | 'min'
  /**
   * Whether a measurement that is *higher* than target is good ('higher-is-better',
   * e.g. uptime) or bad ('lower-is-better', e.g. latency/error-rate/lag). Drives
   * the `meetsSlo` comparison so callers never get the direction wrong.
   */
  direction: 'higher-is-better' | 'lower-is-better'
  /** Rolling window the target is measured over (e.g. '28d', 'live', 'per-job'). */
  window: string
  /** Where the live number is read from (all already wired or read from the vendor). */
  signal: string
  /** What happens on breach (§4b). */
  onBreach: SloAction
  /** Why this target — kept short; the full rationale lives in the doc. */
  rationale: string
}

/**
 * The service SLOs. Mirrors OBSERVABILITY-BASELINES.md §4 exactly; that table and
 * this array must stay in lockstep (the doc points here as the executable copy).
 */
export const SLOS: readonly Slo[] = [
  {
    id: 'availability.uptime',
    label: 'Uptime (app reachable, 2xx/3xx on health path)',
    kind: 'availability',
    target: 99.9,
    unit: '%',
    direction: 'higher-is-better',
    window: '28d',
    signal: 'Vercel + uptime monitor',
    onBreach: 'page',
    rationale:
      '~43 min/month error budget. Honest for single-region serverless; not five-nines we cannot yet back.',
  },
  {
    id: 'latency.read-hot-paths',
    label: 'p95 latency, read hot paths (feed, circle, directory, events)',
    kind: 'latency',
    target: 800,
    unit: 'ms',
    direction: 'lower-is-better',
    window: '28d',
    signal: 'Sentry perf / Vercel Analytics',
    onBreach: 'track',
    rationale:
      'A member-facing read over ~800ms feels slow. This is the bar the H0-6 plans must beat at 10x load.',
  },
  {
    id: 'latency.practice-log-write',
    label: 'p95 latency, practice-log write',
    kind: 'latency',
    target: 1000,
    unit: 'ms',
    direction: 'lower-is-better',
    window: '28d',
    signal: 'Sentry perf',
    onBreach: 'track',
    rationale:
      'The write does an insert + idempotent ledger award; a looser bar than reads, still sub-second-ish.',
  },
  {
    id: 'error-rate.requests',
    label: 'Error rate (5xx + unhandled, per request)',
    kind: 'error-rate',
    target: 0.5,
    unit: '%',
    direction: 'lower-is-better',
    window: '28d',
    signal: 'Sentry (H0-4)',
    onBreach: 'page',
    rationale:
      '1 in 200 requests. Tight enough that a real regression pages; loose enough to absorb transient blips.',
  },
  {
    id: 'freshness.queue-lag',
    label: 'Queue lag (process-queue email worker backlog age)',
    kind: 'freshness',
    target: 10,
    unit: 'min',
    direction: 'lower-is-better',
    window: 'live',
    signal: 'worker log + heartbeat',
    onBreach: 'page',
    rationale:
      'The worker runs every 2 min; a backlog older than ~5 cycles means it is falling behind (H4-2).',
  },
  {
    id: 'freshness.cron',
    label: 'Cron freshness (every scheduled cron ran within its schedule + grace)',
    kind: 'freshness',
    target: 100,
    unit: '%',
    direction: 'higher-is-better',
    window: 'per-job',
    signal: "cron heartbeat (H0-5) dead-man's-switch",
    onBreach: 'page',
    rationale:
      'A silently-dead cron is the exact future problem H0-5 exists to prevent. Any stale job = page.',
  },
]

/**
 * Per-cron freshness windows (OBSERVABILITY-BASELINES.md §4a). A job is FRESH when
 * its last success heartbeat (H0-5) arrived within `freshByMinutes` of now — defined
 * as `schedule interval + 1 interval` of grace. The schedule list is the source of
 * truth in `vercel.json`; this is the freshness CONTRACT the heartbeat monitor pages
 * against, grouped by the urgency of each job's silence. `slos.test.ts` holds the two
 * in lockstep: every scheduled cron appears here exactly once, so a cron added without
 * a window fails a test instead of going unwatched (the list read 18 jobs while
 * vercel.json scheduled 29, for three months, until LIVE-548 made that a test).
 *
 * `jobs` lists the route segments under app/api/cron/ that share each window, so the
 * mapping back to vercel.json (and to withCronHeartbeat's `jobName`) stays obvious.
 */
type CronFreshnessWindow = {
  /** Group label, e.g. 'every 2 min', 'daily'. */
  group: string
  /** Minutes within which a fresh job must have last succeeded (interval + grace). */
  freshByMinutes: number
  /** Cron route segments (match app/api/cron/<job> and vercel.json `path`). */
  jobs: readonly string[]
  /** Why silence here is dangerous. */
  why: string
}

export const CRON_FRESHNESS: readonly CronFreshnessWindow[] = [
  {
    group: 'every 2 min',
    freshByMinutes: 4,
    jobs: ['process-queue'],
    why: 'email + async work backlog (H4-2)',
  },
  {
    group: 'every 5 min',
    freshByMinutes: 10,
    jobs: ['publish-scheduled', 'space-campaigns', 'space-drips', 'conversation-batches'],
    why: 'scheduled content goes live on time; operator-scheduled sends leave on time',
  },
  {
    group: 'every 10 min',
    freshByMinutes: 20,
    jobs: ['season-go-live', 'embed-room-messages'],
    why: 'season transitions; silent failure breaks the economy',
  },
  {
    group: 'every 15 min',
    freshByMinutes: 30,
    jobs: ['nurture', 'event-reminders', 'space-follower-event-reminders', 'space-inbox-verify', 'launch-reminders', 'create-space-draft-reminders', 'hunt-outbox', 'outreach-replies'],
    why: 'member re-engagement + event attendance + the Space inbox address finishing on its own (EMAIL-022) + the Hunt finish notices (FH-031V) + replies to founder outreach from the Gmail inboxes (EMAIL-108)',
  },
  {
    group: 'every 30 min',
    freshByMinutes: 60,
    jobs: ['referral-release', 'embed-events', 'journey-drips', 'reconcile-transfers', 'quest-reward-recovery'],
    why: 'referral payouts + event search freshness + Journey drips + split-order seller transfers + Quest rewards an interrupted finish never paid',
  },
  {
    group: 'hourly',
    freshByMinutes: 120,
    jobs: ['journey-prompt', 'practice-lifecycle', 'event-followups', 'embed-posts', 'calendar-holds', 'calendar-sync', 'lifecycle-triggers'],
    why: 'the daily Journey prompt at each member\'s local morning (ADR-1225); practice state transitions; the guest follow-up after a gathering (LIVE-802); the feed interest signal (LIVE-677)',
  },
  {
    group: 'daily',
    freshByMinutes: 60 * 24 + 60, // one day + one hour grace
    jobs: [
      'vera-owner-brief',
      'today-digest',
      'embed-help',
      'embed-library',
      'tag-library',
      'quiet-reengage',
      'event-occurrences',
      'refresh-traits',
      'enforce-retention',
      'embed-practices',
      'summarize-vera-memory',
      'billing-renewals',
      'signup-lead-recovery',
      'onboarding-throughput',
      'indexnow',
      'site-watch',
      'seo-rank',
      'storage-backup',
      'connect-resync',
    ],
    why: 'renewals, retention, lifecycle, embeddings, the daily readings, the nightly storage copy',
  },
  {
    group: 'weekly',
    freshByMinutes: 60 * 24 * 7 + 60 * 24, // one week + one day grace
    jobs: ['weekly-digest', 'this-week', 'discovery-guidance-watch'],
    why: 'digest delivery and the Thursday regional calendar; a miss is visible to every recipient',
  },
]

/** Look up a single SLO by id, or undefined if unknown. */
export function getSlo(id: string): Slo | undefined {
  return SLOS.find((s) => s.id === id)
}

/**
 * Does a measured value meet the SLO? Direction-aware: for 'lower-is-better' the
 * value must be <= target; for 'higher-is-better' it must be >= target. Returns
 * false for a non-finite measurement (a missing signal is not a pass).
 */
export function meetsSlo(slo: Slo, value: number): boolean {
  if (!Number.isFinite(value)) return false
  return slo.direction === 'lower-is-better' ? value <= slo.target : value >= slo.target
}

// ── Error-budget calculator (OBSERVABILITY-BASELINES.md §4 · docs/SLOs.md) ──────
//
// An SLO target of 99.9% does not mean "never fail"; it allocates an *error budget*
// — the small fraction of failure the target tolerates over its window. SRE practice
// (Google SRE Workbook, ch. 5) spends that budget deliberately: while budget remains
// you ship; once it's exhausted you freeze risky changes until the window rolls off.
//
// This is the same idea made executable from the contract above, so the burn number
// on a dashboard or in CI is derived from the SLO config — not a figure re-typed (and
// then rotted) somewhere else. PURE FUNCTIONS, no I/O: the caller supplies the live
// measurement; we only do the arithmetic the target implies.
//
// Only RATIO SLOs (`unit: '%'`) have a meaningful error budget — a percentage target
// defines an allowed-failure fraction. Latency/lag targets (ms, min) are thresholds,
// not budgets, so `errorBudget` returns null for them rather than inventing a number.

/** A computed error-budget snapshot for one ratio SLO at one measured value. */
type ErrorBudget = {
  /** The SLO this budget is derived from. */
  sloId: string
  /**
   * Allowed failure fraction the target tolerates, as a ratio in [0, 1]
   * (e.g. a 99.9% target → 0.001; a 0.5% error-rate target → 0.005).
   */
  budget: number
  /**
   * Observed failure fraction implied by `value`, in [0, 1]. For a
   * higher-is-better target (uptime 99.9%) a value of 99.95 → 0.0005 failing;
   * for a lower-is-better target (error rate) the value *is* the failure ratio.
   */
  used: number
  /** Remaining budget fraction (`budget - used`), clamped at 0 when overspent. */
  remaining: number
  /**
   * Fraction of the budget consumed, in [0, ∞). 1 means exactly spent; >1 means
   * the SLO is breached (more failure than the budget allows). 0 means none used.
   */
  consumedRatio: number
  /** Convenience: is any budget left? (`consumedRatio < 1`). Mirrors meetsSlo. */
  withinBudget: boolean
}

/**
 * The allowed-failure fraction a ratio SLO's target implies, in [0, 1], or null
 * for a non-ratio (latency/lag) SLO. For higher-is-better (uptime 99.9%) the budget
 * is `1 - target/100`; for lower-is-better (error rate 0.5%) the target *is* the
 * allowed failure, so the budget is `target/100`.
 */
export function sloBudgetFraction(slo: Slo): number | null {
  if (slo.unit !== '%') return null
  return slo.direction === 'higher-is-better' ? 1 - slo.target / 100 : slo.target / 100
}

/**
 * Compute the error-budget snapshot for a ratio SLO given a live measurement (the
 * same units as `target`, i.e. a percentage). Returns null for a non-ratio SLO (no
 * budget concept) or a non-finite measurement (a missing signal is not "0% used" —
 * the caller must distinguish unknown from healthy). Never throws.
 *
 *   const eb = errorBudget(getSlo('availability.uptime')!, 99.95)
 *   // → { budget: 0.001, used: 0.0005, remaining: 0.0005, consumedRatio: 0.5, withinBudget: true }
 */
export function errorBudget(slo: Slo, value: number): ErrorBudget | null {
  const budget = sloBudgetFraction(slo)
  if (budget == null || !Number.isFinite(value)) return null

  // Observed failure fraction. higher-is-better: the gap below 100%. lower-is-better:
  // the value itself is the failure ratio. Clamp negatives (e.g. value > 100) to 0.
  const usedRaw = slo.direction === 'higher-is-better' ? (100 - value) / 100 : value / 100
  const used = Math.max(0, usedRaw)

  // Guard the divide: a zero-budget target (100% with no slack) treats any failure as
  // fully consumed, and exactly-zero failure as none consumed — never NaN/Infinity.
  const consumedRatio = budget > 0 ? used / budget : used > 0 ? Infinity : 0
  const remaining = Math.max(0, budget - used)

  return {
    sloId: slo.id,
    budget,
    used,
    remaining,
    consumedRatio,
    withinBudget: consumedRatio < 1,
  }
}

/**
 * Resolve the freshness window (in minutes) for a cron job by its route segment.
 * Returns null for an unknown job so the caller can decide how to treat it (an
 * unmapped job is a doc gap, not silently "always fresh").
 */
export function cronFreshnessMinutes(jobName: string): number | null {
  for (const w of CRON_FRESHNESS) {
    if (w.jobs.includes(jobName)) return w.freshByMinutes
  }
  return null
}

/**
 * Is a cron job fresh, given when it last succeeded? A job is fresh if the gap
 * between `now` and `lastSuccessMs` is within its freshness window. Unknown jobs
 * and a never-succeeded job (`lastSuccessMs` null) are NOT fresh.
 */
export function isCronFresh(
  jobName: string,
  lastSuccessMs: number | null,
  nowMs: number = Date.now(),
): boolean {
  const windowMin = cronFreshnessMinutes(jobName)
  if (windowMin == null || lastSuccessMs == null) return false
  const ageMin = (nowMs - lastSuccessMs) / 60_000
  return ageMin >= 0 && ageMin <= windowMin
}

// ── The monitored set (LIVE-548, ADR-1574) ──────────────────────────────────────────
//
// The dead-man's switch (lib/observability/cron-heartbeat.ts) pings a monitor per job,
// and the monitor pages when a ping stops arriving. Which jobs HAVE a monitor used to
// live in two places outside this repository: as check names in the Healthchecks
// account, and as the CRON_HEARTBEAT_SKIP env value in Vercel. So the repo could not
// compare intent with reality, and two monitored jobs 404ed on every ping for two weeks
// into warn lines nobody queried (OWN-070). This partition is the intent, in the tree.
//
// THE RULE: every cron in vercel.json is named in exactly ONE of these two lists, and
// an opt-out carries its reason. `slos.test.ts` and `scripts/cron-freshness.mjs` both
// fail a job that is scheduled and named in neither, so a cron added next month fails a
// test until someone decides whether its silence pages. The heartbeat wrapper reads
// CRON_MONITORED to decide whether a rejected ping is a warn line (an opt-out that still
// pings, expected) or a Sentry event (a monitored job whose monitor is gone, the failure
// this exists to say out loud).
//
// THE ORDER of CRON_MONITORED is OWN-005's ranking by the cost of a silent failure, and
// the twenty are the twenty checks that exist in the account (OWN-005, OWN-065). The
// opt-outs are OWN-005's bottom eight, every one an embedding or an AI derivation whose
// silent failure degrades a reading gradually and is repaired by a backfill, plus the
// daily jobs that joined the fleet after the ranking (LIVE-311, LIVE-587, HYG-144).
//
// Moving a job across the line is a code change here AND an account change there (a
// check created or deleted, CRON_HEARTBEAT_SKIP edited). Neither alone is the move.

/** A cron that deliberately has no monitor, and the one-line reason silence was chosen. */
type UnmonitoredCron = {
  /** Cron route segment (matches app/api/cron/<job> and vercel.json `path`). */
  job: string
  /** Why a silent failure here does not page anyone. One line. */
  reason: string
}

/** Jobs whose dead-man's switch is expected to page. Order is OWN-005's ranking. */
export const CRON_MONITORED: readonly string[] = [
  'process-queue',
  'billing-renewals',
  'event-reminders',
  'space-follower-event-reminders',
  'referral-release',
  'event-occurrences',
  'enforce-retention',
  'season-go-live',
  'publish-scheduled',
  'lifecycle-triggers',
  'signup-lead-recovery',
  'journey-drips',
  'journey-prompt',
  'practice-lifecycle',
  'space-campaigns',
  'space-drips',
  'nurture',
  'conversation-batches',
  'weekly-digest',
]

/** Jobs that deliberately have no monitor. Silence is chosen here, one line each. */
export const CRON_UNMONITORED: readonly UnmonitoredCron[] = [
  { job: 'discovery-guidance-watch', reason: 'weekly public guidance drift review (LIVE-1347); structured cron/source failures and durable last-success state are present, but no external monitor is provisioned by this packet' },
  { job: 'embed-events', reason: 'embedding derivation; a miss degrades event search gradually and a backfill repairs it' },
  { job: 'embed-posts', reason: 'embedding derivation (LIVE-677); a miss leaves new posts without the interest term, which the blend drops, and the next run embeds them' },
  { job: 'embed-room-messages', reason: 'embedding derivation; a miss degrades room search gradually and a backfill repairs it' },
  { job: 'embed-practices', reason: 'embedding derivation; a miss degrades practice search gradually and a backfill repairs it' },
  { job: 'embed-library', reason: 'embedding derivation; a miss degrades library search gradually and a backfill repairs it' },
  { job: 'tag-library', reason: 'AI derivation (LIVE-587); an image left unnamed tonight is still unnamed tomorrow and the next run names it' },
  { job: 'embed-help', reason: 'embedding derivation; a miss degrades help search gradually and a backfill repairs it' },
  { job: 'summarize-vera-memory', reason: 'AI derivation; a missed summary is caught up by the next run, nothing is lost' },
  { job: 'refresh-traits', reason: 'AI derivation; traits go stale by a day and the next run recomputes them' },
  { job: 'vera-owner-brief', reason: 'mails one person, the owner, who notices its absence tomorrow; self-monitoring' },
  { job: 'today-digest', reason: 'the morning digest of each teammate\'s own Today (Phase 4, 2026-12-01); dark until TODAY_DIGEST_ENABLED, Today itself still shows everything, a missed day loses one email, and no Healthchecks check is free on the 20-check plan' },
  { job: 'connect-resync', reason: 'the daily re-read of Stripe connected accounts (LIVE-2328); a missed day leaves payout flags a day older and the next run re-reads every account, a skip or a failed account logs, and no Healthchecks check is free on the 20-check plan' },
  { job: 'reconcile-transfers', reason: 'retries split-order seller transfers (LIVE-622); the settle pays first, every stuck row logs at error, and a monitor is a Healthchecks check the owner adds (the account holds 20)' },
  { job: 'event-followups', reason: 'the guest follow-up after a gathering (LIVE-802); a missed hour is re-read by the next one inside its 24-hour window, and the dedupe key keeps it to one send' },
  { job: 'onboarding-throughput', reason: 'a read-only daily reading (LIVE-311); a miss delays a log line and the next run reads the same state' },
  { job: 'calendar-holds', reason: 'hourly release of lapsed Pencil holds and two push nudges (LIVE-1709), off until CALENDAR_HOLDS_ENABLED; every step is idempotent and retried next hour, so a miss delays a release or a nudge by an hour, never loses one' },
  { job: 'quest-reward-recovery', reason: 'the half-hourly repair of a Quest finish whose request stopped before its rewards; every reward carries a one-time claim and an unpaid member stays a candidate, so a missed run delays a repair and loses nothing' },
  { job: 'calendar-sync', reason: 'the hourly Google Calendar sync of every connected Space (SCAN-1473); dark until CALENDAR_SYNC_CRON_ENABLED, Sync now still works by hand, a missed hour leaves busy time an hour older and the next run takes the Spaces touched longest ago first, each failure is written on that Space\'s settings row, and no Healthchecks check is free on the 20-check plan' },
  { job: 'launch-reminders', reason: 'the come-back notes to a person who stopped mid-launch (VLS-26); dark until LAUNCH_SYSTEM_ENABLED, a missed run is caught by the next quarter hour from the launch_email_log claim, and no Healthchecks check is free on the 20-check plan' },
  { job: 'create-space-draft-reminders', reason: 'the three notes to a person who saved a Create a Space draft and stopped (LIVE-1968); dark until CREATE_SPACE_DRAFT_REMINDERS_ENABLED, a missed run is caught by the next quarter hour from the create_space_draft_email_log claim, and no Healthchecks check is free on the 20-check plan' },
  { job: 'quiet-reengage', reason: 'the quiet-member re-engagement emails (LIVE-2265); dark until QUIET_REENGAGE_ENABLED and sends only owner-approved campaigns, a missed day is caught by the next from the seven-day catch-up window and the campaign send ledger, and no Healthchecks check is free on the 20-check plan' },
  { job: 'site-watch', reason: 'the daily Site Watch read (OPS-SW-1), off until SITE_WATCH_ENABLED; a missed morning delays the report a day and the next run reads the same rolling windows, so nothing is lost, and no Healthchecks check is free on the 20-check plan' },
  { job: 'seo-rank', reason: 'the competitor rank check behind the Insights Search tab (LIVE-4540), off until SEO_RANK_CHECK_ENABLED; pending checks wait at the provider and the weekly post retries the next day, so a missed run loses nothing, and no Healthchecks check is free on the 20-check plan' },
  { job: 'indexnow', reason: 'a daily search-engine ping (LIVE-1137), off until INDEXNOW_ENABLED; a miss delays Bing seeing new pages by a day and the next run covers a 26-hour window, so nothing is lost' },
  // HYG-144: unmonitored only because the Healthchecks free tier's 20 checks are all taken. It is
  // the one opt-out whose silence is costly (a dead copy means new files have no second home), so
  // when a check frees up or the plan grows, the owner creates a `storage-backup` check and this
  // entry moves to CRON_MONITORED in the same change. Its cursor makes a missed night cheap: the
  // next run copies everything the missed one would have.
  { job: 'storage-backup', reason: 'nightly storage copy to R2 (HYG-144); a missed night is caught up by the next run from its cursor, and no check is free on the 20-check plan' },
  // LIVE-806: unmonitored only because the 20-check plan is full. A missed Thursday is a quiet
  // inbox, not a lost record: the next Thursday reads the same live Events under a fresh ISO-week
  // key, and `cron.this_week.counts` in the runtime logs says whether it ran. When a check frees
  // up, the owner creates a `this-week` check and this entry moves to CRON_MONITORED.
  // EMAIL-022: unmonitored only because the 20-check plan is full. A missed run leaves an address
  // pending 15 minutes longer; the next run reads the same rows, and the card's Check again button
  // still works. When a check frees up, the owner creates a `space-inbox-verify` check and this entry
  // moves to CRON_MONITORED.
  { job: 'space-inbox-verify', reason: 'finishes Space inbox address setup (EMAIL-022); a missed run delays verified by one interval and the next run reads the same rows, and no check is free on the 20-check plan' },
  // FH-031V: unmonitored only because the 20-check plan is full, and dark until Hunts are switched on.
  // A missed run leaves finish notices pending 15 minutes longer; the next run leases the same rows.
  { job: 'hunt-outbox', reason: 'sends the Hunt finish notices (FH-031V); a missed run delays them by one interval and the next run leases the same rows, and no check is free on the 20-check plan' },
  // EMAIL-108: unmonitored only because the 20-check plan is full, and dark until OUTREACH_GMAIL_ENABLED is
  // on. A missed run leaves replies in the Gmail inbox 15 minutes longer; the next run reads from the same
  // history cursor. When a check frees up, the owner creates an `outreach-replies` check and this entry
  // moves to CRON_MONITORED.
  { job: 'outreach-replies', reason: 'brings replies to founder outreach in from the Gmail inboxes (EMAIL-108); a missed run delays them by one interval and the next run reads from the same cursor, and no check is free on the 20-check plan' },
  { job: 'this-week', reason: 'the Thursday "This week in <region>" email (LIVE-806); a missed week is a quiet inbox the next Thursday fills from live Events, and no check is free on the 20-check plan' },
]

/** Is this cron expected to page when it goes quiet? False for an opt-out and for a job
 *  this file has never heard of: an undeclared job is a test failure, not a monitored one. */
export function isCronMonitored(jobName: string): boolean {
  return CRON_MONITORED.includes(jobName)
}
