# Incident runbooks

> The page you open at 03:00. Seven failure modes and one planned switch, one section each, and every section answers the
> same questions in the same order: what says it is happening, what to open first, the repair, who
> does each step, and how you know it is over. Technical doc, in git, per
> [`DOCS-PROTOCOL.md`](DOCS-PROTOCOL.md). It serves the SLO table in
> [`OBSERVABILITY-BASELINES.md`](OBSERVABILITY-BASELINES.md) section 4 (the executable copy is
> `lib/observability/slos.ts`). Filed under HYG-131 ([ADR-1561](DECISIONS.md)).
>
> **This page records no status.** No checkboxes, no done marks, no readings. What an incident
> taught goes into an ADR in [`DECISIONS.md`](DECISIONS.md) or a row in
> [`BUILD-BACKLOG.json`](BUILD-BACKLOG.json); what to open next time goes here. The one exception is
> the dated facts table in section 7: the backup configuration and the one rehearsal's timings are
> what a restore decision is made from, in the hour it is made, so they live beside the procedure
> (OWN-082, [ADR-1625](DECISIONS.md)). Re-read them when the plan changes.

## How to use this page

**Two rules before any section.**

1. **Run the control before theorising** ([`DEPLOY-SAFETY.md`](DEPLOY-SAFETY.md) rule 3). Re-run the
   thing that used to work (redeploy the last good commit, re-run the failed preview build, run the
   cron once by hand). Three minutes of control excludes more than two hours of theory.
2. **A fail-safe that fired is invisible.** Every recorder in this repo is a safe no-op when its
   variable is missing. `curl https://frequencylocal.com/api/status | jq .monitoring` answers
   whether Sentry, push and the rate limiter are armed on the build that is serving, and
   `.build.commit` says which commit that is (`app/api/status/route.ts`). Read it first; a quiet
   Sentry can mean a healthy site or a disarmed recorder.

**Who does what.** Half of these steps are dashboard actions. Each step is tagged:

| Tag | Means |
|---|---|
| **agent** | a repo session can do it: read the tree, query read-only through the Supabase MCP, read Vercel logs and deployments through the Vercel MCP, open a PR |
| **owner** | needs an account only the owner holds: Vercel environment variables and rollback buttons, the Supabase billing and backup pages, the Stripe, Resend, Healthchecks and Anthropic dashboards |

**What pages today, and what does not.** Be honest with yourself about which column you are in:

| Failure mode | Pages a human today | Signal that exists but pages nobody |
|---|---|---|
| Cron failure | Healthchecks check for the 20 monitored jobs | `cron.run` lines for the others (`CRON_UNMONITORED` in `lib/observability/slos.ts`) |
| Queue backlog | Sentry `error` capture tagged `cron_job: process-queue`, and the `process-queue` Healthchecks check fail-pinged, both on the first drain after a dead-letter appears or the oldest due job passes 10 minutes (LIVE-547) | `queue.health` lines every drain, the Deliverability widget, `[outbox]` log lines |
| Webhook failure | Stripe's own failed-delivery email, after its retries | `[stripe-webhook]` log lines, Sentry group |
| Database degradation | Sentry error-rate alert, if armed | weekly `db-usage` reading, red preview builds |
| AI outage | nothing, by design | `ai_usage` going quiet, a feature pinned at its cap |
| Deploy rollback | Vercel deploy-failed email; Sentry new-issue alert | `/api/status` `build.commit` |
| Restore from backup | nothing: no signal detects a bad write, a dropped table or a deleted file | a member or the owner noticing; the Backups page lists what exists |

---

## 1. Cron failure

**Serves** the `freshness.cron` row (any stale job pages) and the per-job windows in
[`OBSERVABILITY-BASELINES.md`](OBSERVABILITY-BASELINES.md) section 4a. `vercel.json` schedules 29
jobs; `lib/observability/slos.ts` `CRON_FRESHNESS` names the windows; LIVE-548 makes the monitored
set a fact in the repo rather than a list of check names in an account.

**What says it is happening.**

- **Healthchecks.io pages** (the only pager). Twenty checks exist, one per job in OWN-005's ranked
  top twenty, each named by the job's route segment (`process-queue`, `season-go-live`, ...) with a
  period set from its real schedule. A check goes down when a success ping misses period plus grace,
  or when the wrapper posts to `/fail` after a 5xx (`lib/observability/cron-heartbeat.ts`).
- **The other jobs (`CRON_UNMONITORED`) cannot page.** Their death is visible only in Vercel runtime logs: a
  `cron.run` line with `ok:false`, or no `cron.run` line at all for the job.
- **Sentry**, when armed: a handler that throws is captured with tag `cron_job:<name>`.
- **`cron.heartbeat.ping_failed`** in the logs means the *monitor* rejected the ping, not that the
  cron failed. For a monitored job that is a broken instrument (OWN-065, OWN-070: a deleted or
  renamed check, a rotated ping key). For a job on `CRON_HEARTBEAT_SKIP` it should not appear at all
  (OWN-068).
- **`cron.over_budget`** means the job is running out of its window, not that it is dead
  (`lib/cron/budget.ts`, `DEFAULT_CRON_BUDGET_MS` in the heartbeat module). Read it as the early sign
  of the next failure.

**What to open first.**

1. **agent** Vercel runtime logs for the project, filtered to `cron.run` and the job name: is it
   being invoked, what status does it return, how long does it take. The Vercel MCP `get_runtime_logs`
   reaches the same logs the dashboard shows.
2. **agent** `vercel.json` for the schedule, `app/api/cron` for the route, `lib/cron-auth.ts` for
   the 401 rule (fail closed when `CRON_SECRET` is unset in production).
3. **agent** `pnpm check:cron-freshness` (`scripts/cron-freshness.mjs`): every job has a route,
   is wrapped under its own name, and has a fresh-by window. It cannot see the monitor account.
4. **agent** `lib/observability/cron-heartbeat.ts` for how a ping URL resolves
   (`CRON_HEARTBEAT_URL_<SLUG>`, then `CRON_HEARTBEAT_BASE_URL/<job>`, skip list first).
5. **owner** The Healthchecks dashboard: which check is down, and when the last ping arrived.

**The repair**, by what the logs show.

- **Runs and returns 500.** Read the error on the `cron.run` line or in Sentry. Fix the route in a
  PR. Nothing to replay by hand: every cron here claims or stamps its rows and resumes where it
  stopped, so the next scheduled run picks up the tail. **agent**
- **Not invoked at all.** Crons run only on the current production deployment. If the last
  production deploy failed, the previous deployment's crons are still running; if the project's
  cron settings were changed, they are not. Check the deployment list (section 6) and the Cron Jobs
  page in Vercel project settings. **owner** for settings, **agent** to read.
- **Returns 401.** `CRON_SECRET` is missing or was rotated in Vercel without a redeploy. Set it and
  redeploy. **owner**
- **Pings rejected (`ping_failed` with 404) for a monitored job.** Recreate the check in
  Healthchecks with the job name as its slug and the period from `vercel.json`. **owner**
- **Run it once by hand** to confirm a fix before the next tick:
  `curl -H "Authorization: Bearer $CRON_SECRET" https://frequencylocal.com/api/cron/<job>`.
  **owner** holds the secret; the response body is the route's own counts line.

**How you know it is over.** The Healthchecks check is up with two consecutive green pings at its
period; `cron.run` shows `ok:true` with `over_budget:false`; and if wiring changed,
`pnpm check:cron-freshness` is clean. Record any new rule as a row, not here.

### If Vercel Cron itself stops (single scheduler)

Every job runs from `vercel.json`; there is no second scheduler. When Vercel Cron stops firing,
every Healthchecks check goes late at once, so more than a handful of pages in the same hour means
the scheduler, not the jobs. Confirm in the Vercel dashboard (Settings, Cron Jobs) that the jobs are
listed and the last invocation is recent. Manual stopgap: call the route with
`Authorization: Bearer $CRON_SECRET`, most urgent first: `process-queue`, `space-drips`,
`journey-drips`, `event-followups`. Do not add a second scheduler without an idempotent claim on
every job (the drip runners and the queue already lease their rows, so a double fire is safe for
those). Filed as SEC-019 (AUD-3 in the systems audit).

**The second clock (SEC-021).** `.github/workflows/queue-watch.yml` runs on GitHub's scheduler every 20
minutes and reads `GET /api/status/queue-lag`. It only reads, so it never competes with Vercel Cron. A
red run (GitHub emails it) means the oldest due job has waited over 15 minutes or the read failed: check
the Vercel Cron page first, then run the stopgap above.

**The free pager for the unmonitored crons (SEC-022).** Healthchecks' free plan holds 20 checks, so the
jobs in `CRON_UNMONITORED` (`lib/observability/slos.ts`) have no check. Each one stamps its last success
into `cron_run_markers` (key `cron-ok:<job>`), and the same workflow reads
`GET /api/status/cron-freshness` right after the queue read. A red run names the stale jobs: open the
Vercel runtime logs for that job (`cron.run`, `cron.failed`), fix the cause, and the next healthy run
turns it green. A job listed under `unreported` simply has not run since the stamp shipped (a weekly job
can take up to a week); it does not fail the run. No env var or Healthchecks account change is needed.

---

## 2. Queue backlog

**Serves** the `freshness.queue-lag` row (10 minutes, page). `app/api/cron/process-queue/route.ts`
computes it after every drain through `queueHealth()` in `lib/queue/outbox.ts`: the lag is the minutes
the oldest DUE pending job has waited past its `run_after` (a job parked by backoff or a closed quota
is waiting by design, not lag). The threshold is read from `lib/observability/slos.ts`
(`getSlo('freshness.queue-lag')`), never a literal in the cron (LIVE-547, ADR-1571).

**What says it is happening.**

- **What pages.** On the first drain after a dead-letter appears, the oldest due job passes the
  10-minute target, or the health read itself fails, `process-queue` captures a Sentry message at
  `error` level (`[process-queue] queue health breached: ...`, tagged `cron_job: process-queue`, the
  three numbers in `extra`, one issue per breach kind) and sets `x-cron-slo-breach` on its 200, which
  `lib/observability/cron-heartbeat.ts` turns into a `/fail` ping on the `process-queue` Healthchecks
  check. The check stays down while the breach lasts and comes back up on the first clean drain. The
  drain itself is never failed for it, so a paged run still reports what it processed.
- **The reading**, every two minutes whatever the outcome: one `queue.health` line in the Vercel logs
  with `pending`, `dead_lettered`, `lag_min`, `oldest_due_age_min`, `measured` and `breach`, and a
  `cron.slo_breach` warn line from the wrapper on a breached run.
- **The Deliverability page** at `/admin/marketing/deliverability`
  (`app/(main)/admin/marketing/deliverability/page.tsx`, marketing staff). The Queue health block
  (`components/widgets/marketing/deliverability-health.tsx`) shows Pending in queue, Dead-lettered
  and Oldest due job waiting, the same `queueHealth()` reading the cron pages on; the dead-letter block (`components/widgets/marketing/deliverability-dead-letters.tsx`)
  lists the parked jobs with their last error.
- **Vercel logs** from `app/api/cron/process-queue/route.ts` and `lib/queue/outbox.ts`:
  `[process-queue] N job(s) dead-lettered this drain`, `[outbox] dead-lettered job ...`,
  `[outbox] deferring job ... (daily_quota)`, `[outbox] retrying job ...`,
  `[outbox] claim RPC failed`.
- **Symptoms members report first:** no welcome email, no event reminder, no push. The queue is the
  async lane for all three (`lib/queue/handlers.ts` lists the kinds).
- **The `process-queue` Healthchecks check down** is section 1, not this one; come back here once
  the drain runs again.

**What to open first.**

1. **agent** The `queue.health` line from the latest drain, or the Deliverability page, or the same
   numbers read-only through the Supabase MCP:
   `select status, kind, count(*), min(created_at), min(run_after) filter (where run_after <= now()) from notification_queue where status in ('pending','processing','failed') group by 1, 2 order by 1, 2;`
   `now() - min(run_after)` over the due pending rows is the queue lag the SLO is judged on;
   `min(created_at)` says how old the backlog is.
2. **agent** `lib/queue/outbox.ts`: the retry policy (`nextRetry`, `retryDelayFor`), the two lanes
   (`transactional` first, `bulk` paced at `BULK_DUE_RATE_PER_MIN`), the terminal states
   (`DEAD_LETTER_STATUS` is `failed`, `DISCARDED_STATUS` is `discarded`), and the header on the
   2026-07-17 quota incident that shaped all of it.
3. **agent** `supabase/migrations/20261001000000_claim_outbox_jobs.sql`: the claim RPC flips rows to
   `processing` under `SKIP LOCKED` and reclaims anything stuck in `processing` for over five
   minutes on its own.
4. **owner** The provider: the Resend dashboard for quota and bounces (`lib/email.ts` reads
   `RESEND_API_KEY`), and `/api/status` `monitoring.push` for whether push can leave the process at
   all (`lib/push.ts`).

**The repair**, by shape.

- **Pending grows, no dead letters, `deferring ... daily_quota` lines.** The window is shut, not
  broken. A daily quota defers to the next UTC midnight without spending an attempt, for up to 72
  hours. Do not requeue anything; nothing is dead. If the quota is the plan, raise the plan.
  **owner** for the plan, **agent** to confirm the shape.
- **Pending grows and the drain is not running.** Section 1 for `process-queue`. To move the
  backlog now, the Drain queue button on the Deliverability page
  (`app/(main)/admin/marketing/deliverability/requeue-button.tsx`) runs one bounded drain with the
  same handlers as the cron. **agent** with marketing staff access, else **owner**.
- **`claim RPC failed`.** That is the database. Section 4.
- **Dead letters present.** Read `last_error` on the rows. Fix the cause first (a provider key, a
  handler bug, a bad payload), then Requeue from the page, all or one `kind`
  (`app/(main)/admin/marketing/deliverability/actions.ts` calls `requeueDeadLettered`, 500 per
  click, attempts reset). Requeueing before the cause is fixed spends the attempts again and lands
  them back here. If the payload is no longer wanted (a stale campaign, a reminder for an event that
  already happened), Discard instead: `discardDeadLettered` marks the rows `discarded` and never
  deletes. **agent**
- **Rows stuck in `processing`.** The claim RPC reclaims them after five minutes. Only act if the
  count never falls, which means the drain is not running (section 1).

**How you know it is over.** Pending returns to zero, or to the paced bulk rate while a campaign
sends; the oldest pending row is under ten minutes old; Dead-lettered is zero or every remaining row
is `discarded` on purpose; and three consecutive drains (six minutes) log no new dead letter.

---

## 3. Webhook failure

**Serves** the `error-rate.requests` row (page) and, more than any SLO, the money rows: a missed
Stripe event is a member who paid and did not get what they paid for. The contract for the routes is
[`CHECKOUT.md`](CHECKOUT.md).

**What says it is happening.**

- **Stripe's dashboard** (Developers, Webhooks, the destination) lists failed deliveries per event
  and emails the account owner once retries have failed for a while. Stripe retries a non-2xx with
  backoff for up to three days, so a short outage heals itself; a wrong secret does not.
- **Vercel logs** from `app/api/webhooks/stripe/route.ts`: `[stripe-webhook] handler failed
  (type=..., id=...)`, `[stripe-webhook] idempotency claim failed`, a 400 `invalid signature`, or a
  503 `billing not configured`. Sentry, when armed, groups the same errors under the route.
- **The claim ledger** `stripe_webhook_events`
  (`supabase/migrations/20260608120000_stripe_webhook_events.sql`), one row per event id. Read it
  against Stripe's delivery list:

  | Stripe says | Row present | Meaning |
  |---|---|---|
  | failed | no | never claimed; the next retry processes it |
  | failed | yes | claimed and the response was lost; check whether the effect landed before replaying |
  | 200 | yes, no effect | acked, and a recorder no-op'd (wrong `metadata.kind`, `payment_status` unpaid); a replay dedupes as `duplicate` |
  | 200 `duplicate: true` | yes | a retry of an event already handled; nothing to do |

- **Symptom:** a member's `membership_tier`, ticket, order or Space plan did not change after a
  successful checkout.
- **Resend** delivers the same way with the same claim pattern (`email_webhook_events` in
  `app/api/webhooks/resend/route.ts`, secret `RESEND_WEBHOOK_SECRET`); a failure there under-counts
  opens and bounces, never money.

**What to open first.**

1. **owner** The event page in Stripe: the response body Stripe recorded is the route's own error
   message.
2. **agent** `app/api/webhooks/stripe/route.ts`: the event switch, the claim before handling, and the
   release on failure. `lib/billing/stripe.ts` for `STRIPE_WEBHOOK_SECRETS`: two signing secrets,
   `STRIPE_WEBHOOK_SECRET` for the platform destination and `STRIPE_CONNECT_WEBHOOK_SECRET` for the
   Connect one, and a signature that matches either is accepted.
3. **agent** The recorder for the kind: `lib/billing/tickets.ts`, `lib/commerce/checkout.ts`,
   `lib/billing/space-subscriptions.ts`, `lib/billing/tips.ts`, `lib/billing/checkout.ts`. Each is
   idempotent on its session or charge id, which is what makes a replay safe.

**The repair**, by response.

- **400 `invalid signature` on every event.** The destination's `whsec_` no longer matches the
  variable in Vercel (a rotated secret, or a new destination). Copy the signing secret into
  `STRIPE_WEBHOOK_SECRET` or `STRIPE_CONNECT_WEBHOOK_SECRET`, redeploy, then Resend each failed
  event from Stripe: none was claimed. **owner**
- **503 `billing not configured`.** The Stripe key or both secrets are absent in that environment.
  Stripe keeps retrying, so set the variables and let it. **owner**
- **500 `processing failed`.** The claim was released, so Stripe's retry will re-process. If the
  error is the database, section 4 and wait. If it is a bug, fix it in a PR, merge, then Resend the
  event from Stripe once the fix is live. **agent** for the fix, **owner** for the replay.
- **500 `claim failed`.** The insert into `stripe_webhook_events` failed for a reason other than a
  duplicate. That is the database; section 4.
- **Acked 200 with no effect.** Do not simply replay: it dedupes. Read why the recorder no-op'd. If
  the event genuinely should apply, delete its claim row (`delete from stripe_webhook_events where
  event_id = 'evt_...'`, one id, through the Supabase MCP) and then Resend from Stripe. **agent** for
  the row with the id in hand, **owner** for the replay.

**How you know it is over.** The destination's recent deliveries are all 2xx, every failed event
shows a later successful attempt, and the member-facing row reads what Stripe says. For a run of
missed events, one query over `stripe_webhook_events` for the affected window against Stripe's
event list, and the difference is empty.

**Connected account flags without the Connect destination** (LIVE-2328). `account.updated` reaches
the route only through the Connect-scoped destination (`STRIPE_CONNECT_WEBHOOK_SECRET`). As a
backstop, `/api/cron/connect-resync` runs daily at 04:25 UTC, re-reads up to 200 connected accounts
from Stripe and mirrors their charges, payouts and details flags onto `profiles` through
`persistAccount`. Its run line is `cron.connect_resync` (with `changed` and `failed` counts); one
account that fails logs `cron.connect_resync.account_failed` and the run carries on; no Stripe key
logs `cron.connect_resync.skipped` at warn. A flag that looks stale: run the cron by hand with the
`CRON_SECRET` bearer, then check `stripe_charges_enabled` on that profile. **agent**

---

## 4. Database degradation

**Serves** `availability.uptime` and `error-rate.requests` (both page). Every other row reads
through the database, so this section is also the fallback for a queue that cannot claim, a webhook
that cannot claim, and a cron that 500s on its first query.

**What says it is happening.**

- **The status read is not the signal.** On 2026-09-15 the control plane reported the project
  `ACTIVE_HEALTHY` for the whole eighteen minutes in which every query failed (LIVE-336). Do not
  stop at a green project status.
- **Signals that move:** a Sentry error spike across unrelated routes in the same minute; every
  preview build going red at once (a menu read that fails during `next build` fails the build on
  purpose, so a red board on unrelated PRs is a database event, not five bugs); `[outbox] claim RPC
  failed`; `[stripe-webhook] ... claim failed`; a `select 1` through the Supabase MCP that hangs or
  errors.
- **The weekly reading:** the Database account usage step of `.github/workflows/maintenance.yml`
  runs `scripts/maintenance/db-usage.mjs` and writes connections against `max_connections` (75%
  warn, 90% critical), request volume and size into the tracking issue titled "Weekly maintenance
  sweep". It is a trend, not a pager, and it says "Could not look" rather than "fine" when the token
  is gone.
- **Not this section:** `check:migrations` failing with HTTP 401 is the `SUPABASE_ACCESS_TOKEN`
  expiring or being refused, not the database (LIVE-273; the current token, rotated 2026-09-30,
  expires 2027-09-28).

**What to open first.**

1. **owner** (or **agent** through the Supabase MCP `query_logs` and `get_advisors`) The project
   `azsqfeonabsbmemvddqd` in the Supabase dashboard: Reports for connections, CPU and disk IO; Logs
   for Postgres and PostgREST.
2. **agent** `node scripts/maintenance/db-usage.mjs --print-query` prints the read-only SQL the
   sweep runs; run it through `execute_sql` and read connections and the postmaster start time (a
   recent start is a restart you did not order).
3. **agent** `lib/supabase/env.ts`: the three variables every client reads, and the error that names
   the missing one. A blank value in Vercel is a missing value.
4. **agent** [`WORKFLOW.md`](WORKFLOW.md): local, preview and production are one Supabase project.
   Nothing you do here is isolated.

**The repair**, by cause.

- **Account ceiling or plan limit** (the 2026-09-15 shape). The database is fine and the account is
  refusing. Raise the plan or clear the limit in the Supabase org billing page. **owner** While
  waiting, stop the load that is ours: cancel queued preview builds and pause the build loop, whose
  own reads were measured at 1,200 to 2,900 per table per fifteen minutes (ADR-1328). **agent**
- **Connections exhausted.** `select usename, application_name, state, count(*) from
  pg_stat_activity group by 1, 2, 3 order by 4 desc;` names the source. A runaway cron gets disabled
  in Vercel cron settings or by a hotfix PR; a restart of the project (Settings, General, Restart
  project) is the last resort and drops every live connection. **agent** to find, **owner** to
  restart.
- **Slow queries or CPU.** The Supabase Query Performance report and `get_advisors` for performance
  name the statement. An index is a file in `supabase/migrations/` in a PR, never a hand-applied fix
  under pressure ([`WORKFLOW.md`](WORKFLOW.md), the one shared database). To prove the fix holds
  under load, run `scripts/load-soak.mjs` against the fix's preview after the incident, never during
  it: a preview reads the same database, so load on it is load on the one that is already degraded
  ([`OBSERVABILITY-BASELINES.md`](OBSERVABILITY-BASELINES.md) section 2d). **agent**
- **Credentials.** The error names the variable (`lib/supabase/env.ts`). Set it in Vercel and
  redeploy. **owner**
- **Data loss, or a restore is on the table.** Go to section 7. Owner only, announced first. In
  short (read 2026-09-29): daily physical backups, about 7 days kept, **no point-in-time recovery**,
  so up to 24 hours of writes can be lost (RPO); the database comes back in about 12 minutes as a
  new project (RTO, measured), and the whole site takes longer than that, unmeasured. **Uploaded
  files have no backup at all.** Do not promise a member anything shorter than a day.

**How you know it is over.** A failed preview build re-run goes green (the control); `select 1`
answers; the Sentry rate is back under 0.5% and the group has stopped; the outbox drains (section 2
symptoms clear); and the next weekly reading shows headroom. Write the cause into the LIVE row for
the incident, not here.

---

## 5. AI outage

**Serves** no SLO row directly. Every AI surface is built to degrade to deterministic behaviour
([`AI-CONTROLS.md`](AI-CONTROLS.md)), so the thing to verify in an outage is that the fallbacks held,
and the thing to repair is whatever stops them coming back.

**What says it is happening.**

- **Nothing pages, by design.** `lib/ai/complete.ts` throws `AiUnavailableError` when no client is
  configured and every caller catches it: help search deflects to links and a human
  (`lib/ai/help-rag.ts`), a Vera turn streams an error line and the concierge falls back
  (`app/api/vera/turn/route.ts`, `lib/ai/vera/concierge.ts`), the sweep's AI triage step ships the
  deterministic report without it (`scripts/maintenance/sweep.mts`).
- **The Vera ledger goes quiet.** Successful paid rounds settle through `lib/ai/accounting.ts`;
  unknown provider outcomes keep a reservation in `ai_budget_reservations`. A weekday with no rows, or a feature pinned at its cap, is the reading:
  `select feature, count(*), sum(cost_usd) from ai_usage where created_at > now() - interval '24 hours' group by 1 order by 3 desc;`
- **The AI controls tab** at `/admin/vera-ai` (`components/admin/vera-ai/ai-controls-tab.tsx`,
  data from `app/(main)/admin/ai/load-ai.ts`): master switch state, whether the key is present,
  today's recorded spend, reserved/uncertain amounts, pending request references, and switch history.
  Unavailable accounting pauses paid requests and displays unavailable totals.
- **Sentry**, when armed: Anthropic SDK errors on the AI routes. 401 is the key, 429 is a rate limit,
  529 is the provider overloaded, 404 on a model id is a retired model.
- **A feature at its cap** pauses itself for the UTC day (`lib/ai/budget.ts`,
  `FEATURE_DAILY_CAP_USD` per feature and `GLOBAL_DAILY_CAP_USD` across all of them). That is the
  cap working, not an outage.

**What to open first.**

1. **agent** The `ai_usage` query above, then the AI controls tab.
2. **agent** `lib/ai/client.ts`: `aiEnabled()` is the key present and `AI_DISABLED` not `1`;
   `AI_GATEWAY_URL` swaps the transport. `lib/ai/usage.ts`: `aiAvailable()` layers the
   `platform_flags.ai_enabled` switch on top and fails closed on any read error.
3. **agent** `lib/ai/models.ts`: the three model ids and their prices. A tier and its price move
   together (LIVE-194).
4. **owner** The Anthropic status page and console: usage, limits, key state.

**The repair**, by cause.

- **Provider outage (529, 5xx, timeouts).** Nothing to fix here. Confirm the fallbacks are holding
  by opening help search and a Vera turn as a member. If members are waiting on timeouts rather than
  seeing the deterministic path, flip the master switch OFF on the controls tab so every surface
  takes the fallback immediately; the flip is audited in `platform_flag_events`
  (`lib/platform-flags.ts`). Flip it back ON when the status page clears. **agent** with janitor
  access, else **owner**.
- **401.** Rotate `ANTHROPIC_API_KEY` in the Anthropic console and in Vercel, redeploy. **owner**
- **Accounting failed or a request stayed pending.** Read the `ai.accounting.*` log category and
  reservation reference, then inspect its state in AI controls. Failed token quotes, switch reads or
  reservation RPCs prevent dispatch. A provider timeout or partial stream keeps the estimate charged;
  failed settlement acknowledgement also keeps the hold unless the durable settlement is already
  present. Verify the provider outcome and reconcile confirmed usage idempotently. Never assume a
  timeout was free or delete unresolved accounting to reopen the cap. Migration
  `20270346007200_ai_budget_reservations.sql` must be applied for admission. **agent** for read-only
  diagnosis; **owner** for provider usage evidence and authorized reconciliation.
- **A cap tripped.** Expected. It logs `ai.accounting.reserve_refused` (a warning, SCAN-1570), not
  `reserve_failed`, which is kept for a reservation the database could not make. Read what spent it. A legitimate day raises the cap in a PR to
  `lib/ai/budget.ts`; a runaway is exactly what the cap is for and stays paused.
- **Vera autonomous sends stopped.** The circuit breaker (`lib/ai/vera/circuit-breaker.ts`)
  disarms on a bounce or complaint anomaly and stays disarmed until a human re-arms it on the
  controls tab. Read the audit reason before re-arming. **owner**
- **Model retired.** Re-point the tier in `lib/ai/models.ts` and update its price in the same
  change. **agent**

**How you know it is over.** A fresh `ai_usage` row for the affected feature inside the hour, the
controls tab shows spend moving and no feature at cap, the Sentry AI groups are quiet, and the master
switch is ON with a switch-history entry that explains the off period.

---

## 6. Deploy rollback

**Serves** `availability.uptime` and `error-rate.requests` (both page). The rules are in
[`DEPLOY-SAFETY.md`](DEPLOY-SAFETY.md); this is the order to apply them in when production is wrong
right now. A merge to `main` is a deploy.

**What says it is happening.**

- **The Vercel deployment list:** the newest production deployment is `ERROR` or `CANCELED` (the
  previous one keeps serving), or it is `READY` and serving something broken.
- **`/api/status`** `build.commit` says which commit is live. "I merged it" is not evidence
  (`app/api/status/route.ts`).
- **Sentry**, when armed, opens a new issue tagged with the release, which is the commit SHA.
- **A `postbuild` gate failed the build:** `check:build-budget`, `check:og-trace`,
  `check:cache-budget`, `check:shell-weight`, `check:build-fanout`, `check:notfound-routes`,
  `check:editor-bundle-bytes`. The gate
  prints the fan-out that tripped it. That build did not ship, which is the gate working.

**What to open first.**

1. **agent** The deployment list and the failing deployment's build log (Vercel MCP
   `list_deployments`, `get_deployment`, `list_deployment_events`). Save the log and run
   `pnpm read:build-log <file>` (`scripts/read-build-log.mjs`): it prints the phases, the cache
   lineage and the gate readings so nobody subtracts timestamps by hand.
2. **agent** [`DEPLOY-SAFETY.md`](DEPLOY-SAFETY.md) rules 3 (control first), 4 (let it finish), 9
   (a font 404 gets redeployed before it gets debugged).
3. **agent** The merge commit on `main` and its PR, for what changed.

**The repair**, in this order.

1. **Let the failing build finish.** Cancelling destroys the log that answers the question. **owner**
   (do nothing).
2. **Run the control.** Redeploy the byte-identical commit from the Vercel deployment menu. If it
   goes green, the platform hiccuped (the 2026-08-12 font class) and you are done. **owner**, or
   **agent** through `create_deployment` on the same SHA.
3. **If a broken deployment is READY and serving:** Instant Rollback. In Vercel, open the last good
   production deployment and promote it (the Vercel MCP `request_rollback` and `request_promote`
   do the same). It moves the alias in seconds with no build. Then confirm `/api/status`
   `build.commit` is the old SHA. **owner**, or **agent** with the tool.
4. **Bring `main` back in line.** A `git revert` of the merge commit, in a PR, squash auto-merged,
   so the next merge does not redeploy the break. Never leave `main` ahead of production silently:
   crons and webhooks run whatever is deployed. **agent**
5. **Check the database is not ahead of the code.** A reverted PR that carried a migration leaves
   the column applied and the old code reading around it. Do not roll a migration back; make the
   reverted code tolerate the schema, and read `scripts/check-migrations.mjs` output on the revert
   PR. **agent**
6. **If it was a size gate:** fix the fan-out the gate printed, never the budget (rule 2). **agent**

**How you know it is over.** The production deployment is `READY`, `/api/status` `build.commit` is
the SHA you expect, the Sentry group has stopped, the next real deploy prints all seven gates green,
and the cause is an ADR in [`DECISIONS.md`](DECISIONS.md) if it taught a rule, or a row if it did
not.

---

## 7. Restore from backup

### Operational table copies

Create operational backup tables in a private, non-exposed schema where possible. If a copy must live in `public`, enable RLS and revoke **all table and column privileges** from `PUBLIC`, `anon` and `authenticated` in the same transaction as its creation, before commit. Preserve the required operator/service-role access. Do not add browser policies to an operator-only backup. Default grants can expose a newly copied table even when its name looks temporary; RLS alone does not block `TRUNCATE`.

For the exact allowlist covered by SEC-002 and SEC-014 (the two original backups plus eight separately reviewed out-of-band backups), the repeatable operator repair is [`scripts/ops/secure-frequency-backups.sql`](../scripts/ops/secure-frequency-backups.sql). Review the target and obtain database-change authorization before running it. It changes permissions only, retains the tables and rolls back if any target is missing or effective browser table or column privileges remain. Never widen its name filter without separately reviewing the newly targeted tables.

For the separately reviewed `zz_backup_alli_rae_update4_20261028` table, use [`scripts/ops/secure-frequency-backup-update4.sql`](../scripts/ops/secure-frequency-backup-update4.sql) only after this file is on main and the target project is confirmed. It retains the data and fails closed if the exact table or access postconditions differ.

After any backup creation or permission repair, inspect `pg_class.relrowsecurity`, `has_table_privilege` and `has_any_column_privilege` for both browser roles; check retained operator/service access and run security advisors. Check live catalogs as well as migration parity: operational copies can exist outside the migration ledger. No private-row reads are needed for these permission checks.

**Serves** no SLO row. This is the section for a bad write, a dropped table, a migration that
destroyed data, or a project that is gone. Section 4 is for a database that is slow or refusing;
come here only when the data itself is wrong or missing. Owner only, and announced first: the
database is the whole product, and local, preview and production are one Supabase project
([`WORKFLOW.md`](WORKFLOW.md)). Decided in [ADR-1625](DECISIONS.md) under OWN-082.

**The facts, read 2026-09-29** from the owner's dashboard screenshots (Database, Backups) and timed
in one rehearsal the same day, with the restored copy checked by read-only SQL. Re-read them when the
plan or an add-on changes.

| Fact | Value | How it was read |
|---|---|---|
| Project | Frequency Community, `azsqfeonabsbmemvddqd`, us-west-2, Postgres 17 | dashboard |
| Plan | Pro (organisation) | dashboard, billing |
| Backup tier | Scheduled backups, **daily, physical**, taken about 11:45 to 11:51 UTC | Backups page |
| Retention | 8 backups listed (22 to 29 Sep 2026), so about **7 days** | Backups page |
| Point-in-time recovery | **Not enabled** ("available as an add-on"). Owner ruling: daily is enough for now; revisit at 1,000 profiles or when paid orders are regular, whichever is first ([ADR-1625](DECISIONS.md)) | Backups page; ruling 2026-09-29 |
| RPO | **Up to 24 hours.** Shown in the rehearsal: the copy from the 11:48:49 UTC backup held 745 migration ledger rows ending at `20270345009410`; production held 748 ending at `20270345009700`, because 9500, 9600 and 9700 were applied at 16:28 UTC, after the backup | rehearsal, SQL |
| RTO, database | **12 minutes**, click to ready: Restore to new project clicked 18:14 UTC (11:14 PDT), project ready 18:26 UTC | rehearsal, timed |
| RTO, whole site | **Longer than 12 minutes and not measured.** The steps under "Not restored" below are all manual | not rehearsed |
| Storage files | **No backup exists.** "Database backups do not include objects stored via the Storage API." The `storage.objects` rows come back; the files they describe do not | Backups page |
| Cost of a restore | The new project bills at the same compute ($14.83 a month shown) for as long as it exists | restore dialog |

The rehearsal copy ("Frequency Temp", `wfgnxpvxddrzqyykrktn`) matched production where it should,
checked at 18:39 UTC: 60 profiles (equal), newest profile 2026-09-27 16:48 (equal), 526
`storage.objects` rows (equal, metadata only), database 255 MB against production's 261 MB.

**What says it is happening.**

- **Nothing pages.** No signal in this repo detects a bad write, a dropped table or a deleted file.
  It arrives as a member report, an empty page that had content yesterday, or a migration PR whose
  author says "that dropped more than I meant".
- **The migration ledger is the fastest timeline.** `select version, name from
  supabase_migrations.schema_migrations order by version desc limit 10;` says what ran and in what
  order; `scripts/check-migrations.mjs` compares it with `supabase/migrations/`.
- **The Backups page** (Database, Backups, Scheduled backups) lists the backups that exist and when
  each was taken. That list is the menu: the newest backup older than the damage is the one to use.

**What to open first.**

1. **owner** Database, Backups in the Supabase dashboard for project `azsqfeonabsbmemvddqd`. Note
   the time of the newest backup taken before the damage.
2. **agent** The ledger query above, and the merged PRs since that backup, for what the restore
   will undo. Every write after the backup is lost, not only the bad one.
3. **agent** Decide whether a restore is the right tool at all. A few wrong rows are usually a
   forward fix: read the rows out of a restored copy (steps 1 to 4 below, then stop) and write them
   back to production in a reviewed migration or a one-off script. Only a broken or missing project
   justifies moving the site.

**The repair.** Always restore **to a new project**. Never click **Restore** beside a backup in the
Scheduled backups list, during a rehearsal or otherwise: that restores in place and **overwrites
production**, losing every write since that backup with no way back.

1. **owner** Database, Backups, then **Restore to new project**. Pick the backup. Keep the region
   (us-west-2) and the same compute. Read the dialog: it lists what does not come across (below).
   Confirm and note the clock time.
2. **owner** Wait for the new project to report ready. Measured: 12 minutes on 2026-09-29, for a
   261 MB database.
3. **agent** Prove the copy is the backup you meant with read-only SQL on the new project: `select
   count(*) from profiles;`, `select max(created_at) from profiles;`, `select count(*) from
   storage.objects;` and the ledger query above. Compare with production and with the backup time.
4. **agent** List the migrations applied after the backup (in `supabase/migrations/`, not in the
   copy's ledger). They must be re-applied in version order before code that expects them is
   pointed at the copy.
5. **owner** Only if the site is moving to the copy, reconfigure by hand everything the restore does
   not carry:
   - **Vercel environment:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and
     `SUPABASE_SERVICE_ROLE_KEY` (the three `lib/supabase/env.ts` reads) set to the new project's URL
     and keys, then redeploy. GitHub's `SUPABASE_PROJECT_REF` variable and `SUPABASE_ACCESS_TOKEN`
     secret for the CI and maintenance reads.
   - **Auth settings and keys:** site URL, redirect URLs, providers, SMTP and email templates. New
     keys mean every member is signed out and signs in again. The confirm, sign-in link and reset
     emails are checked in at `supabase/templates/` (built by `lib/auth-email-templates.ts`, SCAN-1372):
     paste each file and its subject from `supabase/config.toml` into Authentication, Emails.
   - **Edge Functions:** redeploy `supabase/functions/embed`.
   - **Extensions and database settings** that are not in a migration.
   - **Storage:** bucket settings, and the files themselves, which exist nowhere else in Supabase
     (restore them from R2, below). Rows that
     store absolute image URLs name the old project's host or the `api.frequencylocal.com` custom
     domain, so the custom domain has to move to the new project for them to resolve.
   - **Read replicas**, if any are ever added.
6. **owner** After a rehearsal, **delete the new project** the same day (Project Settings, General).
   It bills at production's compute for as long as it exists, and a paid-tier project cannot be
   paused.

**Not restored**, per Supabase's own restore dialog and Backups page: storage objects (the files) and
storage settings; Edge Functions; auth settings and API keys; database extensions and settings; read
replicas. Database backups do not include objects stored via the Storage API, so there is no copy of
an uploaded file anywhere in Supabase. OWN-084 is the ruling on paying for one: the nightly R2 copy
(HYG-144, below) is that copy once OWN-088 has set it up.

**Rehearse** once a quarter, the next before launch day (2026-12-21), and again whenever the plan,
the compute size or the point-in-time add-on changes. A rehearsal is steps 1 to 4 and 6 against the
newest backup: about half an hour of the owner's time, and the compute for the hour or so the copy
exists. Write the new timings into the facts table with the date.

**How you know it is over.** The site serves from the project you chose, `/api/status` answers, a
member can sign in, the ledger query shows every migration in `supabase/migrations/` applied, and
the cause is an ADR in [`DECISIONS.md`](DECISIONS.md) or a row. After a rehearsal: the scratch
project is deleted and no longer bills.

### The off-Supabase nightly dump (HYG-258)

**What exists.** `.github/workflows/db-backup.yml` runs nightly at 10:17 UTC in the `db-backup`
environment (gated by the repository variable `BACKUP_ENABLED`). It runs `pg_dump` 17 on the
`public`, `private`, `auth`, `storage` and `supabase_migrations` schemas, gzips the dump,
encrypts it with `age` to the owner's public key, and uploads it to the R2 bucket named by the
`BACKUP_S3_BUCKET` secret under `prod/YYYY/MM/frequency-prod-<UTC>.sql.gz.age`. The private key
never touches GitHub. It lives on the owner's machine; keep a second copy in a password manager. This copy
survives a lost Supabase account, which the dashboard backups above do not. A failed run is a
red workflow, and GitHub emails the repository admins.

**Restore it.** **owner**: only the owner holds the key.

1. Download the newest `.sql.gz.age` from the bucket (Cloudflare dashboard, R2, the bucket,
   `prod/`, the file's menu, Download).
2. Get an **empty** Postgres 17: a new Supabase project, the `supabase/postgres` 17 image, or
   Postgres.app 17 (prebuilt, includes pgvector and PostGIS; Homebrew cannot build Postgres on
   Intel Macs).
3. On a plain Postgres (not Supabase), create the Supabase roles first (`anon`, `authenticated`,
   `service_role`, `supabase_admin`, `supabase_auth_admin`, `supabase_storage_admin`,
   `authenticator`, `dashboard_user`, `pgbouncer`, all `NOLOGIN`).
4. Create `vector`, `postgis` and `pg_trgm` in schema **`public`**, because that is where production
   keeps them. In `extensions` instead, `events` (a `geography` column) and every table that depends
   on it fail to load. `pgcrypto`, `btree_gist`, `uuid-ossp`, `citext` and `unaccent` also have
   to exist.
5. Decrypt straight into it, with no plaintext copy on disk:
   `age -d -i key.txt frequency-prod-<UTC>.sql.gz.age | gunzip | psql "$TARGET_DB_URL"`.
   Expect a few "already exists" errors on a Supabase target, and nothing else.
6. Check: count the public tables and compare `select max(version) from
   supabase_migrations.schema_migrations` with production or the newest file in
   `supabase/migrations/`.

**Drill record.**

HYG-258 restore drill passed: 2026-12-27. The 2026-12-27 14:26 UTC dump (35.7 MB encrypted, 275 MB
plain) decrypted on the owner's Mac with age 1.4.0. It was loaded into a throwaway Postgres.app 17.12
cluster (local socket only), using steps 3 to 5, in about 20 seconds. All 506 tables and 507 data
blocks loaded: 469 public tables, profiles 109, spaces 83, events 833, auth.users 108, migration
ledger 1068 rows ending `20270404190000`. The drill found two gaps, both fixed in the same change:
the dump left out schema `private` (about 400 policies and triggers call its helpers, so only 144
policies came back), and the extension-schema note in step 4. The cluster was deleted afterwards.

### Storage files: the R2 copy

**What exists.** A nightly cron, `storage-backup` (05:20 UTC, `app/api/cron/storage-backup`,
HYG-144, [ADR-1693](DECISIONS.md)), copies every Storage object changed since its last run, in
every bucket including the private ones, to the Cloudflare R2 bucket named by `R2_BACKUP_BUCKET`,
under the key `<bucket>/<path>`. So `avatars/<uid>/a.png` in Supabase is `avatars/<uid>/a.png` in
R2. It keeps the **latest version** of each file only, and it **never deletes**: a file removed
from Storage stays in R2. Until the four `R2_*` variables are set (OWN-088) the job is inert and
there is no copy.

**Is it running.** Each run logs one line in Vercel: `cron.storage_backup.counts` (copied, bytes,
`stopped`, `more`), `cron.storage_backup.inert` (names the missing variables), or
`cron.storage_backup.failed` (names the object, `failed_key`). The cursor is one row:
`select value, updated_at from platform_settings where key = 'storage_backup_cursor';` Its `at` is
the change time of the last file copied. A file changed after that is not in R2 yet. The job is
not on a Healthchecks check (the 20-check plan is full; `CRON_UNMONITORED` in
`lib/observability/slos.ts`), so read the log line; nothing pages.

**Restore one file.** **owner**, or **agent** with the R2 token.

1. Find the key: the Storage bucket id, a slash, then the object path (the `name` column of
   `storage.objects`, or the part of a public URL after `/object/public/`).
2. Download it: Cloudflare dashboard, R2, the backup bucket, search the key, Download. Or with any
   S3 client:
   `aws s3 cp "s3://$R2_BACKUP_BUCKET/<bucket>/<path>" ./file --endpoint-url "https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com"`.
3. Put it back at the **same bucket and path**: Supabase dashboard, Storage, the bucket, upload
   into that folder (replace if asked), or a one-off script with the service-role client calling
   `storage.from(bucket).upload(path, file, { upsert: true })`. The same path means every row and
   URL that named the file resolves again with no data change.

**Restore a bucket.** **agent**. `aws s3 sync "s3://$R2_BACKUP_BUCKET/<bucket>/" ./restore/<bucket>/`
with the same endpoint, then a one-off script that uploads each file to the same path with
`upsert: true`. After a database restore to a new project (the steps above), do this for every
bucket: the restored `storage.objects` rows describe files the new project does not have.

**Rehearse** by restoring one file to a scratch path and opening it. HYG-144's verify is the first
such record.

HYG-144 storage restore drill passed: 2026-12-27. `site-media/page-hero/circles/1782408832384.jpeg`
(214,214 bytes) was downloaded from the R2 copy through the Cloudflare dashboard. Its sha256 matched
the live file. It was uploaded through the Supabase dashboard to the scratch path
`site-media/restore-drill/`, and its public URL then served `image/jpeg` 1600×1068 with the same
sha256. The scratch copy stays at that path as the drill's evidence.

**Setting it up (OWN-088, owner).** Create the R2 bucket; create an R2 API token with Object Read &
Write on that bucket only; set `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and
`R2_BACKUP_BUCKET` in Vercel Production and redeploy. The first nights copy everything that exists
(1.5 GiB and 500 files a night at most), then only what changed.

## 8. Design switch and Frequency deployment

Use `NEXT_PUBLIC_SITE_DESIGN=frequency` explicitly for every site build, including local,
Preview and Production builds. This build-time value selects the platform design; changing
configuration requires a rebuild. Do not depend on missing-value behavior. Code:
`lib/theme/design.ts`; asset generation: `scripts/write-design-assets.mjs` in `prebuild`.
Background: [ADR-1737](DECISIONS.md), ADR-1740 and ADR-1747.

**Build and verify.**

1. Confirm the build scope has `NEXT_PUBLIC_SITE_DESIGN=frequency`. Keep that value set during
   fixes, promotions and rollbacks. Do not select DAWN or unset the variable as a recovery step.
2. Build the intended commit. Verify the generated `app/themes/active/` imports point to
   Frequency stylesheets, `lib/theme/design-fonts/active.ts` exports Frequency fonts, and
   `public/manifest.json` matches `designDef('frequency').chrome.light` in `lib/theme/design.ts`.
   These generated assets must agree with the runtime design; do not restore DAWN stubs before
   committing a Frequency build.
3. Require the normal build and deployment gates. Review `check:shell-weight` and
   `check:build-budget` without raising budgets to accommodate a failure
   ([`DEPLOY-SAFETY.md`](DEPLOY-SAFETY.md), rule 2). Use the configured Enhanced build machine.
4. Review the Preview in light and dark on `/`, `/features`, `/vision`, `/pricing`, `/join`,
   and the authorized member and operator routes relevant to the change. Confirm
   `<html data-design="frequency">`, the manifest colors, fonts and stylesheet loading.
   Check `/the-quest` redirects to `/features#f-zaps` and `/the-lab` to `/vision`.
5. Deploy the reviewed commit through the normal release process. Confirm `/api/status`
   `build.commit` identifies that commit and the production home page carries
   `data-design="frequency"`. Run `node scripts/probes/frequency-go-live.mjs` with the
   matching source checkout. Exit 79 means public evidence was unavailable; it is not a pass.

**Roll back.** Use the normal deployment rollback procedure in section 6, selecting a previously
verified Frequency deployment. A promotion or rollback serves the assets built into that deployment;
changing an environment variable does not rebuild it. Confirm its commit, `data-design`, manifest,
fonts and stylesheet assets after rollback. If no suitable Frequency deployment is available,
revert the faulty change in source and rebuild with `NEXT_PUBLIC_SITE_DESIGN=frequency`.
Never recover by promoting a DAWN deployment, unsetting the design variable, or setting it to `dawn`.
Keep the existing Frequency destinations for cached `/the-quest` and `/the-lab` redirects.

**Completion evidence.** Record the deployed commit, reviewed Frequency surfaces, asset checks,
probe result and normal deployment health observations. Historical DAWN fixtures may remain as
regression evidence; they are not a supported site deployment or rollback target.

---

## Space email pilot readiness

Before asking an owner to test a Space email, run `pnpm email:readiness --json`. This command reads local source/schema contracts and configuration **presence** only. It performs no delivery, database query/write, consent conversion or DNS change. A zero exit means those local contracts exist; it never means the provider or real mailbox is ready. The report explicitly lists missing live observations.

To reconcile a prior authorized read-only aggregate query, provide `--observations aggregate.json` containing only `observedAt` (ISO date or timestamp), `provenance` (`read-only-aggregate`), `spaceId`, boolean `active`/`emailEnabled`, integer `contacts`, and `consentCounts` with integer `subscribed`/`unsubscribed`/`unknown`. Counts must sum to contacts. Date-only evidence is marked with date precision; the command never claims it performed a fresh query. Recipient addresses, message bodies and unknown fields are refused. Store redacted resulting evidence in the review/report, not an implementation-status document.

Unknown and denied consent count as marketing exclusions. Granted consent is only an upper bound until address validity, deduplication, topic mutes and global/Space suppression are checked. Do not turn imports into subscribed contacts. The owner selects one isolated test recipient explicitly; the readiness command has no send action. Observe the resulting authenticated headers, provider delivery and correctly scoped inbound/answered reply separately. Production provider domains, quota, webhook subscription and environment overrides require authorized account inspection; missing evidence remains `not-observed`.

### Space email rollout switches (EMAIL-002, EMAIL-003, EMAIL-013)

Three env switches, all off by default, all read through `envFlag` (`1` / `true` / `on`). The migrations behind them are applied in production; the switches are what stay off. Turn one on in Vercel Production only when its row's open evidence is in, then redeploy.

| Switch | Turns on | Gate before turning it on | Turn it off |
|---|---|---|---|
| `EMAIL_ATOMIC_BRIDGE_ENABLED` | Bridged replies write message, intent and queue job in one RPC | EMAIL-002 concurrency proof; the CRM timeline mirror is written for bridged replies | Unset. Committed queue jobs still drain. |
| `EMAIL_PROVIDER_ACCEPTANCE_ENABLED` | Each send records provider acceptance in `email_provider_attempts` before it counts as sent | EMAIL-003: one observed real send carries a provider id | Unset. Jobs already attempted keep the ledger (sticky per job). |
| `SPACE_EMAIL_REPLY_ALIASES_ENABLED` | New Space threads get tenant reply aliases | EMAIL-013, below | Unset. Issued aliases still route. |
| `SPACE_INBOX_ADDRESSES_ENABLED` | Every Space can set up `hello@<slug>.<root>`: the Settings card, provisioning, the outbound From | EMAIL-022, below | Unset. Verified addresses still receive. |

**A bridged reply refused as a legacy receipt (SCAN-1572).** With the atomic bridge on, a staff reply whose Message-ID an older path already recorded (the append-first bridge, or a reply held and sent by hand) is never resent. The webhook acks it instead of asking for redelivery. Already on its own thread: the log says `bridge reply already on its thread from an earlier path` and Sentry gets a warning tagged `failsafe:bridge-legacy-receipt`; nothing to do. On another thread: the reply's thread gets one internal note asking the agent to send it from Frequency, the log says `bridge reply held`, and Sentry gets an error with the same tag. Open the thread named in the Sentry event and check the person got an answer.

### Space Autopilot switch (EMAIL-134)

`SPACE_AUTOPILOT_ENABLED` defaults off (`envFlag`). On, every new Space is created with seven follow-ups (`lib/spaces/autopilot-starters.ts`): a welcome (on a follow, EMAIL-136), you're in (on an RSVP), a reminder the day before, thanks the morning after, a check-in two days after a booking, a time-to-rebook nudge when the person's usual gap between visits has passed (two visits or more, a gap of 7 to 59 days), and a win-back 60 days after the last visit (EMAIL-138). A finished follow-up runs again for the next moment (EMAIL-137), and a new booking moves a waiting rebook or win-back to the new visit's date. Each is a sequence in Ask me first (`approval_mode = 'ask'`, `autopilot_kind` set) with an enabled rule on `space.followed`, `rsvp.created` or `booking.created`. The same switch shows the follow note (`lib/spaces/follow-note.ts`) before a follow is confirmed; only then does the follower land in the Space CRM as subscribed, with that note as their permission record (`contactFromFollow`). Off, a follow is a plain follow: no contact, no email. Nothing sends until the owner says yes, or 48 hours pass (`lib/spaces/drip-approval.ts`). Every send still goes through the drip runner's gates (suppression, consent, caps, quiet hours, stop rules).

The same switch shows the Autopilot section at the top of a Space's Automation page (EMAIL-139, `components/spaces/automation/autopilot-panel.tsx`, never on the root Space): six rows over the starter sequences (`lib/spaces/autopilot-rows.ts`), a preview, and for an existing Space **Turn on Autopilot** / **Add N more**, which runs the provisioner narrowed by `readStarterFacts` (hosts events, takes bookings). Autopilot sequences are flipped by `setAutopilotSequences` and do not pass the active-automations meter.

**Gate before turning it on**, in order: (1) migration `20270404190000_space_drip_ask_me_first.sql` applied in production (EMAIL-132); (2) the no-send window is over (no Space sends Dec 23 to Jan 4); (3) staff pilot: create a Space with the switch on in Preview, RSVP to one of its events and see one waiting email under Automations, "Waiting for your OK"; (4) then 5 Spaces, then everyone. Turning it off stops new Spaces getting starters; starters already created stay, and their owners can turn each one off.

**Waiting for your OK notice (EMAIL-141).** With `SPACE_AUTOPILOT_ENABLED` on, after each drip pass the owner of every Space whose ask-first emails just started waiting gets ONE push and ONE bell row (`space.approval` in `lib/notifications/registry.ts`, `lifecycle`, so their own push and in-app switches decide; `lib/spaces/approval-notice.ts`). The push names the subject, never the address; the bell names the person. Both open the Automation page at `#waiting`. A lost notice is logged `cron.space_drips.approval_notice_failed` and changes nothing about the email.

**Send from the notice, and Undo (EMAIL-142).** When a pass holds exactly one email for a Space, its push carries **Send** and **Review**. Send makes the service worker (`public/sw.js`) POST `/api/spaces/approval` with the owner's own session (the route establishes the caller, then the same `answerDripApprovalAction` the page uses checks `requireAutomationEditor`), then shows "On its way to 1 person" ("Goes out in 10 seconds.", EMAIL-236) with **Undo** for 10 seconds. An answerable push always carries both buttons, even if the payload left them off. Any answer, from the notice or the page, sets `next_run_at` 15 seconds out (`APPROVAL_UNDO_MS`: the 10 the screen counts plus 5 for the round trip) and keeps `held_at`, so Undo (`undoDripApproval`) puts the email back on hold exactly as it was. A failed tap (signed out, too late, offline) opens the waiting list instead.

**Let go, and the phone card (EMAIL-143).** An email nobody answers in 48 hours passes by as before, and now keeps `context.let_go = { step, at }` (`withLetGo`); the Automation page counts the last 7 days (`recentLetGo`) and says "N emails were let go this week ... Nothing was sent." The owner's first Send on the page fires `frequency:approval-yes`, which shows the one-time device card (`DeviceNudge` context `approval`: install on a phone that can, or turn on notifications; once per device, never on a first visit).

**Send on its own (EMAIL-140).** `SPACE_AUTOPILOT_SEND_OWN_ENABLED` defaults off. On, the Autopilot section shows **Ask me first / Send on its own**; choosing the second opens a sheet ("You have said yes to N of the last M", read from the `answered` mark the approval answer now leaves in the enrollment context) and sets `approval_mode = 'auto'` on that Space's Autopilot sequences only (`setAutopilotModeAction`). Going back to Ask me first works with the switch off. The runner (`lib/spaces/drip-runner.ts`, `autopilotOwnGate` in `lib/spaces/autopilot-own.ts`) keeps three limits on any Autopilot email that sends without asking: up to 25 a day per Space (counted from `space_drip_enrollments.last_sent_at`, which every Autopilot send now stamps, since the Space's local midnight), never 8 PM to 7 AM in `spaces.time_zone` (held to 7 AM, spread over 45 minutes; counted as deferred, not stalled), and when 4 of the last 20 Autopilot recipients are on `email_suppressions` for a bounce or spam report, it switches every Autopilot sequence of that Space back to `ask` and logs `cron.space_drips.autopilot_stopped_itself`; the page then shows why. An unreadable count or zone waits an hour (fail closed). **Gate:** Autopilot itself on and piloted (above); one staff Space switched to Send on its own for a week with its sends checked against the 25 and the quiet hours; then 5 Spaces, then everyone.

**Tell your people (EMAIL-144).** `SPACE_TELL_PEOPLE_ENABLED` defaults off. On, a viewer who can manage an upcoming, not cancelled event hosted by a Space sees **Tell your people** beside Manage, and the sheet opens on its own once per event per device (`localStorage` `frequency.tellPeople.<eventId>`). It shows a plain draft (`tellPeopleDraft`), the Space's campaign audience count (`audienceCount(spaceId, {})`: the same consent filter every campaign uses, so unsubscribed, bounced, spam-marked and do-not-contact people are never counted), and when the email would go: the first 8 AM in the Space's zone that is at least 2 hours away and 12 hours before the event, else in 10 minutes (`tellPeopleSendAt`). The button creates a campaign and schedules it through the normal campaign actions (`createSpaceCampaign`, `scheduleSpaceCampaign`: the email check, caps, plan gates, footer and unsubscribe all apply), and posts the same words as an announcement on the Space wall. With nobody subscribed it offers the post only. Nothing sends Dec 23 to Jan 4 because the switch stays off. The same switch shows the sheet on a Shop item's edit page (`settings/shop/items/<id>`) for the Space team once the item is live and public, not a service (EMAIL-145, screen S3c): it opens on its own right after Add (`?added=1`), drafts "Something new on the shelf" with the price (`tellPeopleProductDraft`), and emails at the next 8 AM at least 2 hours away (`tellPeopleSendAt` with no event). **Gate:** campaigns already live for that Space; one staff event, the scheduled campaign checked in Email before its send time; then 5 Spaces, then everyone.

**Vera writes the note (EMAIL-149, ADR-2043).** `EMAIL_VERA_COMPOSE_ENABLED` defaults off. On, the Tell your people sheet asks `writeTellPeopleNote` once when it first opens: it re-reads the event (user-scoped client, must be hosted by that Space) or the product (must be the Space's own), and Vera (Haiku, feature `tell-people`, $1/day, the per-Space cap and the per-person rate limit) writes a subject and a short body from those facts only. `parseTellNote` drops anything with a dash, a placeholder or no JSON and adds the link when missing; on any failure the plain note stays. The host's edits always win, and only their tap schedules or posts. **Gate:** Tell your people on and piloted; ten staff drafts read for invented facts; then 5 Spaces, then everyone.

**Email Home (EMAIL-150).** `EMAIL_HOME_V2_ENABLED` defaults off. On, a bare visit to `/spaces/<slug>/settings/email` renders Home (`lib/spaces/email-home.ts` folds the existing gated, fail-safe loaders: campaigns, Autopilot approvals waiting, outcomes, Autopilot rows, reach on a first visit). Every Home row links into an existing surface; `?edit=`, `?to=`, `?new=1`, `?start=<kind>` and `?view=all` open the writer exactly as before, so no saved link changes. Nothing sends from Home. **Gate:** staff Spaces for a week with the page loading clean, then 5 Spaces, then everyone. Off again restores the old page at once.

**One Emails list (EMAIL-151).** Same switch. `?view=emails` lists campaigns and every sequence email together (`lib/spaces/email-list.ts`: campaigns, sequences, linked replies, and `campaignClicks` in `lib/spaces/email-analytics.ts`, distinct clicked sends per campaign, gated and fail-safe). Filters and search run in the browser over that one read. Rows only link to where each email lives; nothing writes from the list.

**Email Results (EMAIL-153).** Same switch. `?view=results` reads sent campaigns, outcomes (90 days, last click within 7 days), `campaignClicks` and linked replies (`lib/spaces/email-results.ts`), and leads with what emails brought. Read only.

**Email Audiences (EMAIL-154).** Same switch. `?view=audiences&aud=<key>` lists every list a Space can email (`lib/spaces/email-audiences(-core).ts`: `all`, `members`, `tier:`, `seg:`, `circle:`, `event:`, `tag:`) and counts each with the composer's own eligibility read (`readAudienceEligibility`, marketing bar), so suppressed, unsubscribed and do-not-contact people are already out. "Email these people" opens the writer with `?to=<key>`; saved audiences and tags preset only when the Space lists them. Read only.

**Email Settings (EMAIL-155).** Same switch. `?view=settings` shows Look (links to Style and Design), Sender (the owner's `EmailIdentitySetup`), the safety rules (`lib/spaces/email-settings-core.ts`, facts only, no toggles) and the per-Space kill switch. Turning email off asks first (`EmailOffSwitch`, `setSpaceEmailEnabled(..., false, false)`), naming the scheduled emails and switched-on sequences it stops; turning it back on goes through `EmailEnableCard` with the anti-spam promise.

**Email tabs (EMAIL-156).** Same switch. The strip is six tabs (Home, Emails, Sequences, Audiences, Results, Settings). The old addresses keep working and light the tab they live under: `/marketing` (Design) and `/settings/email-style` (Style) light Settings, `/settings/automation` lights Sequences. Switch off, the old Campaigns / Design / Style strip returns. The Space console menu rows are unchanged (no menu debt).

**Emails row menu (EMAIL-157).** Same switch. Each campaign row on `?view=emails` has a ··· menu (now the Email app's Emails screen, `components/frequency/email/emails.tsx`, EMAIL-209; choices from `emailRowActions` in `lib/spaces/email-list-core.ts`): See results (sent), Duplicate (`duplicateSpaceCampaign`, a new draft with the same words, kind and saved audience), Move to drafts (scheduled, the existing `cancelScheduledSpaceCampaign`), Delete (`deleteSpaceDraftCampaign`, the write matches only `draft` / `failed`). All behind the campaign editor gate; nothing sends. Resend to people who did not click is not built (no audience rule names them yet).

**Moments (EMAIL-158).** Needs `EMAIL_HOME_V2_ENABLED` and `EMAIL_MOMENTS_ENABLED`. Home reads the Space's hosted events in the next 14 days as the caller (`lib/spaces/email-moments.ts`), counts going with `goingCountsByEvent`, and offers up to three with room left (`buildEventMoments`, pure). Review and send calls `draftEmailFromAsk` with the moment's facts when `EMAIL_VERA_COMPOSE_ENABLED` is on (a campaign DRAFT, ADR-2044), else opens `?start=event`. Not now is stored on `spaces.preferences.emailMomentsNotNow` (last 60, `setMomentNotNow`, editor gate), so no table and no daily job: moments are read live on each Home visit. Nothing sends. **Gate:** a week on staff Spaces with Home loading clean, then 5 Spaces, then everyone.

**One inbox (EMAIL-159).** `MESSAGES_UNIFIED_ENABLED` defaults off. On, a bare visit to `/spaces/<slug>/crm/conversations` renders Messages (`lib/comms/space-messages.ts`: `listWorkspaceConversations` pinned to the Space, plus `listSpaceBookings` when the Space takes bookings; chips from `threadKind` in `lib/comms/messages-core.ts`, using `metadata.relay_source` for contact form and questions). Rows open the thread in the full inbox (`?id=`), so replies, Vera drafts and follow-ups are unchanged; `?view=inbox` or any filter shows the full inbox. Read only. **Gate:** staff Spaces for a week, then 5 Spaces, then everyone.

**Vera replies in Messages (EMAIL-160).** `MESSAGES_VERA_REPLY_ENABLED` defaults off and needs `MESSAGES_UNIFIED_ENABLED`. On, a waiting email thread in Messages shows Write a reply: `writeSpaceConversationReplyAction` reads the thread without private notes, the Space's about, active services with prices and the Offer times block, and `lib/ai/reply-draft.ts` (feature `reply-draft`, Haiku, $1/day) returns Reply ready or This one is yours. `parseReplyDraft` drops any dollar amount or link not in those facts, dashes and placeholders. Send is the inbox's own `sendSpaceConversationReplyAction`. To stop it, unset the switch. **Gate:** owner ruled yes (ADR-2045); staff Spaces for a week, then everyone with Messages on.
**Phone email writer (EMAIL-163).** Retired 2026-12-28 (EMAIL-208): the old writer and its `EMAIL_EDITOR_V2_ENABLED` switch are deleted. The Email app writer (`components/frequency/email/editor.tsx`, EMAIL-192) is the phone and desktop writer for every Space; nothing reads the switch, so it can be removed from Vercel.

**Desktop email writer (EMAIL-164).** Retired 2026-12-28 (EMAIL-208) with the phone writer above; the Email app writer stands in.

**Preview line (EMAIL-165).** Both new writers save a Preview line to `campaigns.preheader` (existing column, no migration; one line, 150 characters). `renderCampaignHtml` passes it to the shell's hidden preheader on the test send, Send now (`sendSpaceCampaign`) and the scheduled cron (`campaigns-send-due.ts`); Duplicate copies it. Empty means the inbox shows the first words, exactly as before, so every existing campaign renders unchanged. No switch of its own: it is only writable from the EMAIL_EDITOR_V2_ENABLED writers.

**Plain or Theme look (EMAIL-168).** The Email app writer always offers Plain or Theme (its `EMAIL_PLAIN_LOOK_ENABLED` switch was retired 2026-12-28, EMAIL-208, with the old writer). Migration `20270404210000_campaign_look.sql` adds `campaigns.look` ('theme' default, or 'plain'). The look is read on its own (`readCampaignLook` in `lib/spaces/campaigns.ts`, `campaignLook` in `campaigns-send-due.ts`), never in `CAMPAIGN_COLS`, so a database without the column sends Theme instead of failing. Plain passes `plain` to `emailDocumentShell` (`lib/email-studio/shell.ts`): no wash, header, hero or card; the footer and one-click unsubscribe are the same builder on both looks (pinned by `lib/spaces/campaign-look.test.ts`). To stop it, unset the switch; a campaign already set to Plain keeps sending Plain until set back.

**Email side nav (EMAIL-176).** `EMAIL_FRAME_V2_ENABLED` defaults off. On, `SpaceEmailTabs` (`components/spaces/email/space-email-tabs.tsx`), whenever a page passes `view`, renders the six places as a side nav from 1024px up (screen C02) and keeps the tab strip below that. The nav carries `data-email-frame-nav`, and one hoisted `<style>` rule turns its parent into two columns, so no page or template markup changes and the core theme CSS is untouched. To stop it, unset the switch. **Gate:** staff on Frequency and Daniel Tyack for a day, then everyone.

**Vera in the designer (EMAIL-187).** `EMAIL_DESIGNER_VERA_ENABLED` defaults off and also needs `EMAIL_VERA_COMPOSE_ENABLED`. On, the Space email designer (`/spaces/<slug>/marketing?open=<id>`) shows Checks, Design and **Vera** in its side panel (screen D3, `components/admin/email-studio/designer/vera-panel.tsx`). The owner asks for anything; `suggestEmailParagraph` (`lib/spaces/email-paragraph-actions.ts`, gated on editing the Space) returns one paragraph from `lib/ai/email-paragraph.ts` (Haiku, feature `email-paragraph`, its own daily cap in `lib/ai/budget.ts`). It shows in a dashed card and only **Use this** puts it in the email; nothing saves or sends from Vera (ADR-2044). The admin Email Studio has no Vera tab. To stop it, unset the switch. **Gate:** staff on Frequency for a day, then everyone.
**New audience (EMAIL-186).** Always on in the Email app's Audiences (`components/frequency/email/audiences.tsx`); the old `EMAIL_AUDIENCE_EDITOR_ENABLED` switch and `audience-editor.tsx` were retired 2026-12-28 (EMAIL-209). **New audience** sits above the lists and **Edit rules** on a saved audience (screen D7b). Rules are the ones a send can resolve: one of an event, a Circle or a membership (the filter's one member list) plus a tag (`lib/spaces/email-audience-rules.ts`). It saves a Space segment through `createSpaceSegment` / `updateSpaceSegment`, so no new table; the live count is `previewSpaceAudience` at the marketing bar, so unsubscribed, bounced, spam and do not contact people stay out. **Gate:** staff on Frequency for a day, then everyone.

**Email app (EMAIL-190).** `EMAIL_APP_ENABLED` defaults off. On, `/spaces/<slug>/email` opens the Email app rebuilt from the handoff canvas ("Email system redesign"): its own full-screen frame (`components/frequency/email/frame.tsx`: icon rail, Email nav with the Home count, Space switcher, five tabs on a phone) and Home (D1 / P1 and their states). The styles are the canvas's `email.css` through the design installer (`app/themes/frequency/kit-email.css`, `KITS.email`) plus `email-pages.css`; the member shell steps aside (`lib/nav/console-route.ts`). Access is the old Email page's (managers and staff previewing, 404 otherwise, writes on `canEditProfile`); nothing sends from Home, and a Space whose email is off says so and links to the consent box. Places not rebuilt yet (Emails, Sequences, Audiences, Results, Settings, the writer) still open their old pages (`EMAIL_APP_BUILT` in `lib/spaces/email-app-core.ts`). To stop it, unset the switch. **Gate:** stays off until every screen group lands, then staff on Frequency for a day, then everyone, then the old Email routes redirect here.

**Email app is the only email screen (EMAIL-204).** `EMAIL_APP_ENABLED` is retired: `emailAppEnabled()` returns true, so every manager and staff previewer gets the app, and the old Email page, the Space profile's Email panel (`EmailBody`) and Manage Marketing open it. Only a plan-locked Space still reads the old page's lock notice. To pull the app back, revert this row's PR; there is no switch.

**Email app: Emails (EMAIL-196).** Same switch. `/spaces/<slug>/email/emails` is canvas D2 / P2 (`components/frequency/email/emails.tsx`) over the old read (`loadEmailList`) and the old guarded row actions; the nav and the phone tab open it. Nothing new sends.

**Email app: the writer (EMAIL-192).** Same switch. `/spaces/<slug>/email/write/<id>` (and `/write` for a new one) is canvas D3 / D4 and P3 to P5 (`components/frequency/email/editor.tsx`, hook `use-email-editor.ts`): one block editor over the node document, autosave through `saveSpaceEmailDraft` (now refuses sent or sending emails), checks from `checkSpaceEmailDraft` (the same `checkOutgoingEmail` the send runs), test send through `sendSpaceTestEmail`, Plain or Theme through `setSpaceCampaignLook` (the compile now honours Plain). Only drafts and failed emails open; anything else goes back to Emails. Review and send still opens the designer's review until the Review screen lands. Nothing new sends.

**Email app: Review and send (EMAIL-193).** Same switch. Review is a drawer over the writer (a screen on a phone, `components/frequency/email/review.tsx`): the stored list counted by the send's own eligibility read, Change (stored on the draft by `setSpaceEmailAudience`), now / 8 AM tomorrow / a picked time in the Space's zone. Send now waits 10 seconds in the frame's toast (`send-queue.tsx`) and then calls `sendSpaceEmailNow` (the stored list, `sendSpaceEmailDraft`'s gates); leaving Email before the count ends sends nothing. Schedule calls `scheduleSpaceCampaign` with the stored list. **Designed emails can now be scheduled:** `scheduleSpaceCampaign` accepts blocks as content and the scheduled-send cron compiles `block_json` (`lib/spaces/block-campaign.ts`) when the plain body is empty; a scheduled email with neither is stamped failed with a reason. Approval for Space emails does not exist, so D5's Needs approval state is not drawn.

**Email app: Sequences (EMAIL-194).** Same switch. `/spaces/<slug>/email/sequences` (list), `/sequences/new` (pick a moment, `createTriggeredSequence`: the sequence is created off with an enabled auto-enroll rule, and an off sequence never enrolls), `/sequences/<id>` (the flow, the picked email's words, wait, Sends as, results). Reads are `lib/spaces/email-sequences.ts` over the Automation page's own loaders; every write is an existing automation action. A step's words are still plain text: opening a step in the block writer needs `space_drip_steps.block_json` (a migration, later). Autopilot, held emails and approvals still live on the Automation page.

**Email app: Audiences (EMAIL-195).** Same switch. `/spaces/<slug>/email/audiences` (`?aud=<key>` picks a list, `?new=1&from=<key>` starts or duplicates an audience). Reads are `loadEmailAudiences` (counts = `readAudienceEligibility`, the send's own read); saves are the Space segment actions. Email these people = `/email/write?to=<key>`: the draft is made, then `pickSpaceEmailAudience` stores the list only if it is one of this Space's (else the usual list). If a count reads blank, the eligibility read failed: the list still sends with every gate.

**Email app: Results (EMAIL-197).** Same switch. `/spaces/<slug>/email/results` (the old Results read, `loadEmailResults`) and `/results/<id>` (`loadEmailResult`: outcomes + `oneCampaignLedger`, which folds outreach_sends + space_email_events and, for the house Space, email_events by campaign_id). Delivered stays hidden until delivery reports exist (house sends sit `queued`). A draft or scheduled id redirects to Emails. If one email reads Could not load, the ledger read failed or the campaign is not this Space's.

**Email app: Settings (EMAIL-198).** Same switch. `/spaces/<slug>/email/settings`. Look writes `setSpaceEmailStyle` (only the four primary slots change; Your brand clears them). Inboxes card = root Space + platform staff (`loadOutreachInboxPanel`), resume = Janitor. Sender = owner only (identity-actions, inbox-actions). The email switch: off = `setSpaceEmailEnabled(..., false, false)` after the confirm; on = the anti-spam promise, refused server-side without it.

**Email app: old pages redirect (EMAIL-199).** Same switch. With it on, `/spaces/<slug>/settings/email` (every `?view`, `?edit`, `?to`, `?start`, `?new`), `/marketing` (`?open`), the manage board Marketing tab, `/settings/email-style` and `/settings/automation?sequence=<id>` redirect into `/spaces/<slug>/email` (`appAddressForOldEmail`). A plan-locked Space keeps the old page. Turning the switch off brings every old page back unchanged.

**Email app: Frequency's own emails (EMAIL-200).** On the root Space the app's Review reads `campaigns.segment` (not `audience_filter`), counts with `countAudience`, changes the list under `writerGate`, and sends or schedules through Email Studio's `sendNowAction` / `scheduleCampaignAction` (approver gate, approval lock, email check, personal-list rule, audit). The cron already sends root rows by segment.

**Email app: admin doors (EMAIL-201).** Same switch, and the viewer must manage the root Space (`rootEmailAppSlug`). `/admin/crm/marketing` redirects to `/spaces/<root>/email/emails` (`?open=` to the writer); `?view=waiting` and `?view=funnels` stay. CRM Message Member (platform) makes a root draft aimed at `profile:<id>` and opens the writer.

**Email app: designed sequence emails (EMAIL-202).** Needs migration `20270405130000_space_drip_step_design.sql` (`space_drip_steps.block_json`, `preheader`); before it is applied every read falls back and steps stay plain. `/email/sequences/<seq>/step/<step>` opens the writer on a step (save/check/test via `lib/spaces/sequence-step-design-actions.ts`). The runner sends `block_json` in Newsletter mode (`compileBlockStep`, merge fields escaped by `fillDripMergeFieldsHtml`, the email check on the compiled words); Personal mode sends the plain body, which the writer keeps as the design's words. To put a step back to plain: `update space_drip_steps set block_json = null where id = '<id>'`.

**Email app: subscriber series (EMAIL-203).** Root Space only, for `canEditNurture()` (staff or marketing write). Rows `nurture-<id>` in Sequences; `/email/sequences/nurture-<id>` (screen) and `/email/sequences/nurture-<id>/step/<step>` (writer, `lib/nurture/design-actions.ts`). `/admin/marketing/nurture` redirects there when `rootEmailAppSlug()` is set. Sends are still `lib/nurture/runner.ts` (cron `/api/cron/nurture`).

**Redesigned email designer (EMAIL-174).** `EMAIL_DESIGNER_V3_ENABLED` defaults off. On, both email loaders (`loadEmailCampaign`, `loadSpaceEmailDraft`) set `designer: 'v3'` (`lib/email-studio/designer-flag.ts`), and `EmailEditorPane`'s canvas arrangement renders `EmailDesignerView` (`components/admin/email-studio/designer/email-designer.tsx`) instead of the block list plus canvas: one header (name, save state, Undo, Preview, Review and send when the door has send controls), the email as a mail with From, To, Subject and Preview line inside it, move and remove controls beside the picked block, one Add menu, and a side panel with Checks (plus Send me a test) and Design. Same stores, seeds, saves, renderer and send paths, so no gate moves. The Space Emails list now opens a designed draft by id (`/marketing?open=<id>`). To stop it, unset the switch; every door goes back to the canvas editor. **Gate:** staff on Frequency and Daniel Tyack for a day, then everyone.

**Voice to draft (EMAIL-161).** `EMAIL_VOICE_DRAFT_ENABLED` defaults off and needs `EMAIL_VERA_COMPOSE_ENABLED`. On, the Tell Vera box shows Hold to speak (now `components/frequency/email/vera-voice.tsx` in the Email app, EMAIL-205; the old `voice-input.tsx` was deleted 2026-12-28, EMAIL-209): the browser's Web Speech API turns speech into text that lands in the box, and the owner taps Draft it as before. No audio reaches our servers and nothing is stored; browsers without speech recognition simply show no button. **Gate:** staff Spaces on iPhone Safari and Chrome for a week, then everyone with Vera on.

**Voice in the Email app (EMAIL-205).** Same switch. The app's Tell Vera on Home has the mic (`components/frequency/email/vera-voice.tsx`, wrapped by `EmailVoice` in `app/(main)/spaces/[slug]/email/page.tsx`).

**One Sequences builder (EMAIL-166).** `SEQUENCES_BUILDER_ENABLED` defaults off. On, a Space's Automation page lists an Open link per sequence, and `?sequence=<id>` renders `SequenceBuilder` (`components/spaces/automation/sequence-builder.tsx`) in place of the list: the trigger read from the rules that enroll into it (`SpaceAutomationRule.sequenceId`, from `action_config.sequenceId`), each wait and email (`buildSequenceFlow`, `lib/spaces/sequence-flow.ts`), the stop rules (the `stopDripEnrollments` seams), and Sends as. Every write is an existing automation action, so the runner's consent, caps, quiet hours and stops are unchanged. An unknown id falls back to the list. To stop it, unset the switch. **Gate:** staff Spaces for a week on phone and desktop, then everyone.

**Each step with its results (EMAIL-188).** `SEQUENCE_STEP_STATS_ENABLED` defaults off. On, the Sequences builder shows "N clicked" on each email card and Sent, Clicked and Replied for the picked email (screen D6c), read by `listSequenceStepStats` (`lib/spaces/automation.ts`) and counted by `lib/spaces/sequence-step-stats.ts`. Sent: the drip runner now stamps `context.step_sent[<order>]` on each personal send; older personal enrollments count every email up to `context.last_step_sent`. Clicked: the step's /q links (titles "Outreach <enrollment> step <n>"), minus mail scanner clicks in the first two minutes. Replied: the first inbound message in the enrollment's conversation after it started, credited to the last email sent before it. Space mode sequences show Sent only (their clicks are not tied to a step yet). Read only; to stop it, unset the switch. **Gate:** staff on Frequency for a day, then everyone.

**Reply emails (EMAIL-191).** `COMMENT_REPLY_EMAIL_ENABLED` defaults off. On, a plain reply in a thread someone follows (an `item.comment` notice: Plan and to-do threads, listing questions) climbs the notice ladder like a tag does: bell at once, push after two minutes, and if it is still unread after twenty, one email for that thread per half hour (`buildThreadReplyEmail`, run by `runHubLadder` in `lib/notifications/inapp.ts`). The member's own Comments email switch (`email_comments`, shown in /settings once this ships) and quiet hours decide, and the email's unsubscribe link turns Comments email off. A reply to the email posts into the thread (EMAIL-090). The job reads the switch again before sending, so unsetting it stops rungs already queued. **Gate:** not before Jan 5 2027 (no sends Dec 23 to Jan 4); staff on Frequency for a day, then everyone.

**Sequence check step (EMAIL-167).** Migration `20270404200000_space_drip_condition_step.sql` adds `space_drip_steps.kind` ('email' default, or 'condition') and `skip_to`. Readers try the new columns first and fall back without them, so the code is safe before the apply. A condition sends nothing: the runner (`lib/spaces/drip-runner.ts`) asks `rsvpedSinceEnroll` (going RSVP to an event the Space hosts, since the enrollment's created_at, by the contact's profile) and moves the person with `conditionTarget` (`lib/spaces/drip-condition.ts`) to `skip_to` or the next step; an unreadable answer is no. Log line `cron.space_drips.condition`. Only the builder (SEQUENCES_BUILDER_ENABLED) adds one. To stop it, disable the step or pause the sequence.

**Tell Vera what you want to send (EMAIL-152, ADR-2044).** Needs both `EMAIL_HOME_V2_ENABLED` and `EMAIL_VERA_COMPOSE_ENABLED`. Home shows a one-sentence box; `draftEmailFromAsk` gates on the switch and Space editing, re-reads the Space's name, about and next three hosted events (no address), asks Vera (Haiku, feature `email-ask`, $1/day, per-Space cap, per-person rate limit), and saves the result as a campaign DRAFT via `createSpaceCampaign`; the writer opens it. Nothing sends. **Gate:** ten staff asks read for invented facts, then 5 Spaces, then everyone.

**Email these people (EMAIL-146).** `EMAIL_THESE_PEOPLE_ENABLED` defaults off. On, a Space's Memberships page shows "Email these people: All members, <paid tier>" for a team member who can edit the Space. Each link opens `settings/email?to=<key>`; the composer presets the audience only when the key is one the Space lists (`presetSegmentKey` over `loadSpaceBroadcastSegments`), and a member-segment audience always sends under `marketing` (`topicForAudience`), so the link cannot widen the list or soften consent. The `?to=` preset itself works with the switch off; only the links are gated. **Gate:** Space email live for that Space; one staff Space checks the picked count matches the Members table; then everyone.

### Space reply alias prerequisite (EMAIL-013)

`SPACE_EMAIL_REPLY_ALIASES_ENABLED` defaults off. Enable only after migration080 replay/RLS proof and a controlled receiving test through the existing signed inbound webhook establish that the explicitly configured `CONVERSATION_REPLY_DOMAIN` works. This flag provisions neither DNS nor receiving. Immediate Space compose then issues member-only tenant aliases; batches retain legacy routes. Disable the flag to stop new issuance while preserving issued routes. Service-only `space_email_reply_aliases.revoked_at` revokes a route; old paid/free downgrades do not. Invalid routes persist bounded fingerprints in `space_email_reply_quarantine`; storage faults request redelivery. Owner revocation controls, retention, all-send coverage and full tenant inbound acceptance remain open.

### Space inbox address (EMAIL-022)

The owner ruling of 2026-10-12: every account that messages through Frequency can have a reply address at their Space, `hello@<slug>.frequencylocal.com`; a paid plan can use its own domain instead (EMAIL-011/012). `SPACE_INBOX_ADDRESSES_ENABLED` defaults off. Before turning it on, in order: (1) migration `20270346008400_space_inbox_addresses.sql` applied; (2) `SPACE_EMAIL_INBOX_ROOT` set to the zone the addresses live under, with Vercel's nameservers answering for it under the `VERCEL_API_TOKEN` / `VERCEL_TEAM_ID` already used for Space websites. Production uses `space.frequencylocal.com` (2026-10-12): the apex stays at GoDaddy for Google Workspace, and two NS records for `space` point at `ns1.vercel-dns.com` / `ns2.vercel-dns.com`. Vercel keeps one DNS zone per registrable domain and refuses a subdomain as a domain of its own, so provisioning writes each Space's MX, SPF and DKIM records into the `frequencylocal.com` zone with names relative to that apex (`send.<slug>.space`), which the delegated nameservers then serve; the root must be under a two-label registrable domain (`spaceInboxZone`); (3) `RESEND_API_KEY` present, the inbound webhook live (`RESEND_INBOUND_WEBHOOK_SECRET`, the EMAIL-013 receiving test passed) and the Resend webhook subscription carrying `email.received` for the whole account, since each Space address is its own Resend domain; (4) one controlled pilot on the Daniel Tyack Space: press Set up my address, watch the row reach `verified` (`checkSpaceInboxAddress` re-reads Resend), mail the address from outside and see a new conversation open in that Space with the sender as a contact, then reply and see the From carry `hello@<slug>.frequencylocal.com`. Then set the switch in Vercel Production and redeploy. Turning it off hides the card, stops provisioning and returns the From to the Frequency sender; a verified address keeps receiving, because inbound routes on the root alone. To stop one address receiving, set its row's `state` to `paused` (service role): inbound then quarantines with `inbox_address_unverified` and the From falls back. Nothing here changes the apex MX or the `reply.` / `send.` subdomains.

**It finishes on its own (owner ruling 2026-10-13: no one ever presses Check again).** The owner presses Set up my address once. The `space-inbox-verify` cron (`app/api/cron/space-inbox-verify`, every 15 minutes in `vercel.json`, same CRON_SECRET gate and heartbeat wrapper as the others, unmonitored on the 20-check plan) then takes every unfinished row the rest of the way: at most 25 rows per run, every `pending` row first (they restamp `updated_at` so the tail is the next run's head) plus every `failed` row whose `updated_at` is in the last 24 hours. A failed-to-failed check does not restamp, so that clock is the first failure (SCAN-1011); Set up my address restamps it and opens a fresh 24 hours. A transient provider refusal retries; an older failure waits for the owner to press the button again. The branch per row reads the column migration `20270346008500_space_inbox_addresses_dns_written_at.sql` adds: `dns_written_at` is stamped when `upsertZoneDnsRecords` returns ok and cleared to null when the write fails. A row with it null is provisioned again (`provisionSpaceInboxAddress`: re-reads the provider, writes the apex-zone records); a row with it set is checked (`checkSpaceInboxAddress`: asks Resend to verify and flips the state). With the switch off the route answers `{ skipped: 'switch off' }`. Each run logs one `[space-inbox-verify] run` line with the per-row outcomes. The card keeps Check again for the impatient; it is never required.

**When a row sticks in `pending`.** Read the row (service role): `select state, dns_written_at, updated_at, dns_records, provider_domain_id from space_inbox_addresses where space_id = ...`. (1) `dns_written_at` null and `updated_at` moving every 15 minutes: the zone write is being refused on every run. Search the runtime logs for `[vercel-domains] zone DNS record write failed`; the line carries the zone, the record name and Vercel's code AND message (`forbidden: You do not have permission...`), which names the fix (the token's team does not hold the zone, the zone is not `frequencylocal.com`, a record name Vercel rejects). Fix the cause; the next run writes the records. (2) `dns_written_at` set and the row still `pending` after an hour: the records are in the zone and Resend has not verified. Confirm with `dig MX <slug>.space.frequencylocal.com` and `dig TXT resend._domainkey.<slug>.space.frequencylocal.com` against `ns1.vercel-dns.com`; if they answer, open the domain in the Resend dashboard, which says which record it is still waiting on. If they do not answer, compare `dns_records` on the row with the zone in the Vercel dashboard. (3) `updated_at` not moving at all: the cron is not running. Check `cron.run` lines for `space-inbox-verify` and the switch in Production. Pressing Check again on the card runs the same check by hand.

### Gmail outreach inboxes (EMAIL-107, EMAIL-108, EMAIL-115)

`OUTREACH_GMAIL_ENABLED` defaults off. It is an on/off env switch (`envFlag`: `1` / `true` / `on`). On, the founder lane's personal drip steps (the root Frequency Space, sent as Daniel) go out from the Google Workspace inboxes on the separate outreach domain (findafreq.com) through the Gmail API, not Resend: Resend's policy bans scraped lists, and these are scraped FlowWeb creators. Every other Space's personal steps are unchanged (Resend, `OUTREACH_FROM_DOMAIN`). This lane sends Mon to Sat, 8am to 12pm Pacific (Saturday added 2026-12-12; one evening round, 6pm to 9pm on 2026-12-16, approved once by the owner and sharing the inbox caps) (other lanes keep Tue to Thu, 8 to 10am). One a person a day, consent, suppression, mute, the email check, the opt-out line, the postal line and the one-click List-Unsubscribe headers all still apply. The per-Space cap of 30 does not apply on this lane: each inbox has its own cap, `min(daily_cap, ramp)`, where the ramp is 5 a day in week 1 from `warmup_started_on`, 10 in week 2, 20 in week 3, then 30. Total a day is the sum over active inboxes. A person keeps the inbox their first email went from.

**Gate before turning it on**, in order. All **owner** unless tagged.

1. The owner setup guide is done (`/mnt/project-files/email/findafreq-gmail-setup.md`): Workspace on findafreq.com, MX, SPF, DKIM (authenticating), DMARC at `p=none`, the service account with domain-wide delegation for exactly `https://www.googleapis.com/auth/gmail.send,https://www.googleapis.com/auth/gmail.readonly`.
2. `GMAIL_SA_CLIENT_EMAIL` set in Vercel Production, plus the signing route. **Keyless (EMAIL-115, used in prod; the Workspace's Google org blocks key files):** `GCP_WORKLOAD_IDENTITY_PROVIDER` = the provider's full name (project `hardy-tine-517118-e4`, number 671594519562, pool and provider `vercel`, issuer `https://oidc.vercel.com/<team slug>`, allowed audience `https://vercel.com/<team slug>`, google.subject = assertion.sub, condition limited to the frequency-web project), with Service Account Token Creator on the service account granted to `principal://iam.googleapis.com/projects/671594519562/locations/global/workloadIdentityPools/vercel/subject/owner:<team slug>:project:frequency-web:environment:production`; the IAM Credentials and STS APIs on. Only Production can sign, so a preview never sends. **Or** `GMAIL_SA_PRIVATE_KEY` (the key JSON's `private_key`) where key files are allowed. A refusal logs `[gmail] federation refused` (OIDC or provider wrong) or `[gmail] signJwt refused` (the grant).
3. **Agent:** migration `20270348800000_outreach_mailboxes.sql` applied and in the ledger (DATABASE.md "Working with migrations").
4. **Agent:** one row per inbox, `insert into outreach_mailboxes (address, display_name, active, warmup_started_on, daily_cap) values ('daniel@findafreq.com', 'Daniel Tyack', true, current_date, 30)`. An inbox with `active = false` or no `warmup_started_on` sends nothing. Start every inbox's warm-up the day it starts sending, and keep the inboxes warming (a warm-up tool or real back-and-forth) during weeks 1 to 3.
5. One controlled send: a staff test contact enrolled in a founder personal sequence, inside the window. It lands from the inbox in the inbox's Sent folder, plain text, with the opt-out and postal lines, and Gmail shows Unsubscribe beside the sender. `select metadata from comms_messages where metadata->>'transport' = 'gmail' order by created_at desc limit 1` names the inbox and the Gmail ids. A reply to it shows in the Deal's conversation within 15 minutes (EMAIL-108, below).

Then set the switch in Vercel Production and redeploy. **Check one:** `select address, active, warmup_started_on, daily_cap, sent_on, sent_today from outreach_mailboxes order by address`. Holds show in the logs as `cron.space_drips.personal_held_gmail_unconfigured` (credentials blank), `cron.space_drips.personal_outreach_inboxes_full` (no inbox has room today; the step waits for the next window day) and `cron.space_drips.personal_gmail_send_failed` (Google refused; the slot is handed back and the step looks again in an hour). A run of the last one is usually delegation not granted for the client id, or a scope typo. **Turn it off:** first switch the founder personal sequences off (an off sequence holds everyone at their step), then unset the switch. With the switch off the founder lane would go back to Resend on `OUTREACH_FROM_DOMAIN`, which must not carry a scraped list. To stop one inbox, set its `active` to false; its people move to another inbox on their next step.

**Replies and bounces (EMAIL-108).** Gmail sends carry no signed Reply-To, so replies land in the inbox, not at the Resend inbound webhook. The `outreach-replies` cron (`app/api/cron/outreach-replies`, every 15 minutes in `vercel.json`, CRON_SECRET and heartbeat like the others, unmonitored on the 20-check plan, at most 100 messages a run) reads each active inbox's new INBOX mail from its `last_history_id` (Gmail history API; no cursor or an expired one falls back to `in:inbox -from:me newer_than:2d` and restarts the cursor). A message that answers a thread we sent (matched only against outbound `comms_messages` this same inbox sent: by the Gmail thread id stored in its metadata, else by In-Reply-To / References) is recorded into that conversation exactly as a bridged reply is (`recordConversationReply` in `lib/comms/inbound.ts`: deduped on Message-ID, thread reopened, every drip to the person stopped with `replied`, the agent notified), and the person's creator Deal moves forward to Contacted if it was behind it. A permanent bounce (mailer-daemon, 5.x.x) goes on the global suppression list as `hard_bounce`, which stops their drips; a 4.x.x changes nothing. Auto-replies (RFC 3834 headers, `X-Autoreply` / `X-Autorespond`, an out-of-office subject) are skipped. Anything else stays in the inbox for a person. A message that errors holds the cursor before it while later messages are still handled; `[outreach-replies] a message could not be handled` in the logs names the inbox. With the switch off or the service account unset the route answers `{ skipped }`. **Check one:** the run line `[outreach-replies] run` (counts: read, recorded, duplicate, bounced, skipped, errored) and `select address, last_history_id, last_synced_at from outreach_mailboxes`. A `last_synced_at` that stops moving means the cron is not running or Google refuses the token (`[gmail] token refused` in the logs). A reply sent by hand from the Gmail inbox reaches the person but is not recorded in the conversation (the sync reads INBOX mail only); the person's next reply still is.

### Vera guided launch (VLS-30)

The guided launch ships dark behind two on/off switches, both read through `envFlag` (`1` / `true` / `on`) in `lib/launch/enabled.ts`. `LAUNCH_SYSTEM_ENABLED` runs the launch: the box in the members header, the step screens and the reminder cron. `LAUNCH_ENTRY_ENABLED` opens the public "Get a Free Spotlight" buttons, and does nothing while the first is off. Turn them on in stages, in Vercel Production, redeploying after each.

**Gate before each stage.** All **owner** unless tagged.

1. **Staff only** (`LAUNCH_SYSTEM_ENABLED` on, entry off). Only someone with the `/launch/start` link gets in. Gate: every Launch migration applied (**agent** confirms from `pg_tables`), `pnpm check:backlog` green on main, and one staff walk from the link to a live Spotlight with the address loading.
2. **New Spaces from the /for doors.** Same switches. Gate: stage one walk repeated on a phone and a desktop, the reminder cron's first run logged (`[launch-reminders] run`), and the admin funnel (`/admin/launch`) showing the staff launch.
3. **The lead button** (`LAUNCH_ENTRY_ENABLED` on). Gate: stage two ran for a week with no stuck launch, the median time to a first Spotlight is on the admin funnel, and no page claims a time before that median exists.
4. **Draft polish** (`LAUNCH_BUILDOUT_AI_ENABLED` on, optional, after stage one). The draft Vera builds after the flow is made from the person's own quotes with no AI. This switch lets one Haiku call per attempt (two per launch at most, under the `launch-buildout` daily cap) tighten the wording, and every rewritten field must still cite a phrase from their own text or it falls back to the quote. Gate: stage one walk done, then read ten staff drafts with the switch on and confirm none adds a fact, number or address the person did not write. Turn it off by unsetting it: drafts go back to quotes only.

**The come-back emails** (VLS-26, VLS-27) run from `/api/cron/launch-reminders` every 15 minutes, behind `LAUNCH_SYSTEM_ENABLED` (no switch of their own). One hour, one day and three days after a person stops, at most three, only 8am to 8pm in their own time zone (their profile zone, then their Space's, else the email is held, never guessed), ending when they resume, launch, cancel or opt out of the lifecycle category. Each claim is a `launch_email_log` row (`comeback_1h`, `comeback_1d`, `comeback_3d`; a `message_ref` starting `skipped:` is an opt-out or a missing address). Gate for stage two: the run line `[launch-reminders] run` shows `failed: 0`, and a staff launch left idle for an hour inside the person's own 8am to 8pm got one email with the time left and a button to `/launch`. Check one: `select trigger_kind, message_ref, sent_at from launch_email_log order by sent_at desc limit 20`. It needs `space_launch.clock_active_ms` and `clock_last_beat_at` from the clock change to show the time left; without them the email leaves the number out and measures "stopped" from `updated_at`.

**Create a Space draft reminders** (LIVE-1968, ADR-1933) run from `/api/cron/create-space-draft-reminders` every 15 minutes, behind `CREATE_SPACE_DRAFT_REMINDERS_ENABLED` (blank = dark; the page, the save and the resume link need no switch). A signed-out visitor who gives an address at step 3 of `/launch-your-business` (the 12-minute business builder; it served `/create-a-space` until LIVE-2471, and the tables keep their `create_space_` names) has their draft kept in `create_space_drafts`; one hour, one day and three days after the last save, at most three, only 8am to 8pm in the zone their browser reported (no zone, no email, never guessed), ending when they save again, launch or unsubscribe. Each claim is a `create_space_draft_email_log` row (`draft_1h`, `draft_1d`, `draft_3d`; a `message_ref` starting `skipped:` is a suppressed address or a taken handle). The same run deletes drafts past `purge_after` (90 days). Activation gate: the migration `20270346028600` and `20270346028700` are in the ledger, `UNSUBSCRIBE_SECRET` (or `CREATE_SPACE_DRAFT_SECRET`) is set so the resume and unsubscribe links sign, one staff draft saved from a browser with a zone and left for an hour inside 8am to 8pm got the one-hour email with a working resume link and a working "Turn these off" link, and the run line `[create-space-draft-reminders] run` shows `failed: 0`. Check one: `select trigger_kind, message_ref, sent_at from create_space_draft_email_log order by sent_at desc limit 20`. Test-send only to a staff address; never to a lead.

**Quick builder draft reminders** (SCAN-1368) ride the same cron, switch and clock. A visitor who asks for the sign-in link on `/free-spotlight`, `/create-a-space`, `/launch-your-website` or `/email-marketing` has their draft kept in `feature_drafts` (one open row per address and builder) as well as the `fq_feature_hold` cookie, and `/finish/<feature>` reads it for the signed-in session's own address when that browser has no cookie. The same 1h, 1d, 3d rule sends three notes (`feature_draft_email_log`, kind `feature_draft` in the lifecycle cap), each linking to `/finish/<feature>`; finishing the build stamps `finished_at` and stops them. Drafts purge after 30 days. Activation gate: migration `20270346590000` is applied and in the ledger, and one staff claim from a browser with a zone, left for an hour inside 8am to 8pm, got the one-hour note with a working finish link and a working "Turn these off" link. Check one: `select trigger_kind, message_ref, sent_at from feature_draft_email_log order by sent_at desc limit 20`.

**Quiet-member re-engagement** (LIVE-2265) runs from `/api/cron/quiet-reengage` once a day at 17:00 UTC, behind `QUIET_REENGAGE_ENABLED` (blank = dark). Email Studio has three audiences, Quiet 14 / 30 / 60 days: opted-in members (`consent_state = subscribed`, never demo) whose `profiles.last_seen_at` is that many days back, with seven days of catch-up. A campaign aimed at one is evergreen: its Send button refuses, and the trigger sends it each day to the members who newly crossed the line, once per person (the campaign send ledger plus an outbox dedupe key). A visit moves `last_seen_at`, so signing in stops the series. The trigger sends only a campaign the approval queue approved (`assertApproved`); pause or cancel it there to stop it. Activation gate: R1, R2 and R3 exist as campaigns on `quiet_14`, `quiet_30` and `quiet_60`, each test-sent to a staff address and approved by the owner, then the switch is set and the run line `[quiet-reengage] run` shows `failed: 0`. Check one: `select segment, approval_status, status, recipient_count from campaigns where segment like 'quiet_%'`.

**The lightbox and the Setup list** (LIVE-1913 to LIVE-1926) ride `LAUNCH_SYSTEM_ENABLED`, with no switch of their own. Every entry opens the same full-screen launch; Pause (X or Esc) returns to the page the person came from and leaves the Finish setup pill. After Publish the pill opens the Setup list: the launch steps, one item per Space tool (`lib/launch/setup-items.ts`, kept honest by `setup-coverage.test.ts`) and a Personal group built from the Founder tasks. Hiding the pill takes two confirms and is undone in Settings (`showSetupFromSettings`). Gate for stage one: a staff walk that pauses, resumes, publishes, sees the Setup list and the Personal group, hides the pill and restores it from Settings. The personal-only Spotlight path (`/launch/personal`) has no launch row, so no pill shows for it yet. Member help: `content/help/spaces/finish-setting-up-your-space.md`.

**Turn it off.** Unset the switch. The box, the step screens and the reminder cron stop; every Spotlight, Space, event and Circle a person made stays live. A launch saved mid-way resumes when the switch is back on.

### House conversation email bridge (ADR-814)

`CONVERSATION_EMAIL_BRIDGE` defaults off. It is an on/off env switch (`envFlag`: `1` / `true` / `on`). It gates only whether a new member reply is forwarded to the assigned agent's (else owner's) real inbox. A valid house reply-address is always honored: an agent's reply to an in-flight forward still routes outbound if the switch is later unset (`lib/comms/inbound.ts`). Spec: [`COMMS-SYSTEM.md`](COMMS-SYSTEM.md) "Email bridge".

**Gate before turning it on**, in order. All **owner** unless tagged.

1. Inbound receiving is live: `RESEND_INBOUND_WEBHOOK_SECRET` set, MX for `CONVERSATION_REPLY_DOMAIN` (default `reply.frequencylocal.com`) pointing at Resend, and a signed webhook delivery has already threaded a member reply into Conversations. **agent** can confirm `/api/webhooks/inbound-email` answers 401 without the secret.
2. `CONVERSATION_TOKEN_SECRET` is set in Production (32+ random bytes). Without it production refuses to sign a house Reply-To, so the forward is skipped.
3. One controlled proof on a staff-owned thread: a member reply arrives, the assigned agent receives the forward, they reply from their mail app, the member gets the house outbound, and the thread in `/admin/crm/conversations` shows both.

Then set `CONVERSATION_EMAIL_BRIDGE` to `1`, `true` or `on` in Vercel Production and redeploy. **owner**

**Turn it off.** Unset. New member replies stop being forwarded. Issued house addresses still route.

### FlowWeb lead-hunt claim links (LIVE-2251)

`FLOWWEB_CLAIM_ENABLED` defaults off. It is an on/off env switch (`envFlag`: `1` / `true` / `on`). FlowWeb's hunts find event organizers' public addresses and the founder's own mailbox sends each one a personal message (FlowWeb `senders/email.mjs`, through Gmail, a few a day). Frequency never sends these: Resend's rules ban cold outreach. For a hunt with build on, the sender first posts the item to `/api/webhooks/flowweb-claim`; Frequency checks suppression (global and the root Space's own opt-outs), posts the event for its organizer through the poster-events claim spine and answers the claim link the message carries. Logic: `lib/flowweb/claim.ts`.

**Gate before turning it on**, in order. All **owner** unless tagged.

1. `FLOWWEB_CLAIM_SECRET` is set in Production (32+ random bytes) and the same value is in the Mac's Keychain (service `flowweb-claim`). **agent** can confirm the route answers 401 without a signature.
2. One controlled proof: a build hunt item for an address you own answers `built`; the claim link opens the event's claim page and claiming it hands the event to that account.

Then set `FLOWWEB_CLAIM_ENABLED` to `1`, `true` or `on` in Vercel Production and redeploy. **owner**

**Turn it off.** Unset the switch. Verified posts answer `off`, nothing is built, and FlowWeb's sender keeps build items waiting.

### FlowWeb outcomes pull (LIVE-2255)

FlowWeb's weekly review learns which hunts, messages and regions bring members. Its daemon posts `{ "since": ISO date }` to `/api/webhooks/flowweb-outcomes` once a day, signed with `FLOWWEB_OUTCOMES_SECRET` (hex HMAC-SHA256 of `${x-flowweb-timestamp}.${body}`, the flowweb-claim scheme). The answer is counts per `utm_campaign` + `utm_content` (leads, members, hosts, paid) and the four region numbers. No name, email or profile id leaves. Logic: `lib/flowweb/outcomes.ts`.

**Turn it on.** Set `FLOWWEB_OUTCOMES_SECRET` in Vercel Production (32+ random bytes) and put the same value in the Mac's Keychain (service `flowweb-outcomes`). **owner** Then **agent** confirms the route answers 401 without a signature and a signed empty body answers 200.

**Site health (LIVE-3220).** FlowWeb's daily site-improvement flow posts `{ "days": 7 }` to `/api/webhooks/flowweb-site-health` with the same signature. It reads `FLOWWEB_SITE_HEALTH_SECRET` and falls back to `FLOWWEB_OUTCOMES_SECRET`, so it works with today's secret; set its own value (and the same value in FlowWeb's credential) to retire the fallback. The answer is the growth snapshot for that window and a 28-day baseline (builder steps, user-flow investigations, counts only; logic `lib/flowweb/site-health.ts`).  A 500 means the `analytics_growth_snapshot` read failed; FlowWeb records the failure and keeps yesterday's reading.

**Turn it off.** Unset the secret. Every request answers 401 and FlowWeb's review keeps its last numbers.

### FlowWeb facts sheet (LIVE-2259)

FlowWeb's draft gate lets an email or DM quote only the dates and prices on its facts sheet. Its daemon GETs `/api/webhooks/flowweb-facts` once a day, signed with `FLOWWEB_OUTCOMES_SECRET` over an empty body (the outcomes scheme). The answer is `beta_ends`, `launch_on`, plan prices in dollars (read through `getPricingValues()`, so an /admin/pricing change reaches FlowWeb the next day) and `launcher_minutes`. Logic: `lib/flowweb/facts.ts`.

**Turn it on.** Nothing new: it shares the outcomes secret. **agent** confirms an unsigned GET answers 401.

**Turn it off.** Unset the secret. FlowWeb keeps its last good sheet.

### FlowWeb short links (LIVE-2257)

FlowWeb's daemon asks `/api/webhooks/flowweb-link` for a short link for each draft it writes, signed with `FLOWWEB_OUTCOMES_SECRET` (same scheme as the outcomes pull). Frequency stores it as a managed url code in `qr_codes` titled `FlowWeb draft: <organizer>` and answers `https://frequencylocal.com/q/<slug>`, which redirects to the full tracked link, so utm_campaign and utm_content still reach the outcomes pull. Only https pages on this site carrying `utm_source=flowweb` qualify. If drafts show long links again, check the daemon's log for `flowweb-link` and that the secret matches; the daemon falls back to the long link and never blocks a draft. To retire one link, set its code inactive in /admin/qr. Logic: `lib/flowweb/short-link.ts`.

### FlowWeb leads in the CRM (LIVE-2256)

Every person FlowWeb drafts a note to can be followed in Frequency's CRM. FlowWeb's daemon posts each draft's state to `/api/webhooks/flowweb-crm` after the founder marks it (I sent it, They replied, They said no) and once a day, signed with `FLOWWEB_OUTCOMES_SECRET` (the outcomes pull's secret, same scheme). Frequency keeps one root-Space contact per address (`source = 'flowweb'`, consent `unknown`, where FlowWeb found them in `contacts.meta.flowweb`) and one CRM conversation per lead in /admin/crm/conversations. A draft is an internal note, a send is an outbound message on the contact's timeline, a reply is an inbound message (or a note when only marked), and the thread status is where the lead is: Open (drafted), Waiting (sent), In progress (replied), Resolved (signed up, by email or by the draft's link), Closed (said no; the address joins the root Space's opt-outs). FlowWeb only moves a thread forward, so a status set by hand is kept. Every message is keyed on the draft, so a repeat post adds nothing. Frequency never sends any of it. Logic: `lib/flowweb/crm.ts`, `lib/flowweb/crm-io.ts`.

**Turn it on.** Needs the outcomes pull secret above. Set `FLOWWEB_CRM_OWNER_PROFILE_ID` to the founder's profile id (the threads' owner; without it the route falls back to `CRM_INBOX_OWNER_PROFILE_ID` and answers 409 when neither is set), then `FLOWWEB_CRM_ENABLED` to `1`, `true` or `on` in Vercel Production and redeploy. **owner** Then **agent** confirms an unsigned post answers 401 and a signed post of a test draft answers `synced` and appears in Conversations.

**Turn it off.** Unset the switch. Verified posts answer `off` and nothing is written; FlowWeb keeps retrying daily.

### Regulars (LIVE-940, ADR-1780)

`LOYALTY_ENABLED` defaults off (`envFlag`: `1` / `true` / `on`). Off, a Space check-in records as it always has but writes no stamp and pays no `space_checkin` Zaps, and the owner's Check-in panel says Regulars is not open. The program and its tables ship dark so owners can be set up before launch.

**Gate before turning it on**, in order. All **owner** unless tagged.

1. Migration `20270346010200` applied (`space_loyalty_programs`, `loyalty_stamps`, `loyalty_rewards`, `loyalty_record_visit`). **agent** confirms from `pg_tables` and `pg_proc`.
2. `zap_config` holds `space_checkin` at 25 with `daily_cap` 75 (the migration seeds it; `/admin/gamification` shows it).
3. One staff Space on a Business plan (a map pin is optional) has saved a program ON, and a staff member has checked in at its door code twice on two days: the second check-in shows two stamps and 25 Zaps once a day.
4. The NFC tag at that door carries the same signed link as the QR and opens the check-in on an iPhone and an Android phone.
5. Migrations `20270346010300` (hunts), `20270346010400` (surprise stamp, standing) and `20270346011300` (Tap to meet) applied; `zap_config` holds `hunt_complete` (100, cap 100) and `meetup_tap` (15, cap 45). **agent** confirms. The same switch opens hunts, the nearby list on `/rewards` and `/meet`.

Then set `LOYALTY_ENABLED` to `1`, `true` or `on` and redeploy. To stop: unset it. Earned rewards stay readable on `/rewards` and in the owner roster; nothing is deleted.

### Counter scanners (LIVE-1125)

`SCANNER_DEVICES_ENABLED` defaults off (`envFlag`: `1` / `true` / `on`). Off, `/api/v1/devices/scan` and `/api/v1/devices/cards` answer 404 (the scanner firmware reads that as "backend not set up"), `/c/<token>` sends the visitor straight to `/rewards`, and the Check-in panel says scanners are not open. Contract and trust model: `docs/LOYALTY.md` section 7.

**Gate before turning it on**, in order. All **owner** unless tagged.

1. Migration `20270346014500_scanner_devices.sql` applied (`scanner_devices`, `member_cards`, both RLS on with anon and authenticated revoked). **agent** confirms from `pg_tables` and `information_schema.role_table_grants`.
2. `UNSUBSCRIBE_SECRET` is set in Production (it already is: the door codes and the card UID hash sign with it). Rotating it voids every bound card UID as well as every printed door code.
3. On a preview with the switch on: register a scanner on a staff Space, write a card from the device, tap it twice on one day (the second answers `already_captured`) and once on the next (a second stamp). Revoke the scanner and see the device show 401.

Then set `SCANNER_DEVICES_ENABLED` to `1`, `true` or `on` and redeploy. To stop: unset it. Scanners and cards stay in place and work again when it is turned back on; revoke them in the panel to retire them for good.

### Internet relay (LIVE-1155)

`DEVICE_RELAY_ENABLED` defaults off (`envFlag`: `1` / `true` / `on`) and only means anything with `SCANNER_DEVICES_ENABLED` on. Off, `POST /api/v1/devices/realtime-token` answers 404 `not_enabled`, `GET /api/v1/me/devices` is empty with `relayAvailable: false`, and `PATCH /api/v1/me/devices/{id}` is `not_found`. Contract and trust model: `docs/LOYALTY.md` section 8, [ADR-1870](DECISIONS.md).

**Gate before turning it on**, in order. All **owner** unless tagged.

1. The counter scanner gate above is done (the relay reuses `scanner_devices` and its credential).
2. Migration `20270346015500_device_relay.sql` applied: `device_relay_settings` (RLS on, anon and authenticated revoked), `public.relay_manageable_devices` (execute revoked from anon and authenticated), and four `realtime.messages` policies. **agent** confirms from `pg_tables`, `information_schema.role_table_grants`, `has_function_privilege` and `pg_policies`.
3. `SUPABASE_JWT_SECRET` set in Production to the project's JWT secret (Settings > JWT). If the project has moved to asymmetric signing keys, the secret must still be an accepted shared-secret key, or Realtime refuses the device token; check this before step 4. Rotating it ends every device session within 15 minutes (they re-mint).
4. On a preview with both switches on, with a registered CyberUnicorn: `PATCH /api/v1/me/devices/<id>` `{"relayEnabled":true}` as the Space owner; the device mints a token and joins `device:<id>`; the phone joins the same channel with its member session and `system.status` round-trips. Then confirm the refusals: a second member who does not manage the Space cannot join; a device token cannot join another device's topic; `{"relayEnabled":false}` makes the next mint answer `relay_disabled`.

Then set `DEVICE_RELAY_ENABLED` to `1`, `true` or `on` and redeploy. To stop: unset it, and no new token is minted (live joins end at token expiry, at most 15 minutes). For one device, the owner switches its relay off; revoking the scanner stops it everywhere.

### SMS provisioning (ADR-256)

`SMS_PROVISIONING_ENABLED` defaults off. Same `envFlag` contract (`1` / `true` / `on`), not a literal `"true"`-only string. `isSmsProvisioned()` also needs `TWILIO_MESSAGING_SERVICE_SID` and one carrier registration: either `SMS_A2P_BRAND_ID` + `SMS_A2P_CAMPAIGN_ID` (A2P 10DLC) or `SMS_TOLLFREE_VERIFICATION_SID` (a verified toll-free number, ADR-1790). Sending still has to pass consent, preference, quiet hours, and the platform switch at `/admin/sms` (defaults off). Filing packet: [`A2P-REGISTRATION.md`](A2P-REGISTRATION.md) (§8 is the toll-free path).

**Gate before turning it on**, in order. All **owner** unless tagged.

1. The registration approved in Twilio: a 10DLC brand and campaign (A2P-REGISTRATION §3–§4, 10 to 15 days) or a toll-free verification (§8, usually one to three weeks). Do not set the switch to try a send.
2. Migration `20260626010000` applied (`sms_consent` exists; applied in production 2026-10-19). **agent** can confirm with a read of `pg_tables`.
3. The switch, the registration id(s) and `TWILIO_MESSAGING_SERVICE_SID`, plus `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN`, set in Vercel Production. `/admin/sms` shows presence of each, never the values.
4. The Messaging Service's inbound webhook points at `https://frequencylocal.com/api/webhooks/twilio` (STOP writes the global opt-out, START lifts it) and its status callback at the same URL.
5. The platform `sms_enabled` switch at `/admin/sms` stays off until a consented test send is ready.

Then set `SMS_PROVISIONING_ENABLED` to `1`, `true` or `on` and redeploy. The first send is a consented test to a staff number. TCPA statutory damages are $500 to $1,500 per unconsented US text; this switch is the legal lock, not a feature flag.

**Turn it off.** Unset. Every `sendSms()` returns `not_provisioned`. In-flight Twilio posts that already left are not recalled.

**Sent instead of Twilio (LIVE-4951).** `SMS_SENT_ENABLED` defaults off (same `envFlag` contract). On, every send goes to Sent (`POST https://api.sent.dm/v3/messages`, `lib/comms/sent.ts`) and `SENT_API_KEY` replaces `TWILIO_MESSAGING_SERVICE_SID` in `isSmsProvisioned()`. Everything else above still holds: the master switch, a registration, consent, preference, quiet hours, and the `/admin/sms` switch. Gate, in order, all **owner** unless tagged:

1. A Sent account with a US SMS number. Sent files the 10DLC brand and campaign with TCR for us (its dashboard form: brand name, use case, opt-in flow, autoresponses, sample messages; usually 1 to 3 business days, TCR fees waived for the first 12 months). Copy the approved brand and campaign ids into `SMS_A2P_BRAND_ID` and `SMS_A2P_CAMPAIGN_ID`.
2. `SENT_API_KEY` set in Vercel Production. `/admin/sms` shows it as Set once the switch is on.
3. A Sent webhook endpoint at `https://frequencylocal.com/api/webhooks/sent` with its `whsec_` secret in `SENT_WEBHOOK_SECRET`. STOP (`contact.opt_out`, or the keyword on `message.received`) writes the global opt-out; START lifts it. **agent** can confirm a signed test event lands with `x-frequency-handled`.
4. One consented test send to a staff number with `SMS_SENT_ENABLED` and `SMS_PROVISIONING_ENABLED` on.

**WhatsApp through Sent.** `SENT_WHATSAPP_ENABLED` defaults off. Off, Sent sends plain SMS (`channel: ["sms"]`). On, Sent auto-picks WhatsApp when the number has it and SMS when it does not (`channel: ["sent"]`; the field is a broadcast list, so never list both). Gate: a WhatsApp Business Account connected in Sent, and the consent copy names WhatsApp (Meta wants opt-in that says so). Free text on WhatsApp only lands inside an open 24-hour conversation; first-touch messages need an approved template, which is the next build.

**Turn Sent off.** Unset `SMS_SENT_ENABLED`; sends fall back to the Twilio path (which stays `not_provisioned` until Twilio is wired).

### Space picker (ADR-1883)

`SPACE_PICKER_ENABLED` defaults off. Same `envFlag` contract (`1` / `true` / `on`). Off, `/spaces/new` opens on the setup wizard exactly as before; a niche named by a `/for` door (`?niche=` or the funnel cookie) is still saved on the new Space either way.

**Gate before turning it on.** All **owner** unless tagged.

1. At least one feel besides Midnight is live in `PICKER_FEELS` (`lib/spaces/space-picker.ts`), or the owner accepts a one-feel screen with the rest shown as coming soon.
2. A side-by-side render of the picker beside the Midnight design, at 1280 and 390 wide. **agent**
3. The live preview reads the theme package (it is a text stub today).

Then set `SPACE_PICKER_ENABLED` to `1`, `true` or `on` and redeploy.

**Turn it off.** Unset. The wizard opens first again; Spaces already created keep what the picker saved.

## Calendar holds

`CALENDAR_HOLDS_ENABLED` defaults off. Same `envFlag` contract (`1` / `true` / `on`). The `calendar-holds` cron (`/api/cron/calendar-holds`, hourly at :10) looks at each Space once a day, in its own 9 AM (the Space's stored time zone, else the platform home zone). It releases a Plan's Pencil hold when `space_plans.hold_until` is before the Space's local today (the unpublished Pencil dates are soft-deleted with `removed_at`, the Plan drops to `plan`, `hold_until` clears), warns the Plan's owner with one day left, and nudges the person a to-do was handed to the morning after it was due. Pushes ride the `lifecycle` category through the notification registry (`plan.hold_warning`, `plan.hold_released`, `plan.todo_overdue`), so a member's own `push_lifecycle` switch and a per-Space mute decide. Off, the route answers `skipped` and logs `cron.calendar_holds.skipped`.

**Gate before turning it on.** All **owner** unless tagged.

1. Migration `20270346027000_calendar_suite_data_model.sql` is applied in production (`space_plans.hold_until` exists). **agent** can check with a read-only select.
2. One live Plan with a hold dated yesterday in a staging Space, then `curl -H "Authorization: Bearer $CRON_SECRET" https://<staging>/api/cron/calendar-holds` inside that Space's 9 AM hour: the response counts one release and the Plan's dates leave the calendar. **agent** with the owner's go.
3. The owner has read the copy in `lib/calendar/hold-lapse-core.ts` and the co-host invite email (`pnpm email:samples`, `plan-share-requested`).

Then set `CALENDAR_HOLDS_ENABLED` to `1`, `true` or `on` and redeploy.

**Turn it off.** Unset. Nothing already sent is recalled. To bring back dates a release removed, set `removed_at = null` on the `space_calendar_entries` rows for that Plan (the `calendar.holds.released` log line names the Plan) and set the Plan's `stage` back to `pencil`.

**What to read when it looks wrong.** `cron.calendar_holds` carries `released`, `warned`, `nudged`, `quiet` (muted, suppressed or already sent) and `failed`; `calendar.holds.release_failed` names the Plan and the step.

## Morning digest

`TODAY_DIGEST_ENABLED` defaults off. Same `envFlag` contract (`1` / `true` / `on`). The `today-digest` cron (`/api/cron/today-digest`, daily at 14:00 UTC, 6 AM Pacific) sends each teammate of an active Space (its owner, admins, moderators and editors) their own Today, Mine: Do now (overdue, due today, tags) and Decide, plus how many quiet project notes came in since yesterday. It reads the same model Today draws (`lib/work/needs-you-core.ts`) and composes in `lib/work/today-digest-core.ts`. Email goes through the send gate (consent and suppression) and the outbox; push rides `today.digest` in the notification registry (`lifecycle`). One a day per person, logged in `lifecycle_send_log` as `today_digest`, outside the member cap like the owner brief. Nothing in it means nothing is sent. While it is on, the calendar-holds overdue to-do push and its "Pencil ends tomorrow" warning both stand down (the digest's Decide section carries the Pencil), so there is one morning note. A Pencil that is released still tells its owner at once, because dates leave the calendar. Off, the route answers `skipped` and logs `cron.today_digest.skipped`.

**Gate before turning it on.** All **owner** unless tagged.

1. The owner has read the copy in `lib/work/today-digest-core.ts` (subject, lead line, sections, footer).
2. One test send to one teammate: `curl -H "Authorization: Bearer $CRON_SECRET" "https://frequencylocal.com/api/cron/today-digest?only=<profile id>"`. Or, signed in as staff with a two-step session, open `https://frequencylocal.com/api/work/today-digest-test` to send yourself one (no secret needed; `CRON_SECRET` is a sensitive variable that cannot be read back). It works with the switch off, sends only that person, and logs under its own key (`today_digest_test`), so their real digest still goes out the next morning. The response counts the send, and their inbox shows the email with working links to Today and to each project drawer. **agent** with the owner's go.

Then set `TODAY_DIGEST_ENABLED` to `1`, `true` or `on` and redeploy.

**Turn it off.** Unset. The overdue to-do push and the Pencil warning come back with the next calendar-holds run (if `CALENDAR_HOLDS_ENABLED` is on). Nothing already sent is recalled.

**What to read when it looks wrong.** `cron.today_digest.counts` carries `candidates`, `sent`, `quiet` (nothing to say, already sent, or every channel off), `errors` and `deferred` (digests that did not fit in the run's 300; above zero it also logs `work.today_digest.deferred`); `work.today_digest.send_failed` and `work.today_digest.notices_failed` name the step.

## Calendar sync

`CALENDAR_SYNC_ENABLED` defaults off (LIVE-1179, ADR-1976). Same `envFlag` contract (`1` / `true` / `on`). Off, the calendar settings sheet lists Google, Outlook, Apple and Notion with no Connect button and reads nothing. On, and with the Google client and the seal key set, a Space owner or admin gets **Connect Google Calendar**, then **Sync now**, **Disconnect** and the conflicts list. A sync runs on demand inside the request (and once right after connecting, and every hour once the background switch below is on): it pushes the Space's published events to the connected calendar and mirrors that calendar's busy time back as `Busy` Unavailable entries (`space_calendar_entries.source_kind = 'calendar_sync'`). The conflict rule is in `lib/calendar-sync/plan.ts`.

**Gate before turning it on.** All **owner** unless tagged.

1. Migration `20270346100000_calendar_sync_connections.sql` is applied in production through the migration readiness process. **agent** can check with a read-only select on `space_calendar_sync_connections`.
2. In Google Cloud, on the OAuth client behind `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET`: the Google Calendar API is enabled, the consent screen lists the `https://www.googleapis.com/auth/calendar.events` scope (a sensitive scope, so Google verification applies before members outside the test-user list can connect), and the redirect URI `https://frequencylocal.com/api/integrations/calendar/google/callback` is registered (plus the same path on any other origin you run, such as a preview or `http://localhost:3000`).
3. `CALENDAR_SYNC_ENCRYPTION_KEY` is set to `openssl rand -base64 32` output. Changing it later strands every stored connection; each Space then connects again.
4. One test Space connects a test Google account, Sync now shows its events in Google Calendar, a busy event in that Google calendar shows as Unavailable, and an edit made in Google Calendar to a pushed event shows in the conflicts list instead of being overwritten. **agent** with the owner's go.

Then set `CALENDAR_SYNC_ENABLED` to `1`, `true` or `on` and redeploy.

**The hourly background sync.** `CALENDAR_SYNC_CRON_ENABLED` defaults off (SCAN-1473, owner ruling 2026-12-02, amends ADR-1976). Same `envFlag` contract. The `calendar-sync` cron (`/api/cron/calendar-sync`, hourly at :17) runs the same sync as Sync now for every connected Space, up to 50 a run, the ones touched longest ago first (every reached Space stamps its row, so one that keeps failing goes to the back), through the service-role client. Before each Space it re-proves authority: the person who connected the calendar, else the Space owner, must still be an owner or admin with Events on, or the Space is skipped (`noAuthority`) and its settings row says so. It sends no conflict answers, so a conflict still waits in the settings list for a person. One Space failing is written on that Space's settings row and never stops the others. It does nothing while `CALENDAR_SYNC_ENABLED` (or the Google client, or the seal key) is off. Off, the route answers `skipped` and logs `cron.calendar_sync.skipped`.

Gate before turning it on (**owner** unless tagged): the four steps above are done and `CALENDAR_SYNC_ENABLED` is on; then, with the test Space connected, add an event in its Google calendar, run `curl -H "Authorization: Bearer $CRON_SECRET" https://<staging>/api/cron/calendar-sync`, and the response counts one `synced` and the event shows as Unavailable without pressing Sync now (**agent** with the owner's go). Then set `CALENDAR_SYNC_CRON_ENABLED` to `1`, `true` or `on` and redeploy. Unset it to go back to Sync now only. `cron.calendar_sync` carries `candidates`, `synced`, `failed`, `reconnect`, `noAuthority` and `conflicts`; `cron.calendar_sync.space_failed` and `cron.calendar_sync.space_threw` name the Space.

**Turn it off.** Unset. The Connect button and Sync now disappear; stored connections stay sealed and unused, mirrored busy entries stay until a Space disconnects (switch back on first) or they are removed by hand with `update space_calendar_entries set removed_at = now() where source_kind = 'calendar_sync'`.

**What to read when it looks wrong.** A failed run logs `calendar_sync.run_failed` with the provider and the error, and the settings row shows the last error in plain words. "Google stopped accepting this connection" means the refresh token was revoked or expired: the Space connects again.

## Zoom meetings for bookings

BOOK-024. No switch: the Zoom client credentials are the gate. Unset, the "Your Zoom" panel on a Space's Bookings tab says Zoom is not set up, and a service set to **Zoom, a new meeting each time** sends its backup link (or no link). Set, each host presses **Connect Zoom** once; every confirmed booking of a Zoom service then gets its own meeting on the host's account (the booking's host, else the service's hosts in order, else the Space owner). The meeting moves with a reschedule (same link) and is deleted on any cancel. The join link is stored on the booking (`space_bookings.meeting_join_url`) and goes out in the confirmation, the reminder and the calendar invite. Tokens live sealed in `profile_zoom_connections` (service role only), under `CALENDAR_SYNC_ENCRYPTION_KEY` with a Zoom-only label.

**Gate before connecting a real account.** All **owner** unless tagged.

1. Migration `20270347850000_zoom_booking_meetings.sql` is applied in production. **agent** can check with a read-only select on `profile_zoom_connections`.
2. In the Zoom App Marketplace (marketplace.zoom.us, Develop, Build App, General App), the app is **User-managed**. Redirect URL and OAuth allow list: `https://frequencylocal.com/api/integrations/zoom/callback`. Scopes: `meeting:write:meeting`, `meeting:update:meeting`, `meeting:delete:meeting`, `user:read:user`.
3. `ZOOM_CLIENT_ID` and `ZOOM_CLIENT_SECRET` are set in Vercel production from the app's credentials, and `CALENDAR_SYNC_ENCRYPTION_KEY` is set. Redeploy.
4. An unpublished app can only be connected by users inside the app owner's Zoom account. A host on another Zoom account needs a seat on that account, or the app published to the Marketplace (Zoom review).

**What to read when it looks wrong.** A refused token marks the person's connection broken (the panel says "Connect Zoom again") and their bookings fall back to the backup link. `[booking] zoom meeting not made` in the logs is a create that threw. Zoom refresh tokens rotate and last 90 days unused; a host idle that long connects again.

**Turn it off.** Unset `ZOOM_CLIENT_ID`. No new meetings are made; existing meetings stay on the hosts' Zoom accounts and their links keep working.

## Creator Concierge

`CREATOR_CONCIERGE_ENABLED` defaults off (LIVE-2670). Same `envFlag` contract (`1` / `true` / `on`). When someone claims a found event, `onEventClaimed` opens their lead and queues the concierge's `creator_concierge` jobs: a first note now, follow-ups at day 2 and day 5, and a deadline note on Dec 30 at 10 AM Pacific. Each note offers three open times for the creator call (the `danieltyack` Space's 15-minute service, with Frequency's own calendar busy time dropped too). A reply is read by the model, which only picks a move: book the numbered time, offer other times, stop, or hand off. Every sentence sent is fixed text in `lib/concierge/creator-messages.ts`. Any money word, question or unclear reply is a hand-off: Vera sends "Daniel will answer this one himself" and bells the team.

**Three switches, all required, checked before every send:** this flag, the `vera_autonomy_enabled` platform flag (this lane does not wait for the February date, by the owner's ruling of 2026-12-01), and `vera_breaker_armed`. With any one off nothing is sent: the team gets a bell saying Vera held a note. Caps: 4 Vera notes per creator a day, 60 Vera messages a day in all.

**Gate before turning it on.** All **owner** unless tagged.

1. `CRM_INBOX_OWNER_PROFILE_ID` is set (the threads belong to that profile). **agent** can check in Vercel.
2. The `danieltyack` Space's creator call service has open booking windows for the next two weeks, and `/spaces/danieltyack/book?service=480bf0fe-4b07-4ab2-9644-5841c05ddfe4` shows times.
3. Calendar sync is on and both Spaces are connected (see [Calendar sync](#calendar-sync)), so busy time on Daniel's and Frequency's Google calendars is never offered. Without it, only events already on Frequency block a time.
4. The `vera_autonomy_enabled` flag is on and the breaker is armed.

Then set `CREATOR_CONCIERGE_ENABLED` to `1` and redeploy.

**Step in at any time.** Every note lands on one email thread in the console's conversations. The moment anyone on the team replies in that thread, Vera stops on it for good. To pause one creator without replying, set `contacts.meta.concierge.status` to `paused`.

**Turn it off.** Unset the flag. Queued jobs still run and each one holds its note with a bell, so nothing is lost and nothing is sent.

**What to read when it looks wrong.** The contact's `meta.concierge` holds `status`, the times last offered, what was sent and a note on why Vera stopped. The team's bells (`crm_concierge`) say each hold, booking, stop and hand-off.

## Walkthrough follow-ups

`WALKTHROUGH_FOLLOWUPS_ENABLED` defaults off (LIVE-2938). Same `envFlag` contract (`1` / `true` / `on`). Two short notes from Daniel to someone who booked the free walkthrough (the Frequency Space service in `lib/events/creator-call.ts`), queued as `walkthrough_nudge` and `walkthrough_missed` outbox jobs that the existing `process-queue` cron runs:

- **Picked a time, never confirmed.** A guest hold queues one nudge for 20 minutes later, while the 30-minute hold (`GUEST_HOLD_MINUTES`) is still open, so the confirm link still works. It skips a hold that was confirmed, whose time has passed, or whose person picked again. The note also carries the booking link in case another time suits better.
- **Missed it.** The host pressing No-show on the creator Deal (or marking a member's walkthrough booking a no-show) queues a note now with the booking link. It skips a booking that started more than 20 hours ago.

Each goes once per booking (the job's dedupe key, and `contacts.meta.walkthrough_followups` on the root Space contact). They send through the conversation path, From "Daniel Tyack via Frequency", at the transactional consent bar, so an unsubscribed, suppressed or bounced address gets nothing. Copy: `lib/crm/founder-outreach-copy.ts`.

**Gate before turning it on.** **owner**: read both notes in `walkthroughFollowupEmail`. **agent**: the walkthrough service's first rep (`space_service_type_hosts`) is Daniel, since the thread belongs to that profile. Then set `WALKTHROUGH_FOLLOWUPS_ENABLED` to `1` and redeploy. Turning it off stops new jobs, and queued ones send nothing.

## IndexNow ping

`INDEXNOW_ENABLED` defaults off. Same `envFlag` contract (`1` / `true` / `on`). The `indexnow` cron (`/api/cron/indexnow`, daily 14:00 UTC) reads `app/sitemap.ts`, keeps the URLs whose `lastModified` is inside the last 26 hours and posts them once to `api.indexnow.org` with the key in `lib/seo/indexnow.ts`. It can only name URLs the sitemap already advertises. The key is public by protocol; the proof is `public/<key>.txt` at the site root.

**Gate before turning it on.** Bing Webmaster Tools verified for frequencylocal.com (OWN-099), and `https://frequencylocal.com/<key>.txt` returns the key as plain text on production. Then set `INDEXNOW_ENABLED` to `1` and redeploy. Try `?dry=1` first: it builds the list and reports the count without posting.

**Reading it.** The cron logs `cron.indexnow` with `submitted` and `status` (200 or 202 is accepted). A skipped run logs `cron.indexnow.skipped`, so an off switch is never silent. A non-2xx status returns 502 and logs an error.

**Turn it off.** Unset the flag. The cron returns `skipped` and posts nothing.

## Money view

`/admin/money` (LIVE-3740) is the one page that says what Frequency itself earns. Site Admin and up, plus any staff role that can read Finance (Accounting). Read-only: it moves no money and writes no row. Loader `lib/ops/money.ts`, math `lib/ops/money-core.ts`.

**What counts.** Revenue is what Frequency keeps: plans, its own courses (the products listed in `HOUSE_PRODUCT_IDS`), domains, and the fee on a Space's sale. The rest of a Space's sale is shown apart and never added in, which is why Stripe's own total is higher than the page's. MRR is what recurs today: live subscriptions, plus each paid Founding Year at its price divided by twelve, always shown apart. A trial and a Founding Business monthly seat are $0 today and are listed as due to start, never as MRR.

**Which record wins.**

| Number | Source | Why |
|---|---|---|
| Founding Years, cash, checks | `founding_members.meta.founding_year`, `space_billing_agreements` | Stripe never saw the cash, and holds a card Founding Year as a trial worth $0 until February 2028 |
| Subscriptions and their amounts | Stripe, live, kept in memory for five minutes | Stripe is the biller; our tables keep no amounts and can lag a lost webhook |
| Plan payments by month | Stripe paid invoices | The only record of a renewal |
| Tickets, orders, donations, tips, domains | Our tables | Each row carries the sale and the fee |
| Who stopped paying | Our tables | The webhook writes the cancellation where the plan lives |
| Failed payments, disputes | `stripe_webhook_events` | The same rows Site Watch counts |

**When Stripe does not answer.** The page still renders. Our tables say who pays, subscription amounts read "Not known", plan revenue falls back to the first checkout each plan made, and a banner names what is missing. Nothing is guessed from a price list. Reload after a minute; a failed read is never kept.

**When a number looks wrong.**

1. A cash line is wrong: the payment is written on the Space's Founder record or its hand-recorded agreement. Fix the record; the page has no numbers of its own.
2. Stripe and the page disagree: read "Check against Stripe" in the page footer. It names each month where Stripe's card total and our records differ. A difference is usually a payment link sale (no row of ours) or a sale whose webhook was lost (`reconcilePendingSales` repairs those).
3. A Space is missing from "Who pays today": it holds no live Stripe subscription, no paid Founding Year and no paid-up agreement. A comped Space is counted apart on purpose.

## Budget view

`/admin/budget` (LIVE-3744) is the one page that says what Frequency spends each month, by category, against a monthly limit. Site Admin and up, plus any staff role that can read Finance, the same door as Money. Only Site Admin and up can change a number. Loader `lib/ops/budget.ts`, rules `lib/ops/budget-core.ts`.

**Where each category comes from.**

| Category | Source | Why |
|---|---|---|
| AI | `ai_usage`, live, summed by month | The site writes a row with its cost for every paid model call |
| Ads | Google Analytics `advertiserAdCost` by day, live, through the Site Watch sign-in | The Ads link is on; no Google Ads API is wired. It can run a day behind, and the invoice is the final word |
| Hosting, Database, Email, Payment fees, Domains and tools, Other | Entered by hand: `ops_budget_months` (the month's amount) and `ops_budget_entries` (dated one-off entries) | No billing read is wired for Vercel, Supabase, Resend, Google Workspace or domains. Stripe's processing fee sits on balance transactions, which Money does not read |
| Limits and the agreed spending limit | `platform_settings`, key `ops_budget` | One small document |

**How to read it.** "Not entered" means a person has not typed that month's amount; type 0 where nothing was spent. "Not available" means a read failed. Neither is ever shown as $0, so a total can be short and the page says which categories it leaves out. The month at this rate is an estimate from the live categories only. A one-off entry above the agreed spending limit is marked "Needs both of you".

**Turning on entry.** The page ships before its tables. Until migration `20270349960000_ops_budget.sql` is applied (the house way: `execute_sql` for the DDL, then the ledger insert at the file's own version, see `docs/DATABASE.md`), AI and Ads show, limits can be set, and the page says entering spend is not switched on yet. Nothing else needs switching.

**If Ads says not available.** The reporting sign-in did not answer, or Google Analytics returned no ad cost at all for six months (the Ads link is off). Check Site Watch first: it uses the same sign-in. A by-hand amount for Ads stands in until the read is back.


## Decisions, vendors and support times

Three COO tools from LIVE-3746. Decisions and Vendors and access are Site Admin and up, to view and to change. The support block follows the support page's own gate.

**Decisions** (`/admin/decisions`, loader `lib/ops/decisions.ts`, rules `lib/ops/decisions-core.ts`). The log of what was decided, by whom and at which of the three levels. There is no delete on purpose: a decision that turned out wrong is reversed, and the reversal is stored beside the original. A reversed decision can no longer be changed. A level 2 decision cannot be saved as decided with one name. A level 1 decision with an amount above the agreed spending limit shows "Above the agreed limit: this is a level 2 decision"; the limit is the one set on `/admin/budget` (`platform_settings`, key `ops_budget`) and is only read here.

**Vendors and access** (`/admin/vendors`, loader `lib/ops/vendors.ts`, rules `lib/ops/vendors-core.ts`). The register stores HOW people sign in, never a password, a token or a key. The form refuses text that looks like one (`looksLikeSecret`). If a secret is ever found in the register, rotate it in the service first, then clear the field: a value that was stored is in the audit log's before and after. "Left the Team, still has access" compares each named account with Site Admins, Janitors and `team_members`; the page cannot remove access, so do that in the service and then here. "Start from the usual list" adds only the ticked rows, with a name, a purpose and a category and nothing else.

**Support response times** (the block at the top of `/admin/support`, loader `lib/ops/support-times.ts`). First reply is the earliest staff message the member can see (`support_ticket_messages`, `author_kind = 'staff'`, `is_internal = false`), timed from `support_tickets.created_at`. Internal notes and Vera's answers do not count. The target, 24 hours around the clock, is `FIRST_REPLY_TARGET_HOURS` in `lib/ops/support-times-core.ts`. A ticket closed with no public reply is counted apart and left out of the first reply time. No column was added.

**Turning on the two registers.** Both pages ship before their tables. Until migration `20270349980000_ops_decisions_vendors.sql` is applied (the house way: `execute_sql` for the DDL, then the ledger insert at the file's own version, see `docs/DATABASE.md`), each page says it is not switched on yet, the three levels and the usual list still show, and the summaries return null numbers. The support block needs no migration.


## Journey rebuild (JOURNEY_V3)

`JOURNEY_V3` defaults off. Same `envFlag` contract. Off, members get the Journey views as they were; staff (`isStaff`) always get the rebuilt ones (`lib/journeys/v3.ts`), so each view can be checked live as it merges. The rebuild follows the 2026-12-15 Claude Design system "Frequency Journeys": one progress line from `lib/journeys/whats-left.ts`, the `jy-` parts in `app/themes/frequency/members-journey.css`, rails present in Focus.

**Gate before turning it on.** Focus, Course and Library are merged behind the switch and checked by staff at 390, 834 and 1440 px in Commons and Commons night, including a team onboarding Journey and a paid Journey. Owner target: on before the January Run starts (2027-01-07). Then set `JOURNEY_V3` to `1` and redeploy. To roll back, unset it and redeploy.

## Site Watch

`SITE_WATCH_ENABLED` defaults off. Same `envFlag` contract. The `site-watch` cron (`/api/cron/site-watch`, daily 12:30 UTC, before Vera's 13:00 brief) reads GA4 and Ads cost (Data API), Search Console (clicks and sitemaps), real-visitor Core Web Vitals and rage clicks (`interaction_events`), email bounces, complaints and delays (`email_events`), failed payments and disputes (`stripe_webhook_events`), stale crons (`cron_run_markers`), queue lag, sign-ups, code scans from datacenter towns and a live fetch of six public pages (status, time, security headers). Rules in `lib/site-watch/rules.ts` compare each number with its own recent baseline. One row per problem in `site_watch_findings`; the run log is `site_watch_runs`. Staff read it at `/admin/site-watch` and Vera answers it as the `site_health` admin question.

**Safe fixes it applies by itself:** resubmit `https://frequencylocal.com/sitemap.xml` in Search Console when it reports errors or Google has not read it in a week, and ping IndexNow when the `indexnow` cron is stale. Nothing else is changed. New warn or critical findings email web_role admin staff once (dedupe per day); a finding that persists is not re-sent.

**Gate before turning it on.** The reporting service account (`GA4_REPORTING_CREDENTIALS_JSON`, `frequency-analytics@frequency-web.iam.gserviceaccount.com`) is Viewer on GA4 property 539919559 and a Full user on Search Console `sc-domain:frequencylocal.com` (both set 2026-12-09), and the migration `site_watch` is applied. Run `?dry=1` first: it reads and evaluates without writing, fixing or emailing, and lists any source that failed. Then set `SITE_WATCH_ENABLED` to `1` and redeploy.

**Google sign-in without a key (HYG-262).** Production holds no `GA4_REPORTING_CREDENTIALS_JSON`. Site Watch then exchanges the deployment's Vercel OIDC token through `GCP_WORKLOAD_IDENTITY_PROVIDER` (the outreach pool, EMAIL-115) and calls `generateAccessToken` for `GA4_REPORTING_SERVICE_ACCOUNT` (default `frequency-analytics@frequency-web.iam.gserviceaccount.com`). For that to work, the reporting account grants **Service Account Token Creator** to the production principal `principal://iam.googleapis.com/projects/<pool project number>/locations/global/workloadIdentityPools/vercel/subject/owner:hellofrequencylab-5611s-projects:project:frequency-web:environment:production`, and its project has the Analytics Data API and Search Console API on. Until then the run records `watch.source:ga` and `watch.source:gsc` findings with the refusal status.

**Reading it.** The cron logs `cron.site_watch` with `findings`, `newFindings`, `resolved`, `fixes` and the sources that failed. A failed source is itself a finding ("Site Watch could not read GA4 and Ads"), and the findings from that source are held, not resolved.

**Turn it off.** Unset the flag. The cron returns `skipped`.


## SEO rank check

`SEO_RANK_CHECK_ENABLED` defaults off. Same `envFlag` contract. The `seo-rank` cron (`/api/cron/seo-rank`, daily 14:20 UTC) feeds the competitor half of the Insights Search tab (`/admin/insights?tab=search`, LIVE-4540). Each run collects checks still queued at DataForSEO; once per week (Monday-start, UTC) it adds our 30 best Search Console queries to the watch list, then posts one Google organic check per active keyword (100 results deep, local keywords searched from San Diego, the rest from the United States). Watch list and competitors live in `seo_keywords` and `seo_competitors` and are edited on the tab; results in `seo_rank_checks`. The Search Console half of the tab needs no switch: it reads with the Site Watch sign-in.

**Cost.** DataForSEO Standard queue, about $0.006 per keyword at 100 deep. The weekly post is capped at 200 keywords (`MAX_ACTIVE_KEYWORDS`), so at most about $1.20 a week. Funds are a prepaid balance (minimum $50).

**Gate before turning it on.** Migration `seo_tracker` applied; a DataForSEO account with a funded balance; `DATAFORSEO_LOGIN` and `DATAFORSEO_PASSWORD` (Dashboard, API access) set in Vercel Production. Then set `SEO_RANK_CHECK_ENABLED` to `1` and redeploy. The first run posts the week; the next day's run collects it.

**Reading it.** The cron logs `cron.seo_rank` with `collected`, `stillPending`, `failed`, `posted`, `seeded`, or `skipped` with the reason. A check pending for three days is marked failed.

**Turn it off.** Unset the flag. The cron returns `skipped`; the tab keeps the history it has.
## GA4 report reader

Read GA4 (property 539919559) from a terminal, not a browser (HYG-270). `POST /api/analytics/report` runs Data API reports as the same keyless reporting account Site Watch uses, so nothing new is granted in Google and no key exists anywhere.

**Use it.**

1. `node scripts/ga-report.mjs ticket` makes a ticket, keeps it in a private temp file and prints one `insert ... on conflict` statement for `platform_settings`. Run that statement on production. It carries only the ticket's hash and an expiry 8 hours out.
2. `node scripts/ga-report.mjs channels,source_medium,landing_pages,pages,cities,key_events 2026-12-06 2026-12-12` prints each report as tab-separated rows with a TOTAL line. Dates are the GA4 property calendar (`YYYY-MM-DD`, or `today`, `yesterday`, `7daysAgo`). `--limit 25`, `--hosts all`, `--raw` for JSON.
3. Anything else: `--json '{"start":"...","end":"...","dimensions":["sessionSource","sessionMedium","city"],"metrics":["sessions","engagedSessions"],"filters":[{"field":"city","match":"in","value":["Ashburn","Boardman"],"not":true}]}'`. Up to 8 reports per call under `reports`. Field names are the GA4 Data API's.

**Named reports** (`lib/analytics/ga-report.ts`): `channels`, `source_medium`, `campaigns`, `landing_pages`, `pages`, `cities`, `key_events`, `key_events_by_channel`, `events`, `days`, `devices`.

**Reading it.** Session and page reports are limited to the production host. Key-event reports read every host, because server-side key events (`sign_up`, `generate_lead`, `event_rsvp`, `purchase`) arrive with no host; `keyEvents` on a host-limited report undercounts and the report says so in `notes`. Datacenter towns are still in the rows: filter them before quoting people.

**Bot screens (LIVE-4848).** Site-host reports leave out the screens `GA_BOT_SCREENS` lists (`1280x1200`, a headless browser network that made 64% of sessions on Dec 10-24 2026, and `800x600`, a data-centre crawler), and say so in `notes`. Pass `"bots":"keep"` (CLI `--bots keep`) to read the raw property. The Insights scoreboard and Site Watch's day trend read the same way. A new bot shows up as one screen size with almost no engaged sessions: add it to the list.

**Gate.** A bearer ticket whose SHA-256 sits in the service-role-only `platform_settings` row `ga_report_ticket_v1`. A row that is expired, or claims more than 12 hours of life, opens nothing. 401 means mint a new ticket. 400 names the bad field or date. 502 is Google or the keyless sign-in (see Site Watch above).

**Turn it off.** Delete the `ga_report_ticket_v1` row.

## Launch-day search checklist

Run this once, in order, on launch day (LIVE-2306). Steps 1, 2 and 4 need Daniel's own Google and Microsoft accounts; a build thread can only check the results.

1. **Verify the domain in both consoles.** Google Search Console: add `https://frequencylocal.com` and use the HTML tag method. Put the content value in `GOOGLE_SITE_VERIFICATION` on Vercel Production. Bing Webmaster Tools: do the same with `BING_SITE_VERIFICATION` (the `msvalidate.01` value). Both are read by `metadata.verification` in `app/layout.tsx`, so redeploy, then press Verify in each console. A DNS TXT record at GoDaddy also works and survives a redeploy.
2. **Submit the sitemap to both.** In each console, submit `https://frequencylocal.com/sitemap.xml`. It comes from `app/sitemap.ts`. Expect it to read as Success, with the discovered URL count close to the number of `<url>` entries.
3. **Confirm IndexNow is pinging.** Follow [IndexNow ping](#indexnow-ping): first check that `https://frequencylocal.com/<key>.txt` returns the key, then set `INDEXNOW_ENABLED=1`, then run `/api/cron/indexnow?dry=1`. The next 14:00 UTC run should log `cron.indexnow` with status 200 or 202.
4. **Claim and fill the Google Business Profile.** Claim Frequency at business.google.com. Set the service area to North County San Diego, use the same name, URL and category as the site, and set the website link to `https://frequencylocal.com`. Add the profile URL to `SOCIAL_PROFILES` in `lib/site.ts` only if it is a public profile link.
5. **Spot-check the public pages.** Each of these should render on production, return 200 and appear in `/sitemap.xml`: `/north-county-san-diego`, the town index `/discover/cities` and one live town under it, `/llms.txt` and `/robots.txt`. In Search Console, use URL Inspection on `/north-county-san-diego` and request indexing.

**Reading it.** A week later, Search Console Pages should show the core pages as indexed, and Bing should list the sitemap as processed. A page shown as "Discovered, not indexed" is not a bug. A page shown as "Excluded by noindex" or as a 4xx is a bug.

## Local public-site draft projection

For an explicitly reviewed local Group preview, `LOCAL_SITE_CONTENT_PROJECTION` may point to an absolute local JSON manifest. The read seam activates only when `VERCEL_ENV=development` and `NEXT_PUBLIC_SITE_URL` names `localhost`, `127.0.0.1`, or `[::1]`. The Group's exact Space ID and slug, current public-document hash, reviewed-operations hash, authored names, replacement values and permitted public document paths must all match. A refusal stops that local render instead of silently applying drifted edits.

This projects reviewed fields into a copy of the canonical public Space read. It never changes the database, the website publish gate, the editor draft, private settings, DNS or provider configuration. Real Next rendering and hydration use the copied documents; the page says “Local draft preview” and is noindex. The path is local runtime configuration only: never set it in Vercel or publish the manifest. Rebuild production from source without the local setting; never deploy the local preview artifact/cache. To disable it, unset the path and restart a clean local preview so cached rendered draft pages are discarded. Publishing approved content remains a separate normal website-editor action.

## Connected search evidence

Owner-requested Google Search Console and Bing Webmaster reviews live in Space settings → Coach preferences. Implementation tracking belongs to LIVE-1378 in the merged backlog; this section is an operating procedure, not release status.

Before enabling connections, apply reviewed migration `20270346025300_space_discovery_connections_private.sql` through the canonical migration procedure after fresh disposable database CI and the full migration/grant checks pass. Confirm RLS is enabled and public/anon/authenticated have no table or column grants. Only the server service role may access sealed connection records. The additive table can remain during an application rollback; do not drop credentials or restore browser grants. Roll back application code first, then explicitly forget connections if required.

Configure server-only `DISCOVERY_OAUTH_ENCRYPTION_KEY` as canonical base64 for exactly 32 random bytes using the approved secret manager. Never print or commit it. Configure existing `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET` and `BING_WEBMASTER_CLIENT_ID` / `BING_WEBMASTER_CLIENT_SECRET`. Register exact application-origin callbacks `/api/integrations/discovery/google/callback` and `/api/integrations/discovery/bing/callback` (production app origin currently `https://frequencylocal.com`). Use only `https://www.googleapis.com/auth/webmasters.readonly` and `Webmaster.read`; never authorize management/write scopes. Google requires Search Console API access enabled in the existing Cloud project. Bing PKCE parameters are sent defensively; provider enforcement is not claimed without account acceptance. Opaque one-use state and confidential-client exchange remain mandatory.

A direct Space editor enables purpose-specific discovery consent and supplies the exact verified property, then follows the provider consent flow. Google must confirm owner/full-user permission; every statistics query is limited to independently owned Space profile/published-site URLs, even for Domain properties. Bing requires a verified dedicated published custom-domain root: shared Frequency properties cannot be reviewed. No provider account access extends Space authority.

To verify account acceptance, use an authorized owner session, connect each provider, review evidence, inspect property/period/provenance/limitations, and confirm another Space/editor cannot reuse the connection. Missing rows and permission/consent failures must remain unavailable rather than zero performance. Reviews are on demand with a normal-operation cooldown, not scheduled ingestion. No raw search queries, model copy, publishing or provider mutations are part of this flow. Avoid recording credentials/codes/state URLs in receipts.

Forget connection clears stored secrets even after consent expiry/revocation. It does not revoke the provider's own app grant: the owner can revoke that in the provider account. A missing/changed encryption key fails closed; restoring the original key restores decryption, while intentional key rotation requires forgetting and reconnecting existing records. Do not silently substitute another application secret. Callback replay, expired state, changed ownership/consent, or a concurrent disconnect must not save or resurrect credentials. Investigate sanitized unavailable outcomes and exact generation/revision boundaries; never log token payloads.

### Search callback diagnostics

The fallback owner hub and Coach preferences render only fixed outcomes: `missing_state` means no nonempty state was returned; `malformed_state` means the opaque state shape changed or was duplicated; `rejected_state` means a well-formed attempt could not be consumed under current authority. The last outcome intentionally does not reveal whether a record exists, which actor owns it, or whether consent changed. None permits token exchange. Start a new connection from Coach preferences after checking sign-in and current permission. Do not use the latest pending record or a cookie alone to accept a code, and do not remove state validation to accommodate a provider.

For provider troubleshooting, record only the fixed outcome and provider name. Do not capture callback URLs, query values, authorization codes, state, raw errors or token payloads in logs or receipts. Bing documentation does not establish PKCE enforcement or state echo, so live owner acceptance remains required; diagnostic categories do not establish a provider bug or a successful connection.

Bing authorization uses wire scope `webmaster.read` (the lowercase form follows the official OAuth request example); the private broker retains canonical `Webmaster.read`. Only the exact read-only token-response aliases `Webmaster.read`, `webmaster.read` and `Read` normalize; unknown, mixed, duplicate and management scopes are rejected. A fixed `provider_invalid_scope` notice means the provider rejected the requested permission. It displays no raw error description and cannot authorize a state-less callback. Confirm the narrower request with an authorized live owner before treating Bing acceptance as complete; never retry with a management scope to work around rejection.

## Atomic manual room writes

`ROOM_ATOMIC_WRITES` is ON in production (set to `true` on 2026-10-27, after the migration 20261027033306_atomic_manual_room_writes.sql was applied and its staging acceptance passed; HYG-205 closed 2026-11-09). On, creating a room, changing a member's room role and leaving or removing someone go through the three service-only room RPCs and fail closed, with no fallback to the old separate writes. The activation and rollback steps live in [ROOM-ATOMIC-WRITES.md](ROOM-ATOMIC-WRITES.md). **Turn it off:** blank it and redeploy; the old writes come back. No account/profile cascade or system provisioning policy changes are included.

Post-consent callbacks use fixed stages: `token_exchange_failed`, `property_scope_changed`, `provider_property_unverified`, `provider_auth_failed`, `property_provider_unavailable`, `property_provider_invalid_response`, `property_provider_rate_limited`, or `storage_failed`. The optional `provider_status` is limited to400/401/403/404/408/429/500/502/503/504; it is not a provider body, token or raw message. Token approval is not property verification, and property verification is not a successful save. Check these stages before changing account configuration.

The pinned API transport intentionally discards non-2xx bodies: HTTP400 alone cannot establish InvalidToken, and missing fetch instrumentation cannot establish that no API request ran. Bing uses documented Bearer authentication with JSON/HTTP; do not add an API-key fallback, management scope, or relaxed property/state gate to mask a provider failure. Preserve only the fixed stage and bounded status in receipts; never log raw responses or callback parameters.

## New site builder

`BUILDER_V3` (blank by default) makes the new builder (docs/EDITOR-NEXT.md, BLD-101 onward) the website editor for every owner. Off, the current editor renders and any owner can open the new one at `/admin/editor?builder=v3`; `?builder=classic` always forces the current one. Both read and write the same draft, so switching back loses nothing. Turn it off by unsetting it.

The cutover runs in three steps (BLD-108, shadow render and cutover):
1. **Shadow.** Both editors read the same document; `lib/builder/shadow.ts` compares what each shows (sections, names, hidden per device, fields) over the frozen kit corpus (`lib/builder/shadow.test.ts`, zero or explained delta) and, whenever the new builder opens a real draft, logs any unexplained difference as `[builder shadow] <host> ...` in the server log. Gate for step 2: the test is green and the log shows no `[builder shadow]` line for a week of `?builder=v3` use on internal Spaces.
2. **Cohort.** `BUILDER_V3_SPACES` (blank by default) lists Space slugs, comma separated, that get the new builder as their website editor; start with `danieltyack` and the Frequency-owned demo Spaces, then the owner's cohort. `?builder=classic` still opens the current editor for them. Gate for step 3: the owner has used it on danieltyack.com and said it is ready, and the log stayed clean for the cohort.
3. **Everyone.** Set `BUILDER_V3`; then clear `BUILDER_V3_SPACES`. Rolling back is unsetting the switch: no data moves, both editors write the same draft.

## Site theme stylesheet pilot

`SITE_THEME_STYLESHEET_PILOT` (blank by default, read through `envFlag`) makes the site render link a hashed theme stylesheet from `public/_site-theme-assets` instead of inlining the theme CSS (LIVE-1862). It only takes effect on a non-production built preview: `components/sites/site-theme-stylesheet.ts` ignores it when `NODE_ENV` is not production or `VERCEL_ENV` is production. Set it for both `pnpm build` and `pnpm start` on a test host, because prebuild generates the assets.

Gate before it is ever wanted on production: measure first-visit and repeat-visit cost on a built site (`scripts/site-theme-css-measurement.mjs`), keep inline if the first visit regresses, and keep `check:build-budget` and `check:shell-weight` green. Roll back by unsetting the switch; the inline path is the default.

## Frequency Hunts switches

Six capability switches (`lib/hunts/flags.ts`, all blank = dark; the seven expansion switches are in the next section), `1` / `true` / `on` = on): `HUNTS_ENABLED` (browse, entry, the player's own run), `HUNTS_CLAIMS_ENABLED` (a scan may credit a mission), `HUNTS_REWARDS_ENABLED` (a credit may grant a reward), `HUNTS_AUTHORING_ENABLED` (creators draft and publish), `HUNTS_WORKER_ENABLED` (the outbox worker delivers), `HUNTS_COMMERCE_ENABLED` (paid Experience Passes, store-item benefits, the finance view; activation gate: the D7 funds-flow sign-off on FH-035 and a green `hunt_commerce_state` kill switch drill). Each is on only when its parent is: claims, authoring, the worker and commerce need `HUNTS_ENABLED`; rewards need claims. Setting a lower rung alone never opens a higher one.

`HUNTS_CLAIMS_ENABLED` also opens the staff door (`POST /api/hunts/staff/verify`, FH-020S), which signs and checks one-time player codes with `HUNTS_PROOF_SECRET`. Set that secret in Production before turning claims on: production refuses to fall back to the service-role key and the door answers 500 until it is set. A held claim is decided through `hunt_claim_review` (approve, reject or an audited override); an approval resumes it exactly once.

Gate to turn one on: every Hunt migration up to the rung is applied in Frequency Community (hunt_outbox for the worker, hunt_claim_apply for claims), the legacy check-in, reward and commerce paths show no change with all switches off, and the rung below has run clean. Order: enabled, claims, authoring, worker, rewards. Rollback is unsetting the switch: no data moves, claims already credited stay credited, and outbox rows wait for the worker to return.

**The finish notices (FH-031V).** With `HUNTS_WORKER_ENABLED` on, the `hunt-outbox` cron (every 15 minutes, CRON_SECRET, heartbeat wrapper, unmonitored on the 20-check plan) leases up to 25 `finale_inapp` and 25 `finale_email` rows per run and sends each through the notification router, so the finisher's own lifecycle switches, suppression and mutes still decide. A row the member's switches refuse completes as `quiet`; a row that throws is failed back with its error and retried by the outbox. Each run logs one `cron.hunt_outbox` line (sent, quiet, skipped, failed, budget); with the switch off it logs `cron.hunt_outbox.skipped` and answers `{ skipped: 'switch off' }`. A stuck row: `select consumer, status, attempts, last_error from hunt_outbox where consumer like 'finale_%' order by created_at desc limit 20`.

`HUNTS_GUEST_ANALYTICS_ENABLED` (FH-025, `lib/hunts/analytics.ts`, blank = off, needs `HUNTS_ENABLED`) lets a signed-out visitor's Hunt events leave for Google Analytics. Off, a guest's scan is counted in the first-party ledger only. A member's Hunt events are forwarded only with that member's recorded analytics consent, and a venue's staff events are never forwarded, whatever this switch says. Every Hunt event carries only the closed dimensions on the allowlist (reason class, medium, cohort, assurance, the Hunt id, replayed): no location, code, venue or contact. Gate to turn it on: the privacy owner has signed FH-023 and named guest forwarding in that sign-off, and the consent banner covers signed-out visitors in every region the Hunt runs. Rollback is unsetting it.

### Frequency Hunts expansion switches

Seven more switches in `lib/hunts/flags.ts` (FH-048T, owner ruling 2026-11-29: every expansion gets its own). All blank = dark. Each opens one expansion and nothing else, and is on only when its own variable and the rung it sits under are on.

| Switch | Opens | Needs | Off also means |
|---|---|---|---|
| `HUNTS_TEAMS_ENABLED` | Expedition teams: the team panel, the roster commands, a team claim | `HUNTS_CLAIMS_ENABLED` | Team rows stay. A solo player is unaffected. |
| `HUNTS_BRANCHES_ENABLED` | Saving a fork or a Mystery in the editor, and judging a Mystery guess | `HUNTS_CLAIMS_ENABLED` | No guess is read, recorded or spent. A fork that is already published is still evaluated, so a live route keeps working; unpublish or release an edition without it to remove one. |
| `HUNTS_EDITIONS_ENABLED` | Releasing a new edition with the printed codes carried, and the two import doors | `HUNTS_AUTHORING_ENABLED` | The editor falls back to its plain publish. A released edition is not undone. |
| `HUNTS_PARTNERS_ENABLED` | Partner venue invites and the partner pages | `HUNTS_AUTHORING_ENABLED` | Accepted partners and their credit stay; a venue still leaves by withdrawal or revocation. |
| `HUNTS_GIFTS_ENABLED` | A Trail's donation ask | `HUNTS_COMMERCE_ENABLED` | No new gift can be tagged to a Trail. Refunds on earlier gifts are still mirrored and totals still read. |
| `HUNTS_SPONSORS_ENABLED` | Freezing a sponsor milestone and issuing its invoice | `HUNTS_COMMERCE_ENABLED` | Nothing new is frozen or invoiced. A payment on an existing settlement is still synced. |
| `HUNTS_PASSES_ENABLED` | Selling a paid Experience Pass through the pass rules | `HUNTS_COMMERCE_ENABLED` | A bound tier refuses a new checkout with the sales-pause line, an ordinary ticket still sells, and refunds, disputes and the finance view go on. |

Gate to turn one on: the rung it needs has run clean, the expansion's own rows in the ledger are closed (teams FH-043U, branches FH-042T, editions FH-044U, partners FH-029S, gifts FH-046T, sponsors FH-047T, passes FH-041S), and for the three money switches the D7 and D8 sign-offs are recorded. Each expansion's events carry `expansion` (a closed set in `lib/hunts/analytics.ts`), so its use and failures can be counted alone before and after. Rollback is unsetting that one switch: no data moves and no other expansion changes. For the three money switches, unsetting the expansion switch is the safe stop; unsetting `HUNTS_COMMERCE_ENABLED` also stops refund handling and stays the last resort.

### Stripe and progressive-dinner pilot gate

Use the [D7 dinner draft](hunts/PRODUCT-DRAFTS-D4-D7-D8.md), the [Experience Pass binding](hunts/EXPERIENCE-PASS-BINDING.md), [paid ticket authority](hunts/PAID-TICKET-AUTHORITY.md) and [refund and dispute policy](hunts/REFUNDS-AND-DISPUTES.md) to agree the pilot scope before enabling sales.

- [ ] Record the pilot Hunt, Space, dates, price and currency, capacity for each seating or route wave, and the named operator for each venue. Confirm arrival windows, dietary and accessibility arrangements, participant terms, cancellation deadlines and what happens if a venue drops out.
- [ ] In the approved Stripe test environment, record evidence for immediate payment success, delayed success and failure, invalid webhook signatures, duplicate and out-of-order events, and mismatched buyer identity. Include a race for the final seat and a successful payment with the browser closed before the redirect. Verify only a valid payment can grant the matching ticket and that replays leave the ticket and capacity consistent.
- [ ] Exercise cancellation, refund and dispute cases. Record the expected ticket, claim and capacity outcome for each alongside the resulting provider state. Reconcile the Stripe payment and refund, the canonical ticket and seat, and any transfer or payout as separate records. A successful payment does not establish a settled payout.
- [ ] Have the pilot operator walk the dinner route and confirm handoffs, guest recovery and the venue fallback. Record the operator, date and evidence. Daniel and the commerce owner sign off on the pilot before sales open. Any real charge, refund, transfer or payout verification stays with the authorized owner and follows the approved payment runbook.
- [ ] If any gate fails, hold new sales through the agreed pilot control. Keep incoming payment and refund reconciliation active and route unresolved obligations to the commerce owner. Record the hold and the evidence required to resume.

Keep FH-041 open until the pilot gate has named sign-offs and the parent probe passes.

## Persistent cart

`COMMERCE_CART_ENABLED` (blank by default, `lib/commerce/cart-flag.ts`) turns on the saved cart: an Add to cart control beside Buy now on `/market/<id>` and the cart server actions in `app/(main)/marketplace/cart-actions.ts`. Off, every action answers `off`, nothing renders and no row is written. The cart stores lines only (product, variant, quantity); price and seller are read fresh at checkout.

Gate to turn it on: migration 20270346039000 (`commerce_carts`) is applied in Frequency Community, a signed-in member can add a product, reload and see it saved, and a signed-out visitor is told to sign in rather than shown an error, and `/cart` lists the saved lines with today's price, lets the buyer change a quantity or remove a line, and says what is no longer for sale. Off, `/cart` answers 404. Turning this on only saves and shows lines. `/cart` lays the lines out by seller with a subtotal each and says what checkout will do before the buyer pays (`lib/commerce/cart-plan.ts`, which asks the same seams the checkout door asks): several sellers are paid in one go, an address is asked for on the secure payment page when something ships, and a cart the door would refuse (two currencies, Frequency Store items with another seller's, a contact-only seller) says why and shows no Check out control. A product with options offers Add to cart for the chosen option.

`COMMERCE_CART_CHECKOUT_ENABLED` (blank by default, `lib/commerce/cart-checkout-flag.ts`) adds the Check out control to `/cart` and opens `startCartCheckoutAction`. It needs `COMMERCE_CART_ENABLED` too. The lines are priced and pruned from the live rows and paid through `createCommerceCheckout` unchanged, so single and multi-seller carts take the funds flow they already have; the cart is emptied after the on-page payment settles, and a buyer who is sent to hosted checkout keeps it until they clear it. Gate to turn it on: the cart switch has run for a day with no errors, a Stripe test-mode cart of two products from two sellers pays and appears in Orders as one split order, and a one-seller cart pays as a normal order. Off, no control renders and the action refuses without reading the cart. Turn it off by unsetting it: no data moves. Turn it off by unsetting it: no data moves.

## Site token requests

`SITE_TOKEN_REQUESTS_ENABLED` (`1` / `true` / `on`) opens the token-request path (PROG-E10, ADR-976 D-1: nobody writes raw CSS). A Space asks for a theme token in words; the request files a support ticket of type `idea` (`lib/sites/token-request.ts`). Activation gate: the owner and the answer time for these tickets (EDITOR-ARCHITECTURE O-4) are named, and the "Need a look the theme does not have?" form in the site builder's Theme tab (`components/sites/editor/token-request-panel.tsx`, drawn only while the flag is on) is the only door. Off, the form is not drawn and the action refuses and files nothing.

## Member Connect tax reporting

`CONNECT_TAX_REPORTING_ENABLED` (`1` / `true` / `on`) lets payout settings show a plain notice when Stripe still needs a member's tax details or their calendar-year earnings near the 1099-K threshold (`lib/billing/connect-tax.ts`, PROG-E7). Stripe files the forms; Frequency only reads and words. Activation gate, owner steps in this order: (1) in the Stripe Dashboard, turn on tax form reporting for Connect (Settings, Connect, tax reporting) and confirm the platform's own tax details; (2) confirm the thresholds in `FORM_1099_THRESHOLDS` against Stripe's current guidance; (3) the notice is the note under the Receive payments card in Settings (`app/(main)/settings/billing/section.tsx`, read by `lib/billing/connect-tax-read.ts`); it only appears for a member with a connected account. Federal 1099-K is $20,000 and 200 transactions; some states set lower thresholds, so the notice is a heads up that points to Stripe, which applies the state rules. Money still moves only behind `host_payouts_enabled`; this flag moves none.

## Live co-editing

`EDITOR_COLLAB` (blank by default) makes the Space page builder join a private Realtime channel (`editor:space:<id>`) so two people editing the same Space see each other's changes. Needs `render_path_space_profile` on (the node builder) and migration 20270346033000 applied (it is). Off, each owner edits alone as before.

`EDITOR_CANVAS` (blank by default) turns on the staff-only canvas preview at `/pages/canvas`: the viewport shell holding a shared-document text editor. Off, the route is a 404. With `?space=<space id>` the canvas joins that Space's live editing room (same as `EDITOR_COLLAB`, which it does not need); without it the document is local. Text is not saved. With `?space=<space id or address>` the canvas also opens that Space page's node document (PROG-E5B): the inspector edits the block picked in the layer list and saves to the Space's page draft (`spaces.preferences.profileLayoutDraft`, never the published page) for an editor of that Space, and only while `render_path_space_profile` is on; staff who are not editors of the Space see it read only. A save from a stale tab is refused, not merged. On that document the canvas also saves a move in the layer tree, a spacing step on the selected block and a block added from the inserter (PROG-E6B), all to the same draft through the same guarded write. Also the switch for versioned page publishing (PROG-E0): with it on, publishing a page calls `publish_page_version` (migration 20270346043000, apply it BEFORE turning the switch on), which writes an immutable `page_versions` row and swaps `pages.published_version_id` in one transaction while still dual-writing `published_data`. Off, publish is the old upsert. It also opens the staff-only Loom composer at `/pages/loom` (PROG-E9): an operator saves a function declaration as JSON data, and `lib/loom/store.ts` writes it to `loom_functions` only after `validateLoomFunction` accepts it (migration 20270346048000, apply it BEFORE turning the switch on, or every save fails and the saved list is empty). Off, the route is a 404, the store reads nothing and refuses every write. It also turns on the App instance writer (PROG-E0 tasks 16+17): publishing a Space page records each placed block in `app_instances`, keyed by node id (`lib/apps/instances.ts`, migration 20270346140000, apply it BEFORE turning the switch on; until then every sync fails quietly and the publish still succeeds). Off, nothing is written. It also mounts Vera's questions-only block coach on the selected section in the website builder (LIVE-4636): the owner sees a Vera asks panel under the section's fields, and its calls spend under the `seed-compose` AI budget key. Off, no panel is drawn and nothing is spent.

**Vera infographic drafts (LIVE-4947, ADR-2049).** `SITE_VERA_INFOGRAPHIC_ENABLED` defaults off. On, the website builder's Add > Infographics tab shows Draft one from your words: `draftInfographicFromWords` checks the site admin (`authorizeWebsiteEditor`), Vera (Haiku, feature `infographic-draft`, $1/day, per-Space cap, per-person rate limit) returns the envelope only, and `parseInfographicDraft` drops styling keys, refuses dashes, and turns every number that is not written in the pasted notes into an empty number, which holds Publish. The draft lands as a new section in one undo step; nothing publishes. Off, no box is drawn and nothing is spent. **Gate:** ten staff drafts read for invented numbers or words, then everyone with Vera on.

Gate to turn it on: two browsers signed in as owners of one Space both open the page builder; an edit in one appears in the other within a couple of seconds and neither page doubles its rows. A signed-out or non-owner session must be refused the channel (it fails closed). Turn it off by unsetting it: no data moves, the draft is still saved by the normal autosave.

## Per-device settings on Space pages

`SPACE_PAGE_DEVICE_OVERRIDES` (blank by default; `envFlag`: `1` / `true` / `on`) makes a public Space page draw a block's tablet and phone settings (PROG-E5C) and gives the Space page builder the controls that set them (PROG-E5D). It is one switch for both on purpose: an owner can never set something the public page will not draw. Off, the builder shows no device controls, every Space page draws its desktop content only and its markup is exactly what it was. On, it still changes nothing unless `render_path_space_profile` is on and the page has a block with a tablet or phone setting; a page with none renders the same bytes either way (tested on the frozen corpus).

How it draws: the page is cached and does not know the screen, so a block with a different tablet or phone setting is written into the page once per different content, and CSS shows the one copy that fits (under 601px wide is a phone, under 1025px a tablet, the widths published websites break on). The other copies are `display: none`, so they are not read out or focusable, and only the desktop copy may feed a search snippet (`data-nosnippet` on the rest). Code: `components/entity-blocks/device-variants.tsx`, `lib/builder/node-responsive.ts`, called from `components/widgets/space-profile/space-profile-modules.tsx`.

Known limits while it is on: a block with overrides costs one extra copy of its markup per different device content (a block that loads its own data loads it once per copy); a contact form with overrides is mounted once per copy, and only the visible one can be used.

In the builder (PROG-E5D): with the switch on and `render_path_space_profile` on, the Space page builder (the rail beside the Space page, and the two-pane editor at Manage, Layout) shows Desktop, Tablet and Phone. On Tablet or Phone the page is held to that device's width (820px, 390px) and every block is drawn with that device's settings. An edit there is stored for that device only, as the fields that differ from desktop; desktop stays the base. The selected block lists where each setting comes from (Set for phone, Set for tablet, Inherited from desktop) with a Reset to desktop on each one the device changed. It saves through the same draft save as every other edit and publishes the same way. Blocks that draw live data (Events, Team and the like) are the same on every device, and the builder says so. Limits: the preview narrows the page, it does not change the browser's width, so a style that follows the screen width (not the block's own width) shows its real phone form only on a phone; Undo right after a device edit can leave the old words in a text box on the page until the device is switched. A list (links, images, features, cards) emptied on a phone stays empty on the phone (LIVE-4634). Code: `lib/builder/node-device-edit.ts`, `components/entity-blocks/node-device-controls.tsx`, `components/entity-blocks/live-node-grid.tsx`, `components/entity-blocks/space-canvas/`.

Gate to turn it on, in this order: (1) `render_path_space_profile` is on; (2) on a preview deploy with the switch on, in the Space page builder choose Phone, change a heading, publish; the page shows the phone words on a real phone and the desktop words on a laptop, and never both; (3) with a screen reader on the phone, the block is read once; (4) View Source on a Space page with no per-device settings shows no `data-device-copy`. Then set it to `1`, `true` or `on` and redeploy. To stop: unset it and redeploy; nothing stored changes and every page goes back to desktop content.

Editor bytes in the bundle: `check:editor-bundle-bytes` runs last in `postbuild` and fails the build when a route outside `/pages/canvas` names a chunk that carries the collaboration runtime. It was advisory until 2026-11-16 and was armed after the production build of `main` printed it green (PROG-E0C; the rule is DEPLOY-SAFETY.md rule 13). A failed build did not ship: the previous deployment keeps serving. Read the gate line in the build log, then:

- **`❌ ... the CRDT runtime is in a chunk named by N route(s) outside the editor` (exit 1).** A real finding. The log lists each route and chunk. Find the import that pulled `yjs`, `y-prosemirror` or `lib/editor-crdt` into that route (`pnpm check:editor-crdt-importers` lists who may import them; the usual cause is a static import of an editor component from a shared layout, a barrel file or a member page). Move it behind the editor route or behind a dynamic `import()`, as `components/entity-blocks/editor-collab.tsx` does. If production is waiting, revert the PR first and fix after (section 6). **agent**
- **`❌ ... COULD NOT LOOK` or `CRASHED` (exit 79).** The gate could not read the artifact. It is not a finding about the artifact and it is not a pass. The line names which: no route manifests, the runtime in no chunk, no manifest matching `EDITOR_ROUTES` (the canvas route moved: update `EDITOR_ROUTES` to the new path in the same change as the move), or chunk names that resolve to nothing on disk (a compiler upgrade changed the manifest shape: fix the reader in `scripts/check-editor-bundle-bytes.mjs` and add the new shape to its test). Revert the change that caused it, then repair the gate with a fixture of the new shape. **agent**
- **A `⚠️` line under a green `✅`.** The build shipped. One manifest would not load, or the editor route names no carrier. Open a backlog row; do not ignore it twice.

Never make it pass by adding a route to `EDITOR_ROUTES` that is not an editor, by re-adding `|| true` or `--warn-only` in `postbuild` (a test fails both), or by deleting a fingerprint. A member page that is not an editor does not pay for multiplayer.

Known edges: a remote edit enters the editing tab's undo history; every open tab saves the same draft (idempotent); two tabs opening in the same instant may briefly seed twice and repair on the next edit.

## PostGIS reference table (`public.spatial_ref_sys`)

Frequency Community (`azsqfeonabsbmemvddqd`), PostGIS 3.3.7 in `public`, not relocatable. Read-only catalog check, 2026-11-09:

- The table is owned by `supabase_admin`, RLS is off, and `anon` and `authenticated` hold INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES and TRIGGER on top of SELECT.
- Writes are still refused: the production triggers `sec007_rows` and `sec007_truncate` are enabled (SEC-007). The grants are the remaining advisor finding.
- Do not move the extension, change its owner, or enable RLS. Both would break `st_transform` and every spatial query that reads this table.
- The `postgres` role cannot revoke these grants because `supabase_admin` issued them. The SQL Editor attempt rolls back with `SEC-007: browser write privileges remain`, changing nothing.

Fix, in order:

1. Send Supabase support the request below. It needs no data change.
2. After they confirm, run the check query and expect `false, false, true`.
3. Close SEC-POSTGIS-PUBLIC by making that check pass.

The permission-only SQL they would run is `scripts/ops/secure-postgis-reference-table.sql`. It is not a registered migration. Never put it in `supabase/migrations/`.

Support request text: "Project azsqfeonabsbmemvddqd (Frequency Community). Please run as supabase_admin: REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.spatial_ref_sys FROM PUBLIC, anon, authenticated; keep SELECT for every role and leave service_role unchanged."

Check query:

```sql
select has_table_privilege('anon','public.spatial_ref_sys','INSERT,UPDATE,DELETE,TRUNCATE') as anon_can_write,
       has_table_privilege('authenticated','public.spatial_ref_sys','INSERT,UPDATE,DELETE,TRUNCATE') as auth_can_write,
       has_table_privilege('anon','public.spatial_ref_sys','SELECT') as anon_can_read;
```

## Google Ads conversion (sign_up)

Signups reach Google Ads through GA4, not through a second tag. `app/auth/callback/route.ts` passes the browser's `_ga` identity to `track('account.created')`, which sends the GA4 key event `sign_up` once per real signup (Measurement Protocol, needs `GA_API_SECRET`, production only). No `_ga` cookie, no event: a visitor who declined analytics is never counted.

Owner steps (Daniel), all in the Google UIs: link the GA4 property to the Google Ads account; mark `sign_up` as a key event in GA4; import it into Ads as the conversion and set the campaign goal to it. Do not count visits to `/onboarding`: returning members land there too.

Check: GA4 Admin, DebugView or Realtime shows `sign_up` after a fresh signup in the same browser that clicked an ad (`?gclid=` on the landing URL). Known gap: a magic link opened in a different browser than the one that clicked the ad has no `_ga` cookie and is not counted.

## Lifecycle cap

`LIFECYCLE_CAP_ENABLED` (EMAIL-047). Off by default: every lifecycle sender behaves as before and nothing is read or written. On: `reserveLifecycleSend` (`lib/lifecycle/cap-io.ts`) holds a lifecycle email when the address already got one in the last day (rank 1 emails are exempt from the daily cap) or three in the last week, and claims a row in `lifecycle_send_log` unique by dedupe key. The nurture runner, the launch come-back, the launched welcome, the Create a Space and quick builder draft reminders and the operator day 0, 1, 3 and 7 emails call it right before they enqueue (EMAIL-064); a capped or errored answer leaves the email due for a later run without claiming its own log row.

**Gate before turning it on:** migration `20270346045000_lifecycle_send_log.sql` is applied in Frequency Community and its ledger row recorded. A read or write error answers `error`, the sender skips and retries next run, so flipping it on without the table pauses nurture rather than sending unmetered.

**Watch:** `lifecycle.cap.held` (info) counts held sends with the reason and when they retry; `lifecycle.cap.read_failed` and `lifecycle.cap.claim_failed` (error) mean the table or the grant is wrong.

**Off:** blank the variable; held sends go out on their next run.


## Partner split

**OFF since 2026-12-08 (LIVE-3159, owner: "Turn off the split and don't have Feargal in there").** No Stripe event tags a new payment any more, and Feargal is not a payee anywhere in `lib/billing/partner-split.ts`. Space plan and Business of Community income stays on the Frequency platform account.

**What is left.** A payment tagged while the LIVE-2667 split ran (PaymentIntent metadata `partner_split=1`, transfers in `transfer_group psplit_<payment intent>`) now pays its WHOLE net (after Stripe's fee, less refunds, plus dispute nets) to Daniel's payout account (`profiles.stripe_account_id` of @danieltyack). The half-hourly reconcile-transfers cron tops it up to that target, and a refund or chargeback still reverses it, until 2027-05-15. On 2026-12-08 the only tagged payment was Jack up The Vibe's Founding Year (`pi_3UkB2CPhyalyRPP11gnQ9VRm`): Daniel held $213.95 and the cron adds the $213.96 that had been Feargal's half.

**Kill switch:** `PARTNER_SPLIT_PAUSED` (envFlag). Set it and redeploy to stop every transfer and reversal for tagged payments. It was set on 2026-12-08 while this change shipped and blanked after, so the top-up could run.

**Watch:** `partner_split.transferred` / `partner_split.reversed` (info), `partner_split.settle_failed` (error). In Stripe, search payments for `metadata['partner_split']:'1'`.

**The Business of Community link** (LIVE-2742) still carries `partner_split=1` metadata. Nothing reads it on a sale now.

## Start-up split

**What it is (LIVE-3870, owner 2026-12-15).** Each calendar month (Pacific), what Frequency keeps from the payments that land in its Stripe account is split 50/50 between Daniel Tyack and Emily Rajcic until each has $5,000; anything above $10,000 stays in the account. Owner rulings 2026-12-15: counted after Stripe fees and refunds; everything Frequency keeps (plans, Founding Years, Business of Community, the fee Frequency keeps on Space sales; never the host's share; cash is not counted); both halves pay out by transfer; payments from Dec 14 2026 00:00 Pacific on. Rule: `lib/billing/startup-split-core.ts` (pure, `STARTUP_SPLIT`). Money: `lib/billing/startup-split.ts`. Ledger: the "Start-up split" section on `/admin/money`.

**Stripe is the ledger.** Every transfer carries metadata `startup_split=1`, `charge`, `month`, `payee`, in `transfer_group ssplit_<charge>`. Each pass recomputes every month from Stripe and moves only the difference between a payment's target and what the payee holds from it, so a refund takes money back and lets a later payment that month use the freed room. Idempotency keys are `ssplit:<charge>:<payee>:<count>:<target>`.

**Payees' accounts.** A share is paid only into `profiles.stripe_account_id` on the payee's own profile, once Stripe says transfers are active. Emily has none yet: her share shows as owed and is paid on the first pass after she connects (Settings, Billing, payouts). Nothing is ever sent to anyone else.

**Gate before turning it on:** the owner says go on a decision card in the thread; the `/admin/money` section's numbers match Stripe for the month; the balance holds the owed total. Then set `STARTUP_SPLIT_LIVE=1` in Vercel production and redeploy. The half-hourly reconcile-transfers cron does the rest.

**Off / kill switch:** blank `STARTUP_SPLIT_LIVE` and redeploy. Nothing already sent is touched; owed amounts keep showing.

**Watch:** `startup_split.transferred` / `startup_split.reversed` (info), `startup_split.move_failed`, `startup_split.read_failed` (error). The cron's JSON carries `startupSplit` (live, transfers, reversals, owedCents, failed). In Stripe, Connect, Transfers, search `metadata['startup_split']`.

The retired partner split (above) ignores any payment from Dec 14 2026 on, even one an old payment link still tags `partner_split=1`.

## Crew Space tools

`CREW_SPACE_TOOLS` (LIVE-2901, owner ruling 2026-12-02, `lib/pricing/billed-crew.ts`, `lib/pricing/crew-space-sync.ts`). Blank: nothing changes. On (`1` / `true` / `on`): every Space owned by a member who pays for Crew carries the management tools (the keys in `CREW_SPACE_ENTITLEMENT_KEYS`, `lib/pricing/plans.ts`) in its reserved `entitlements.crew` namespace, and `spaceEntitlements` unions them. The Space keeps `plan = 'free'`, so every meter stays at the free Space size and the payments gate keeps selling off. Sending identity and custom domain are never in the set.

"Pays for Crew" is `isBilledCrew`: `membership_tier = 'crew'` and either `membership_payment_status` is `active` or `past_due`, or the status is unwritten but a Stripe member event was applied (`last_stripe_event_at`), or the profile owns a live Household / Circle bundle. A comp written into the column (no status, no Stripe event), a bundle seat, the beta grant and a community-membership grant never count. The sync runs after the Stripe webhook's tier and bundle writes, the Crew checkout return page, the beta toggle, Space create, Space claim and an owner transfer. It is idempotent, compare-and-swap on each Space, and never throws; while the switch is off it reads and writes nothing.

**A new Space needs Crew after the beta** (LIVE-2902, R9, `newSpaceNeedsCrew` in `lib/pricing/space-limits.ts`). **Off since 2026-12-14** (owner ruling "Support only, Spaces stay free", LIVE-3812): the rule has its own switch, `NEW_SPACE_NEEDS_CREW` (`newSpaceCrewRuleOn`, `lib/pricing/billed-crew.ts`), blank by default, and no longer rides `CREW_SPACE_TOOLS`. Set it only if the owner reverses that ruling. With `NEW_SPACE_NEEDS_CREW` on and the beta's last instant passed (`BETA_CREW_PAYS_UNTIL`, `lib/pricing/paying-accounts.ts`, the one beta end), `createSpace` refuses a new self-serve Space unless the caller pays for Crew (`isBilledCrew`) or already owns a paid Space. The refusal names Crew and links /upgrade, in the create wizard and on the /launch Spotlight and Review steps alike (never a bare "try again"). A member who came from the Business or Collective card is told that plan is set up on a Space's billing page, so they join Crew first and move the new Space to that plan from there: a paid plan is bought per Space, so a Space has to exist first, and the card's plan hint only words the refusal, it never opens the gate. Whether a paid-plan start should skip Crew is the owner's call; until they say so, Crew comes first in every case. It does not wait on the `beta_grace` row. Claimed and seeded Spaces never pass through `createSpace`, and no Space that exists changes, so every Space open on that day stays free. With the switch off, creating a Space works as it does today.

**Gate before turning it on:**
1. The owner has said yes to Crew Space tools going live (the three-tier pricing change, R8).
2. The Crew copy on /pricing and /upgrade names these tools for Crew (the R10 copy row is done), so nobody is offered a tool the page still sells as Business.
3. On a preview deployment with the switch on, a test member with a billed Crew subscription (Stripe test key) owns a free Space whose CRM, Programs and Pages open, while its payments settings still say selling starts on Business. Cancel the test subscription: after the `customer.subscription.deleted` webhook the same Space reads locked again.
4. Before the beta's last day passes with the switch on, /upgrade sells Crew at checkout, so the new-Space refusal's link leads somewhere a member can pay.

**After turning it on:** a billed Crew owner's existing Spaces pick up the tools on their next billing event, Space create, claim or transfer. Members already on Crew before the switch need one pass before announcing it: run the backfill, [`scripts/maintenance/crew-space-backfill.mts`](../scripts/maintenance/crew-space-backfill.mts). It visits every `crew` profile and every owner of a Space that still holds `entitlements.crew`, and calls `syncCrewSpaceEntitlements` on each. Dry run by default (prints who would be granted or cleared); `--apply` writes and refuses unless the switch is on. Run it with the service-role env from the repo root: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-strip-types --import ./scripts/probe-ts.mjs scripts/maintenance/crew-space-backfill.mts`, read the dry run, then add `--apply`.

**Watch:** `[crew-space-sync]` errors in the function logs (a profile or Space read failed, a write failed, or an owner has more Spaces than one pass reaches).

**Off:** blank the variable and redeploy. The reader ignores `entitlements.crew` at once; the stored keys stay and do nothing while it is off. The sync writes nothing while off either, so an owner who stops paying in that time keeps stale keys: before turning it on again, run the same backfill (`--apply` once the switch is back on), which clears them.

## Card fee pass-through

`CARD_FEE_PASS_THROUGH_FROM` (LIVE-2420, owner ruling 2026-11-18, [ADR-1978](DECISIONS.md)). Every seller checkout is a Stripe destination charge, so Stripe takes its card fee from Frequency's balance, not the seller's. Blank: the application fee is Frequency's fee alone, as before, and Frequency pays the card fee on every sale. Set to a full ISO timestamp with a zone (`2027-02-01T08:00:00Z`): from that instant tickets, shop orders, memberships, donations and tips add the standard card rate (2.9% + 30c, `lib/billing/processing-fee.ts`) to the application fee, and the sale and tip emails state the card fee and what reaches the seller. `platform_fee_cents` stays Frequency's fee only. Anything that is not a full timestamp with a zone (`1`, `true`, a bare date) reads as off.

It is an effective date, not a switch, so a later reader can tell what a past sale carried from its amount and its time (`sellerFeesAt` in `lib/billing/card-fee.ts`) with no new column.

**Gate before setting it:**
1. The owner has named the date (2026-11-19: Feb 1, 2027, the day the beta ends, `2027-02-01T08:00:00Z`), and sellers were told ahead of it (the pricing and help copy already says card processing is the seller's).
2. LIVE-2421 is done AND its migration (`20270346170000_transfer_card_fee`, the `processing_fee_cents` column on `commerce_order_transfers`) is applied to production: a split order (a co-hosted ticket, a cart with more than one seller) carries each share's part of the card fee only once that column exists. Check with `select column_name from information_schema.columns where table_name = 'commerce_order_transfers' and column_name = 'processing_fee_cents'`.
3. LIVE-2422 is done: the earnings views subtract the card fee, so a seller's net on screen matches their payout.
4. With the date set on a preview deployment and a Stripe test key, a $25 ticket to a 0% Space shows an application fee of $1.03 on the payment in Stripe, and the sale email reads "The card fee was $1.03, so $23.97 goes to your payout account."

**Set it once.** Moving the date after a sale was made on the new terms makes that sale read as if it carried a different fee than Stripe collected. To stop the pass-through after it started, do not blank it: ask for a code change that adds an end date.

**Watch:** in Stripe, a payment's application fee is Frequency's fee plus the card fee. A refund returns the whole application fee, so Frequency still absorbs the card fee on a refunded sale. The standard rate is what is charged; an international card or a pay-later method costs Frequency more than it collects.

**Off (before any sale on the new terms):** blank the variable.


## Campaign broadcasts

`EMAIL_BROADCASTS_ENABLED` (EMAIL-076, owner ruling 2026-11-18). The Resend team is on Transactional Pro (50,000 a month, no daily cap) and, from 2027-01-12, Marketing Free (unlimited broadcasts, 1,000 contacts, 3 segments; owner 2026-12-24). Each broadcast deletes the finished `campaign:` segments first, so the 3-segment cap never refuses a send (EMAIL-130). Off: an Email Studio campaign queues one outbox email per person and spends the daily allowance (EMAIL-060 parks it at the limit). On: `sendCampaignNow` runs the same send gate, then `sendCampaignAsBroadcast` (`lib/email-studio/broadcast.ts`) makes a Resend segment named `campaign:<id>`, imports the allowed people into it (CSV upsert, `manage_url` contact property), waits for the import and sends one broadcast. Conversation-mode campaigns and the quiet-member trigger stay on the outbox. A broadcast named for the campaign already existing means a re-run sends nothing new.

The footer's Unsubscribe link is Resend's `{{{RESEND_UNSUBSCRIBE_URL}}}`; Resend also sets List-Unsubscribe. An opt-out there comes back as `contact.updated` and the webhook writes a root-Space `unsubscribe` suppression (never global, so sign-in links still go). Manage emails is our signed preference link.

**Gate before turning it on:**
1. `RESEND_API_KEY` in Vercel Production has Full access, not Sending access (segments, contacts and broadcasts need it).
2. The Resend webhook for `/api/webhooks/resend` also sends `contact.updated` (Resend, Webhooks, the endpoint, Events).
3. The broadcast From address's domain is verified in Resend (`EMAIL_BROADCAST_FROM`, else `EMAIL_FROM`).
4. A test campaign to a one-person direct audience (a staff address) arrives with a working Unsubscribe and Manage emails link, and pressing Unsubscribe adds a root-Space row: `select email, reason, space_id from email_suppressions where email = '<staff address>'`.

**Watch:** a failed broadcast marks the campaign `failed` with the provider message in `send_error`. Resend, Broadcasts shows each send and its numbers.

**Off:** blank the variable; the next campaign goes through the outbox.


## Practice support evidence

`PRACTICE_SUPPORT_EVIDENCE_ENABLED` is a server-only reader switch. Blank, unset, `0`, `false` and unrecognized values keep it off. Only `1`, `true` or `on` enable it through `envFlag`. Keep it off until the schema and acceptance below are verified. Implementation tracking belongs to LIVE-2294 in the merged backlog; this section is the activation procedure, not release status.

The off path selects only the pre-snapshot log columns. The on path adds `support_pillar_ids` and `support_evidence_version` to the same owner-authorized, date-bounded, paginated read. It does not write logs, change rewards, send messages, or expand profile visibility. It reads version-1 associations actually frozen by the database at log time; it never fills missing historical third/fourth supports from current practice categories.

Activation order:

1. Complete the reviewed LIVE-2291 migration readiness process. Daniel applies `20270346070000_quest_support_policy.sql` to **Frequency Community** only after its own exact-head checks are green, and records that exact version in the ledger. Do not apply SQL from this runbook or reapply an earlier migration. LIVE-2289 must already be on main before the LIVE-2294 application slice is published.
2. Verify the actual target schema exposes both snapshot columns and the reviewed version-1 insert trigger/immutability guards. In the disposable local Supabase instance, perform an authenticated practice log through the existing logging flow, then a local Auth/PostgREST owner-scoped read selecting `id,logged_for,support_pillar_ids,support_evidence_version`. Confirm a four-focus practice stores all four canonical support IDs with version 1, and editing/removing current practice categories does not rewrite that recorded array. A legacy log must retain its original evidence, not acquire invented supports. Attempt a user replacement and verify the persisted snapshot remains unchanged; totals and idempotent rewards must also remain unchanged. This local HTTP acceptance must run against the exact reviewed app/database heads, not only a mocked client or a pure parser test.
3. In an isolated preview backed by the verified schema, set the flag on and use an authorized owner session. Check that the graph displays the four recorded supports in the same dated practice-day window. A visitor, signed-out session or another member must not trigger the personal log read or see the graph. Confirm a read failure shows unavailable/partial evidence rather than inactivity. Do not enable the flag on a preview or production database lacking the two columns.
4. Confirm production migration/ledger parity and the serving application identity. Set the server flag only on that verified deployment, then perform the same owner and non-owner acceptance on the live host. Record release evidence without credentials, private reflections, raw member logs or support categories in advertising analytics.

Rollback: clear the flag to restore the old-column read and verify the serving instance observes it (redeploy/restart if the provider requires it). The additive snapshot columns and recorded evidence can remain. Never delete or rewrite evidence or earned recognition to roll back this reader. An on-path schema/query failure must stay visibly unavailable; do not silently retry the old-column reader and present it as complete four-support history.

## Reviewed production migration automation

`apply-migration` runs only from main and the protected `production-db` environment. Its existing independent head-commit approval or repository-admin dispatcher rule remains in force. It accepts only a ready same-repository PR based on current main, whose trusted readiness receipt, main registration, complete reviewed source and exact-head full replay/TAP/API/cleanup staging agree. Status belongs to HYG-225 in the merged backlog.

The workflow uses `SUPABASE_DB_URL` when configured, or the existing `SUPABASE_ACCESS_TOKEN` with repository variable `SUPABASE_PROJECT_REF`. Both routes require Frequency Community's canonical project binding. The Management API transport uses the official `read_only` option for ledger reads. Neither the token nor SQL/provider error bodies are printed. Candidate JavaScript is never installed or run with production credentials.

First dispatch from main with the PR number and `dry_run: true`. This checks current source, staging, project, ordering and ledger, then prints only the bound head/base, filenames and SHA-256 plan. It performs no SQL mutation. When that exact plan is authorized, dispatch with `dry_run: false`; the apply step independently recollects all facts and refuses changed head/main, proof, latest staging, expiry or ledger.

Each pending SQL file and its ledger insertion commit in one database transaction. The transaction takes an advisory lock and an exclusive migration-ledger table lock, verifies the entire expected ledger inside the lock, and uses bounded lock/statement timeouts. Only proven outer `BEGIN`/`COMMIT` wrappers are stripped; unsupported transaction/session controls or ambiguous SQL tokens refuse before application. Reviewed dollar-quoted function bodies remain data in the parser.

A write is never automatically retried. If its response is unavailable, the helper makes only a read-only ledger diagnostic and stops. Check the actual ledger and workflow receipt before another dispatch; do not blindly reapply or rename a version. An already recorded matching version is skipped when all trusted bindings still hold. Application switches remain governed by their own runbooks. This workflow does not turn features on or claim post-deployment acceptance.

### Sentry source maps (HYG-232)

`SENTRY_SOURCEMAPS` is off (blank). While it is off, no build generates or uploads source maps, so client stack traces in Sentry are minified. Reason: with maps on, the Sentry plugin makes Turbopack build browser source maps inside the compile, and the `next-build` process reached 7.06 GB (container 8.05 GB of 8 GB) and was OOM-killed on production; without them it peaks near 6.8 GB.

**Activation gate.** Set it to `1` on Vercel production only after the `check-build-memory` container line of a production build shows the compile peak at least 1.5 GB under the machine (container peak below about 6.5 GB), or after the maps are produced outside the compile. Turn it back off if a production build is OOM-killed.


## Requested resource email rollout

`LEAD_MAGNET_RESOURCE_EMAIL_ENABLED` is off by default (blank/unset, `0`, `false` and unrecognized values). Only `1`, `true` or `on` enable it through `envFlag`. While off, signed resource forms still capture valid submissions and reveal the existing resource inline, but the requested-copy sender performs no delivery IO. This control does not enable nurture, campaigns or any other sender.

The drain also recognizes already queued EMAIL-049 resource copies by their canonical database dedupe key (`lead_magnet_resource:<64 lowercase hex>:<hour>`). While off it releases those claimed rows back to `pending`, schedules them one hour later and preserves attempts. It does not invoke the handler, mark delivery, delete or cancel the job. Other emails and job kinds retain their existing behavior. A failed parking write surfaces as a storage error; existing stale-claim recovery applies.

**Activation gate:** keep the variable blank until the owner approves requested-resource sending and exact-head checks/real preview verify default-off inline access, opted-in transactional enqueue, suppression/dedupe and off-to-enabled drain replay. Review the existing held resource backlog and link freshness before enabling; enabling allows due held copies to resume. Confirm deployed identity and configuration in both the public form runtime and queue worker before acceptance. Tests and fixture renders are not production sending approval.

**Rollback:** blank the flag in both runtimes and redeploy/restart if required. New resource copies stop being queued; queued canonical resource copies defer without spending attempts. Keep the resource available inline. Do not cancel jobs or change unrelated email controls to perform this rollback. This cannot recall mail already accepted by the provider or stop an old worker before the new deployment takes over.

## Nonce-based script policy

`CSP_NONCE_REPORT_ONLY` then `CSP_NONCE_ENFORCE` (SCAN-1243, ADR-1954, design in `docs/security/csp-nonce.md`). Both blank by default: the site sends exactly today's policy. Only member-app pages (rendered under `app/(main)`) are affected; static and ISR pages keep `'unsafe-inline'`.

**Step 1, the test run:** set `CSP_NONCE_REPORT_ONLY=1` on Production and let the next deploy pick it up. Member pages then also send `Content-Security-Policy-Report-Only` with the strict policy (nonce, `'strict-dynamic'`, the root scripts' hashes). Nothing is blocked. During the run the enforced header on those pages is `buildCompatPolicy` (`lib/security/csp-nonce.ts`): today's rules for every script, plus the nonce in the place Next reads it. Without that Next stamps no nonce and the run measures nothing. The owner's 2026-11-16 answer on SCAN-1243 approved this step.

**Watch:** runtime logs for `csp.violation` with `policy: nonce`. Expected noise: `vercel.live` on previews only. A report naming an inline script on a member page (the analytics head hash, a not-found page under a member path) is a fix before step 2.

**Measured 2026-11-23, read before trusting the reports:** the test run as built cannot see the nonce. Next looks for it in `Content-Security-Policy` first, and on Vercel the render is handed the response's value under that name, which in the test run is the static policy with no nonce. Next then stamps none of its scripts and every one is reported (1,122 reports in 23 hours, none about a real gap). Reports from 2026-11-18 until the fix deployed say nothing about readiness. The fix (the enforced header names the nonce during the run, owner's answer 2026-11-23) restarts the count: the seven days run from the first production reading of `bare=0` after that deploy, recorded on the SCAN-1243 row. With the policy enforced on a preview, Next does stamp its scripts. The reading comes from `test/e2e/csp-nonce.spec.ts`: run `e2e (manual)` with `capture_shell` on and read the `[csp-nonce]` lines (`nonced`, `hashed`, `bare`). `bare` is the number of scripts the strict policy would block, and it must be 0.

**Gate before step 2:** `test/e2e/csp-nonce.spec.ts` reads `bare=0` on `/feed`, `/lead` and a Space page; seven days of production with no unexplained `policy: nonce` report, counted from a test run that can see the nonce; one preview with `CSP_NONCE_ENFORCE=1` where sign-in, the feed, a Space page, Stripe checkout, a map and GA all load in a real browser; and the owner's go.

**Step 2:** set `CSP_NONCE_ENFORCE=1` on Production and redeploy. It wins over step 1.

**Off:** blank the switch and redeploy.

## Password sign-in

Password sign-in sits beside the magic link and Google (SEC-045, [ADR-1979](DECISIONS.md)). The code enforces its own rule
(`lib/auth/password-policy.ts`), but a script calling the Supabase auth API directly only meets the
project's own settings. Keep these set in the Supabase dashboard (Frequency Community, Authentication):

- **Sign In / Providers, Email:** "Confirm email" ON. Without it a password sign-up gets a session for an
  address it never proved, and that account can later be joined to the real owner's Google sign-in.
  Checked live 2026-11-25 (`mailer_autoconfirm: false` on `/auth/v1/settings`).
- **Minimum password length:** the value of `PASSWORD_MIN_LENGTH`. No character-type requirements.
- **Prevent use of leaked passwords:** ON (OWN-007). Its refusal reaches the form as the `weak` line.
- **Secure password change:** ON, and the **password changed** security notification email ON.

Symptom: a member says the reset link "did not work". The link is PKCE, so it must be opened in the
browser that asked for it, inside an hour. Send them to `/sign-in?step=forgot` for a fresh one.

## Invisible bot check

Sign-in, sign-up and password reset carry a Cloudflare Turnstile token (SEC-047, [ADR-1981](DECISIONS.md), owner
ruling 2026-11-26 "Yes, invisible check"). Supabase checks it, so a script calling the auth API directly with the
public key is refused. Google sign-in needs none (Google is the check). The widget is
`components/frequency/auth/bot-check.tsx`, and `app/sign-in/actions.ts` passes the token as `captchaToken`.

**Switch-on order. Never reverse steps 2 and 3:** Supabase's toggle alone refuses every email sign-in that
carries no token.

1. Cloudflare dashboard, Turnstile, Add widget: name Frequency, hostnames `frequencylocal.com` (add
   `localhost` for local testing), Widget Mode **Invisible**. Keep both keys.
2. Vercel (Production and Preview): set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` to the **site key** and redeploy.
   Check that `/sign-in` still sends a magic link. Supabase ignores the token while its captcha is off.
3. Supabase (Frequency Community), Authentication, Attack Protection: Enable Captcha protection, provider
   **Turnstile**, paste the **secret key**, save. Send a magic link and a password sign-in again.

**Roll back:** turn the Supabase toggle off first, then blank the variable.

**Before step 3:** the native app (`mobile/`) signs in by calling Supabase directly with no token, so step 3
stops native sign-in until the app sends one. The iOS build is parked, so nothing ships that way today.
Re-check before the app ships.

Symptom: a member sees "We could not finish a quick security check". The widget had not finished, or a
blocker stopped `challenges.cloudflare.com`. A retry is usually enough. If it happens for everyone, the site
key and the secret key are from different widgets, or the hostname is missing from the widget: do the roll back.

## Two-step codes for staff

Every staff account (web_role admin or janitor, or any `team_members` row) must prove a code from an
authenticator app before it can open `/admin` or pass a staff gate (SEC-046, [ADR-1980](DECISIONS.md), owner ruling
2026-11-26). Members are never asked. The first visit to `/admin` after signing in opens
`/sign-in?step=mfa` (or `step=mfa-setup` the first time, with a QR code). The rule lives in
`lib/auth/mfa.ts` (the staff guards) and `proxy.ts` (admin server actions, and since SEC-077 any server action
from a staff account on any page: a staff member on a one-factor session gets the 403 below on a Like or a
post too, and reloading `/admin` fixes it).

**One staff member lost their phone.** Another janitor removes the factor in the Supabase dashboard
(Frequency Community, Authentication, Users, open the user, MFA factors, delete), or with SQL in the SQL editor:
`delete from auth.mfa_factors where user_id = '<auth user id>';`. Their next `/admin` visit asks them to set up again.
A staff member who still has their phone can move to a new one from Settings > Account, "Reset two-step code".

**Every admin lost their phone (break glass).** Set `ADMIN_MFA_BYPASS=1` in Vercel (Production) and redeploy.
The requirement is off for every staff account while it is set. Remove the factors as above, blank the
variable, redeploy, and set codes up again. Never leave it on.

Symptom: a staff member sees "Two-step code required" (403) on an admin button. Their session did not pass a
code (for example the tab was open before this shipped). Reload `/admin`; it sends them to the code step.

## Own This Theme! switch (LIVE-4202)

`THEME_EXCLUSIVES_ENABLED` defaults off. Same `envFlag` contract. While it is off the "Own This Theme!" button renders nothing and `startOwnThisTheme` refuses. It also needs billing live (`billingLive()`). Design: `docs/THEME-EXCLUSIVES.md`.

**What it sells.** Cyber Witch, Honey, Temple kit and Travel, $997 one time, on Frequency's own Stripe account, only while no other Space wears the theme (house wearers excepted: Travel's demo `longtabletrips`, which moves to New World on a Travel sale, Royal Temple on the Temple kit, and Free Human Movement on Honey, which keeps it). Program and house looks are never sold. Starting checkout writes a `held` row in `theme_exclusives` for about 30 minutes; the webhook (`checkout.session.completed`) or the on-page settle turns it `sold`, and the theme leaves `/themes`, its page, the sitemap and every picker. An expired checkout sets the hold `expired`.

**Gate before turning it on.** Migration `20270350100000_theme_exclusives` applied (done 2026-12-16), LIVE-4201 and LIVE-4202 on main, and one live test purchase and refund done with the owner (LIVE-4204). Then set `THEME_EXCLUSIVES_ENABLED` to `1` in Vercel (Production) and redeploy.

**Reading it.** `select theme_id, space_id, status, held_until, sold_at, refunded_at from theme_exclusives order by created_at desc;` Logs carry `[theme-exclusive]`. A payment that lands after another buyer took the theme is refunded in full automatically (`refund_note` says so); a failed refund logs "refund by hand".

**Refund (14 days, no site published with it).** /admin/money, section "Own This Theme! sales" (LIVE-4231): each sale shows a Refund button while it is refundable, or the reason it is not (past 14 days, their published site wears it, no Stripe payment on record). Tick "Yes, refund $997" and press Refund: Stripe refunds in full first, then the row becomes `refunded` and the theme is back in the library within the hour. Site Admin and up only; each refund is in the admin audit log (`theme_exclusive.refund`). By hand, if the page cannot: refund the payment in Stripe, then `update theme_exclusives set status = 'refunded', refunded_at = now(), refund_note = '<why>' where id = '<row id>';`

**Turn it off.** Unset the flag. Sold themes stay sold; nothing new sells.

## Birth Chart Resonance for members (LIVE-4403)

`CHART_RESONANCE_MEMBERS_ENABLED` defaults off. Same `envFlag` contract. The owner ruled on 2026-12-17: chart features on for the Team, off for members for now. While it is off, `/profile/chart` is a 404, no profile shows a chart chip, the settings link to Your chart is hidden, Resonance matching ignores charts, and `saveMyChartAction` / `removeMyBirthDetailsAction` refuse. The Team's chart features (`/team`, `/admin/team`, project Team chemistry) never read it.

**What it turns on.** `/profile/chart` (the member's reading, wheel, bodygraph, birth details with time confidence, and three switches: Use my chart = `astrology_opt_in`, Birth Chart Resonance = `chart_resonance_opt_in`, profile chip = `chart_public`), the chip on `/people/<handle>` (Sun, Moon, Rising, Human Design type only, never the Chinese animal or a slow planet), and the chart term in Resonance matching (up to 30 percent of affinity, both people opted in, sharing a Space, Circle or metro).

It also turns on the Chemistry panel for Space admins on their own projects (`lib/team/space-chemistry.ts`, LIVE-4406), over people who turned on all three switches.

**Gate before turning it on.** Migration `20270350200000_birth_chart_resonance` applied (the two switch columns), the owner's go, a pool worth matching (about 30 opted-in charts in one area), and, because Space admins see Human Design wording, a check of the Human Design trademark terms (Jovian Archive) for that wording. Then set `CHART_RESONANCE_MEMBERS_ENABLED` to `1` in Vercel (Production) and redeploy.

**Human Design trademark check (done 2026-12-17).** USPTO records: no live mark on "Human Design" alone, "BodyGraph" alone, "Rave" or the type names (Generator, Projector and so on). Live marks held by Jovian Archive: the Rave Mandala design mark (Reg. 5797541), "MyBodyGraph Human Design" (Reg. 7724676) and "Jovian Archive Human Design" (Reg. 7892431). "The Human Design System" word marks are dead. BG5 is live (Inner Human Design Inc). Our member and Space wording uses "Human Design", "bodygraph", types and centers only, our own drawing (lib/team/chart-art.ts), no mandala image and no Jovian text: clear. Keep it that way: never write "The Human Design System", "MyBodyGraph", "BG5" or "Jovian Archive" in product copy, never draw the Rave Mandala, and keep the non-affiliation line in content/help/connecting/matching-and-romance.md. Re-check before an EU launch (not searched).

**Reading it.** `select count(*) filter (where astrology_opt_in) as charts, count(*) filter (where chart_resonance_opt_in) as resonance, count(*) filter (where chart_public) as chips from member_match_prefs;`

## Fifth Seat reservations (LIVE-4604)

`FIFTH_SEAT_RESERVE_OPEN` defaults off. Same `envFlag` contract. It opens the reservation page at `/fifth-seat` and nothing else: a reservation holds a place in line and takes no money, and no payment code reads this switch.

**While it is off.** The page answers to staff, to anyone who arrives on a staff member's personal link, and to a person who has a seat on record, held or let go (so someone who lets their seat go can come back and take it again). Everyone else gets the same 404 a missing page gives. That is how the first ten people reserve before the page is public. A personal link from anyone who is not staff starts to work the day the switch goes on. On or off, the page is never in a menu, the sitemap or `llms.txt`, and it is `noindex`.

**Gate before turning it on.** All four must be true. **owner** has approved the words on the page and in the confirmation email. Ten people have reserved through the closed page, each on a staff member's link. The count on the Console page (`/admin/fifth-seat`) matches the table (the query below). Migration `20270350800000_fifth_seats` is applied. **agent** also confirms three things on the production deployment first. A signed-out request to `/fifth-seat` with no link answers HTTP status 404, not a 200 page that says not found (`curl -s -o /dev/null -w '%{http_code}' <site>/fifth-seat` prints `404`): the page lives outside the `(marketing)` route group for exactly this, and the status has been read from the framework's source, never measured. The rate limiter is wired (`/api/status`): unconfigured, it refuses in production and both buttons answer the "a lot of taps" line. The outbox dedupe index is in place (`select 1 from pg_indexes where indexname = 'notification_queue_dedupe_key_uidx';`, migration `20270345000700`): it is what keeps the confirmation email to one per person. Then **owner** sets `FIFTH_SEAT_RESERVE_OPEN` to `1` in Vercel (Production) and redeploys, and **agent** confirms a signed-out visit to `/fifth-seat` now loads.

**The walk, with the switch off, after every deploy that touches this path.** Reserve as staff. Copy the personal link and open it in a second browser signed out: the page loads and names who invited you. Join through it and reserve: the confirmation email arrives once, and reserving again sends nothing. The Console count moves by one real person (a staff or test account moves its own column, never the count). Open `/fifth-seat` signed out with no link: it is a 404, in the status code as well as on the page.

**Reading it.** `select status, count(*) from fifth_seats group by status;` and `select kind, count(*) from fifth_seat_events group by kind;`. The Console count includes only confirmed, real people (`lib/metrics/core.ts` `classifyPerson`), so it is at most the `reserved` row of the first query. Events are `fifthseat.viewed`, `fifthseat.reserve_started`, `fifthseat.reserved`, `fifthseat.invite_opened` and `fifthseat.released`; all but the page view stay first-party and never reach an ad pixel.

**Turn it off.** Blank the variable and redeploy. Every reservation stays exactly as it is, anyone with a seat on record can still open the page, and new visitors get the 404 again.

## Aikido security alerts

**What it is (SEC-063).** Aikido scans every repo daily and posts a webhook to `https://frequencylocal.com/api/webhooks/aikido`. The route (`lib/security/aikido-alert.ts`) checks the `X-Aikido-Webhook-Signature` HMAC against `AIKIDO_WEBHOOK_SECRET` and refuses a delivery older than five minutes. A new or overdue critical or high finding, a failed Aikido CI gate or a Zen attack emails the active janitors and admins (at most five), once per finding. Medium and low findings stay in the Aikido feed. Webhooks work on Aikido's free plan; its own email and Slack alerts do not.

**Turn it on.** Gate, in order, all **owner** unless tagged:

1. In Aikido, Settings > Integrations > Webhooks: Add secret, copy it once, and save it in Vercel Production as `AIKIDO_WEBHOOK_SECRET`.
2. **agent** adds the webhooks (`issue.open.created`, `issue.sla.breached`, `ci.gate.failed`) pointing at the route, and confirms an unsigned POST answers 401.
3. Set `AIKIDO_ALERTS_ENABLED=1` in Vercel Production. Until then a signed event answers `{"alerted":false,"reason":"alerts off"}` and nobody is emailed.

**Turn it off.** Unset `AIKIDO_ALERTS_ENABLED`. To stop deliveries too, delete the webhooks in Aikido.

**Reading findings from a cloud session.** `AIKIDO_CLIENT_ID` and `AIKIDO_CLIENT_SECRET` (a read-only API client: issues, repositories, pentests) live in the Claude Code cloud environment, with `app.aikido.dev` allowed. Token: `POST https://app.aikido.dev/api/oauth/token` with basic auth and `{"grant_type":"client_credentials"}`; then `GET /api/public/v1/open-issue-groups?page=N`.

## InstantCard ordering (LIVE-4886)

`INSTANTCARD_ORDERING` defaults off. Same `envFlag` contract. While it is off, the printed card queue on `/admin/cyberunicorn` can add a member's card and prepare it (InstantCard card + print job + InstantCard's own preview, which costs nothing), but **Send to print** is disabled and `submitPrintJob` refuses. Nothing else reads it: no cron, no member action, no schedule ever submits a print job.

**What it spends.** Send to print submits one InstantCard print job, about $16.25 a card mailed ($12 card, $2.50 NTAG 216 chip, $1.75 USPS). Before sending it reads the job back (a job past Created is never sent twice) and asks InstantCard's `check_balance`; the submit refuses unless the reply says, in a field the code knows (`sufficient`, `sufficient_balance`, `enough`, `has_balance`, `can_print`), that the balance covers it. If the first real reply uses another field name, the button keeps refusing: read the reply and add the name in `lib/cards/instantcard-order.ts` `balanceCovers`.

**Gate before turning it on.** (1) Migration `20270405140000_member_card_prints` applied. (2) The InstantCard API signs in: the "Printed cards (InstantCard)" panel on the same page shows the account, not "sign-in was refused (HTTP 401)". InstantCard's API needs a prepaid account and a login with exactly one role (owner or admin). (3) InstantCard support confirmed the chip can carry each card's own `/c/<token>` link (the QR does today). (4) The owner's go, because this spends money. Then set `INSTANTCARD_ORDERING` to `1` in Vercel (Production) and redeploy, prepare one card for a staff member, check the preview, and send it.

**Reading it.** `select status, design, reason, count(*) from member_card_prints group by 1, 2, 3;` A sent card has `vendor_print_job_id` and `meta.vendor_status`.

**Cancel.** Before sending: the queue's Cancel button (the minted card link is switched off). After sending: call InstantCard, 888-980-6179, then `update member_card_prints set status = 'cancelled', updated_at = now() where id = '<row id>';`.

**Turn it off.** Blank the variable and redeploy. Queued and prepared cards stay where they are.


## PayPal and Venmo

**Connect (LIVE-4991).** Each Space links its own PayPal business account through PayPal's multiparty seller onboarding: Get paid, **Connect PayPal** (`lib/commerce/providers/paypal-connect-actions.ts`) asks the Partner Referrals API for a single-use link tracked by the Space id; PayPal returns the owner to `/spaces/<slug>/settings/payments/paypal?merchantIdInPayPal=...`, which re-checks the caller (owner or active admin) and reads PayPal's merchant-integrations record: it must carry this Space's id as `tracking_id`, `payments_receivable` and `primary_email_confirmed`. Only then does a `commerce_payment_accounts` row (provider `paypal`, sealed merchant id) go live. No platform fee (revenue split hold).

**One-time return (LIVE-4992).** Connect PayPal also sets an httpOnly, signed `fq_paypal_connect` cookie (Space, person, nonce, one hour; `lib/commerce/providers/paypal-connect-state.ts`) and puts only the nonce on the return URL. The return page changes nothing on load: the owner presses **Finish** (a POST), which consumes the cookie, needs the same Space, person and nonce, re-checks authority after PayPal answers, then saves. A stale or forwarded return link connects nothing; the owner starts again from Get paid.

**Checkout (LIVE-4992).** On `/market/<id>`, a physical or digital product whose Space has a live PayPal account shows **PayPal or Venmo** beside Buy. It writes the order with `payment_provider = 'paypal'` and `platform_fee_cents = 0` (`createCommerceCheckout` with `paymentProvider: 'paypal'`: signed-in buyer, one Space, no gift card, never a health-line item) and opens `/orders/pay/<id>`, which draws PayPal's JS SDK buttons (`merchant-id` = the Space, `enable-funding=venmo`; CSP allows `*.paypal.com`, `*.paypalobjects.com`, `*.venmo.com` per PayPal's published list). `createOrder` runs Orders v2 on the seller with `PayPal-Auth-Assertion`, `PayPal-Request-Id = create-<order id>` and writes the PayPal order id to `provider_txn_id`; `onApprove` captures (`capture-<PayPal id>`), checks order id, amount and currency, and settles through `lib/commerce/health-settle.ts`. A 4xx capture is "not charged"; no answer is "do not pay again yet". `POST /api/webhooks/paypal` is the backstop for PAYMENT.CAPTURE.COMPLETED (lost answers, PENDING captures): PayPal verifies the signature (`/v1/notifications/verify-webhook-signature` with `PAYPAL_WEBHOOK_ID`), the order must name that PayPal order at that amount, and the settle is idempotent. A capture on a PayPal order the row no longer names is logged for the nightly match (LIVE-4986) to refund. Refunds of PayPal orders also come with LIVE-4986. A Space whose PayPal consent is revoked stops being offered at the next PayPal call, which fails; Disconnect clears the row.

**Gate.** `PAYPAL_PAYMENTS_ENABLED` stays off until: (1) Frequency is an approved PayPal partner and `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_PARTNER_MERCHANT_ID` and `PAYPAL_BN_CODE` are set (sandbox first, `PAYPAL_LIVE` off); (2) `COMMERCE_KEYS_ENCRYPTION_KEY` is set (the merchant id is sealed like the other gateways); (3) a webhook for `PAYMENT.CAPTURE.COMPLETED` pointing at `https://<app>/api/webhooks/paypal` exists on the partner app and its id is `PAYPAL_WEBHOOK_ID`; (4) one staff Space connects a sandbox seller and completes a sandbox PayPal and Venmo purchase end to end. Then live credentials and `PAYPAL_LIVE` on.

## Health-line payments

`HEALTH_LINE_PAYMENTS_ENABLED` defaults off. Same `envFlag` contract. It is the second checkout for health, holistic and nutraceutical products (owner 2026-12-29; plan https://claude.ai/artifact/4Zf6QAXbML9TQGG4ooLAKq). The seam is `lib/commerce/providers/index.ts` `routeCart`: a cart with no `commerce_products.health_line` item goes to Stripe as always; a health-line item never does. While the switch is off, or the Space has no live gateway in `commerce_payment_accounts`, a health-line cart refuses with a plain message. Each Space connects its OWN NMI and OpenNode accounts: never route one seller's sale through another's merchant account (factoring, MATCH list).

**Connect (LIVE-4983).** With the switch on, the Get paid page's "Ways people can pay you" band shows a paste-in form per gateway (`components/commerce/health-line-connect.tsx`, actions in `lib/commerce/providers/connect-actions.ts`, owner or admin only). Each key is proved at $0 first (NMI Query API `test_mode_status`; OpenNode `GET /v1/charges`), then sealed with `COMMERCE_KEYS_ENCRYPTION_KEY` (`lib/commerce/providers/seal.ts`, AES-256-GCM bound to the Space and gateway) and written to `commerce_payment_accounts` by the service role (`accounts.ts`). Disconnect deletes the row. Losing or rotating `COMMERCE_KEYS_ENCRYPTION_KEY` means every Space reconnects.

**Bitcoin checkout (LIVE-4985).** A health-line cart writes a pending order with `payment_provider` set and goes to `/orders/pay/<id>` (signed-in buyer only; one Space's physical or digital goods; no gift card). The pay page takes the shipping address and creates an OpenNode charge on the Space's own key (`lib/commerce/health-pay.ts`, `lib/commerce/providers/opennode.ts`), storing the charge id in `provider_txn_id`. A second click resumes the same invoice and never replaces a payable one. `POST /api/webhooks/opennode` trusts a body only when the order names that charge, `hashed_order` is HMAC-SHA256(the Space's key, charge id), and OpenNode's own re-read says `paid` at the order's dollar amount. Then `lib/commerce/health-settle.ts` flips the order to paid and runs finance, stock and receipts, each idempotent. `expired` or `failed` cancels the pending order. An oversold paid order is flagged `metadata.oversold` for the Space to refund. Nothing needs configuring in OpenNode: each charge carries its own callback URL.

**Card checkout (LIVE-4984).** The same pay page offers card when the Space's NMI account is live: NMI Collect.js (`https://secure.nmi.com`, allowed in `script-src`, `frame-src` and `connect-src`) draws the card fields and returns a one-time token. `payByCard` in `lib/commerce/health-pay.ts` first claims the order (`provider_txn_id = claim:<ms>:<id>`, guarded, so two clicks cannot both charge), runs a `sale` on the Space's own security key with `orderid` = the order id, binds the transaction id and settles at once. A decline releases the claim. An unreadable answer keeps it, so the card is never charged twice; the claim lapses after 5 minutes. `POST /api/webhooks/nmi` is the backstop: Webhook-Signature must be HMAC-SHA256(the Space's webhook signing key, `<nonce>.<raw body>`), the order must be a health-line NMI order at that amount, and a claimed order is bound to the sale before settling. Each Space adds that webhook in NMI (Settings, Webhooks, Sale Success) and pastes its signing key on Get paid, which now asks for three NMI keys.

**Turning the health line off (LIVE-4989).** `HEALTH_LINE_PAYMENTS_ENABLED` off stops every new health-line charge, including on orders written while it was on: the pay page offers no gateway and the pay action refuses. The NMI and OpenNode webhooks still settle money that already moved. A card sale NMI did not confirm (no answer, or response 3) keeps its `claim:` on the order, never lapses on a timer and blocks both card and Bitcoin on that order until the webhook binds it or the nightly match (LIVE-4986) asks NMI. Card is offered only when the Space's NMI account holds all three keys, signing key included.

**Refunds (LIVE-4993).** The Space's Orders tab Refund button sends a FULL refund from the Space's own account: NMI `refund` (or `void` when NMI says the sale has not settled yet) or a PayPal capture refund (`lib/commerce/providers/off-stripe-refund.ts`). Before any money moves the order gets `metadata.gateway_refund = sending` by compare-and-set, so two presses cannot send two refunds. A decline clears it. An unreadable answer keeps it and the button then refuses with "check your account there first"; to clear it after checking the gateway, staff set the marker to `sent` (refund went through, press Refund again to finish the unwind) or remove it (nothing was refunded). Once sent, `recordOffStripeRefund` in `lib/commerce/checkout.ts` flips the order by id and runs the same unwind a Stripe refund runs. Bitcoin is refused: OpenNode needs the buyer's own address, so the Space refunds it in OpenNode. Partial refunds of these orders are refused. The button also waits for `metadata.health_settled` (settlement's finance, stock and delivery done) or `metadata.oversold` (stock never taken, refund it), so a refund never unwinds a sale that has not finished landing. Marker writes merge onto the row as it is now and are checked; if a sent refund's unwind is cut short, the match below replays `recordOffStripeRefund`.

**The own-gateway match (LIVE-4994).** A pass on the half-hourly `reconcile-transfers` cron (`lib/commerce/providers/nightly-match.ts` `reconcileOffStripeOrders`, logged as `ownGateway` on `cron.reconcile_transfers`). Five steps, each a compare-and-set or an idempotent replay: (1) a paid NMI, Bitcoin or PayPal order with no `health_settled` after 16 minutes is settled again; (2) a pending card order still holding `claim:<ms>:<id>` after 15 minutes is looked up in NMI's Query API by order id: an approved sale for the exact amount is bound and settled, no approved sale releases the claim (the buyer may pay again), a sale for another amount is left and logged at error for a person; (3) a refund whose `gateway_refund` has said `sending` for over an hour is checked at the gateway (NMI by transaction id, PayPal by its order): refunded moves to `sent` and is recorded, not refunded clears the marker, no answer waits; (4) an order with `gateway_refund = sent` and no `refund_unwound` gets `recordOffStripeRefund` again; (5) a paid card or PayPal order marked `oversold` is refunded in full (a Bitcoin one stays for the Space to refund in OpenNode). Every failure logs `[off-stripe-match] <step> failed` with the order id.

**Health-line finder's fee invoice (LIVE-4986).** Card (NMI) and Bitcoin (OpenNode) sales pay the Space directly, so the finder's fee on each (`commerce_orders.platform_fee_cents`, set at checkout) is billed afterwards: `lib/commerce/providers/finder-invoice.ts` `invoiceHealthLineFees`, a pass on the half-hourly `reconcile-transfers` cron logged as `healthFees`. Every paid order from before the current month with no `metadata.fee_invoiced` is summed per Space and currency onto ONE Stripe invoice to `spaces.stripe_customer_id` (send_invoice, due in 14 days, `metadata.health_line_fees = <space>:<YYYY-MM>:<currency>`), finalized so Stripe emails it, and each order is marked with the invoice id. A rerun in the same month finds that invoice and only marks orders, so nothing is billed twice. A Space with no Stripe customer is skipped with a warning and its fees wait. PayPal carries no fee. A refund after billing keeps the fee, as on Stripe. `healthLineFeesOverdue` pauses that Space's health-line checkout while a fee invoice is open past its due date; it fails open if Stripe cannot be read. Gate for `HEALTH_LINE_FEE_INVOICES_ENABLED`: `HEALTH_LINE_PAYMENTS_ENABLED` is on, a Space has made a health-line sale, and the owner has confirmed the fee approach (plan: finder's fee; the alternative is a flat add-on).

**Gate before turning it on.** `COMMERCE_KEYS_ENCRYPTION_KEY` set in Vercel (Production). Migration `20270406100000_health_line_payments` applied, LIVE-4983 (connect screen), LIVE-4984 (NMI checkout) and LIVE-4985 (OpenNode checkout) on main, one live test sale and refund on the owner's own Space. Then set `HEALTH_LINE_PAYMENTS_ENABLED` to `1` in Vercel (Production) and redeploy.
