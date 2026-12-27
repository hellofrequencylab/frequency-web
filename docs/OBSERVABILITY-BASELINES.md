# Observability Baselines & SLOs

> **Status lives in [`docs/BUILD-BACKLOG.json`](BUILD-BACKLOG.json)** — run `pnpm backlog`.
> This document is the spec and the rationale. It does **not** record what is done, because prose
> cannot be verified and this repo has lost that bet five times ([ADR-1043](DECISIONS.md)).

> **Status: scaffold live (2026-06-29).** This is the home for H0-6 (performance
> baseline), H0-7 (cost baseline), and H0-8 (SLOs) from
> [`FOUNDATION-HARDENING-PLAN.md`](FOUNDATION-HARDENING-PLAN.md). It defines the
> methodology, the tables that capture the numbers, and the target SLOs every later
> phase is judged against. The "before" numbers here are the bar H3 (performance &
> scale) must beat at 10x load.
>
> **Authority order (unchanged):** running code + `supabase/migrations/` > this doc >
> Notion. Sentry (H0-4) and cron heartbeats (H0-5) are already merged and feed the
> live signals this doc holds targets for.
>
> **The recorder is a checkable fact (LIVE-053).** Sentry's wiring is a DSN-gated safe
> no-op, so production must run with `NEXT_PUBLIC_SENTRY_DSN` set **and** a Sentry
> new-issue alert enabled — without them, nothing records a new error group (that is how
> `/feed` threw for six weeks unseen). The gate that notices the fail-safe is off:
> `curl /api/status | jq .monitoring` — `{"sentry": false}` on production means the
> recorder is disarmed. The field is frozen at build, so setting the DSN shows only
> after the next deploy.
>
> **Companion:** [`ANALYTICS.md`](ANALYTICS.md) (product metrics, WAM),
> [`AI-CONTROLS.md`](AI-CONTROLS.md) (Anthropic spend caps). This doc owns the
> infrastructure-side baselines: latency, cost, and the SLO contract.

---

## 1. Why this exists

You cannot harden what you cannot see, and you cannot prove a performance fix worked
without a "before." This doc gives three things every later phase needs:

1. **A performance baseline** (H0-6): p50/p95 latency plus a captured query plan for
   each hot read path, so H3 has a measured starting point and a target to beat.
2. **A cost baseline** (H0-7): current spend by vendor and a per-1k-members unit cost,
   so scale decisions in H3 are made with the money in view, not guessed.
3. **SLO targets** (H0-8): written, with rationale, so "good enough" stops being a
   feeling and becomes a number a deploy can be checked against.

The principle from the plan holds: measure before you change. Nothing in H3 ships
without a baseline row here that proves it was needed and proves it worked.

---

## 2. The hot read paths (H0-6 scope)

These five paths carry the bulk of member traffic and are the ones H3 optimizes. Each
gets a p50/p95 latency capture and a query plan. The "entry point" column names the
code that owns the query so the plan is reproducible.

| Path | What the member does | Entry point | Underlying query |
|---|---|---|---|
| **Feed** | Loads their home feed | `lib/feed/blend-rank.ts`, `lib/feed/feed-people.ts` | `feed_for_viewer` / `scoped_feed_for_viewer` RPC |
| **Circle detail** | Opens a Circle page | `lib/circles/*` | circle row + members + scoped posts |
| **People directory** | Browses people / suggestions at `/network` | `app/(main)/network/page.tsx` (the member-card listing read), `lib/people-suggestions.ts` | service-role `profiles` listing (one `.range()` page of 48 since LIVE-661) + `members_near` banding + suggestion joins |
| **Practice log write** | Logs a practice (North-Star write) | `lib/practices/*` | practice insert + ledger award (idempotent) |
| **Events catalog** | Browses the events list | `lib/events/store.ts` | events list + scope + occurrence join |

**Sample `/network`, not `/people`.** ADR-172 moved the directory into the Network hub, and
`/people` is now a bare `redirect()` there. The harness used to time `/people`, so its People
directory reading measured a 307 and never reached the directory query (HYG-141, ADR-1660).
`scripts/perf-baseline.test.ts` fails if any concrete route the harness samples is a
redirect-only page. All three directory reads run through the admin client, so their plans are
the `service_role` shape; `--plans` prints the listing SQL.

**Note on the one write path.** Practice-log write is included deliberately: it is the
`practice.verified` North-Star emitter and the one hot path that mutates the ledger, so
its tail latency (and the idempotency guard's cost) matters as much as the reads.

### 2a. Methodology

The baseline is captured **against production** (or a production-shaped snapshot) at a
known date, then re-captured after any H3 change that touches the path.

**Latency (p50/p95):** two independent sources, recorded together so they cross-check.

1. **Server timing (authoritative for the query).** Wrap the path's data call and
   record wall-clock ms. The `scripts/perf-baseline.mjs` harness documents the exact
   call per path and, when pointed at a configured endpoint, collects N samples and
   reports p50/p95/p99. Default N = 50 warm samples after 5 warmup calls.
2. **Edge / RUM (authoritative for what the member feels).** Vercel Analytics +
   Sentry performance (H0-4) already capture route-level p50/p95 in production. Read
   these for the same window and record them next to the server number; a large gap
   between "query fast, route slow" points at render/serialization cost, not the DB.

Record the **date, the dataset size** (row counts for the tables the path touches), and
the **region** the sample ran from. A p95 is meaningless without knowing how much data
it ran against, because the whole point of H3 is to keep it flat as the data grows.

**Query plan (the "before" for H3):** for each path, capture
`EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)` of the underlying query (or the RPC body's
hot statement) and paste it into §2c. Capture it **as the role the path runs as** (RLS
matters: the `authenticated` plan can differ sharply from the `service_role` plan
because policy predicates are inlined). Flag any **Seq Scan on a large table**, any
**per-row subquery** in an RLS predicate (this is exactly H3-1), and the **rows-removed
-by-filter** ratio.

### 2b. Latency baseline table (fill in on capture)

> **Region: `us-west-2`** (project `azsqfeonabsbmemvddqd`, Postgres 17.6). **Dataset measured
> 2026-09-07** from `pg_stat_user_tables`. **Latency and plans are NOT captured, and the reason is
> the dataset, not the effort** — see the gate below.

**Dataset at 2026-09-07** (`n_live_tup`, the tables the five paths touch):

| Table | Rows | Size | | Table | Rows | Size |
|---|---:|---|---|---|---:|---|
| `engagement_events` | 39,492 | 26 MB | | `event_rsvps` | 5 | 328 kB |
| `events` | 67 | 592 kB | | `space_members` | 2 | 96 kB |
| `profiles` | 58 | 488 kB | | `friendships` | 1 | 312 kB |
| `spaces` | 22 | 568 kB | | `posts` | **0** | 936 kB |
| `practice_logs` | 14 | 528 kB | | `circles` | **0** | 248 kB |
| | | | | `circle_profiles` / `memberships` / `room_messages` | **0** | — |

🔴 **A BASELINE CAPTURED AGAINST THIS DATASET WOULD BE WORSE THAN NO BASELINE, which is why the
cells below stay empty rather than being filled in.** §2a states the reason itself: *"A p95 is
meaningless without knowing how much data it ran against, because the whole point of H3 is to keep
it flat as the data grows."* Three of the five hot paths read tables that are **empty** — Feed reads
`posts` (0), Circle detail reads `circles` (0) and `circle_profiles` (0), People directory joins
connection state from `friendships` (1). Numbers taken here would encode "every plan is an instant
scan of nothing", and the first real traffic would blow through them for reasons that have nothing
to do with a regression. That is a ratchet that fires on success, and it trains people to ignore it
(ADR-970).

**THE GATE — capture when the paths have data to be slow against.** Re-run §2a and fill this table
when any of: `posts` ≥ 1,000 · `circles` ≥ 50 with `circle_profiles` ≥ 500 · `profiles` ≥ 500 ·
`event_rsvps` ≥ 1,000. Until then the honest floor is *there is no floor yet*, stated here with the
numbers rather than as an unfilled placeholder.

| Path | Server p50 (ms) | Server p95 (ms) | Route p50 (ms) | Route p95 (ms) | Rows scanned | Plan ref |
|---|---|---|---|---|---|---|
| Feed | not captured | not captured | not captured | not captured | `posts` = 0 | §2c.1 |
| Circle detail | not captured | not captured | not captured | not captured | `circles` = 0 | §2c.2 |
| People directory | not captured | not captured | not captured | not captured | `profiles` = 58 | §2c.3 |
| Practice log write | not captured | not captured | not captured | not captured | `practice_logs` = 14 | §2c.4 |
| Events catalog | not captured | not captured | not captured | not captured | `events` = 67 | §2c.5 |

### 2c. Query plans (paste captured `EXPLAIN ANALYZE` here)

Keep each plan dated and labeled with the role it ran as, so a later re-capture is a
clean diff. The `scripts/perf-baseline.mjs --plans` mode prints the exact SQL to run via
the Supabase MCP `execute_sql` (read-only) or the SQL editor for each path.

> **Not captured, for the dataset reason in §2b.** Two further obstacles were measured on
> 2026-09-07 and are recorded here so the next attempt does not rediscover them:
>
> 🔴 **`EXPLAIN` OF AN RPC CALL TELLS YOU NOTHING.** `feed_for_viewer` is PL/pgSQL, so
> `EXPLAIN (ANALYZE, BUFFERS)` of a call to it returns a single opaque line —
> `Function Scan on feed_for_viewer (actual time=180.722..180.725 rows=20) Buffers: shared hit=3032`
> — and none of the inner plan H3 needs. §2a already says to capture *the RPC body's hot statement*;
> that is not optional, it is the only thing that yields a plan.
>
> ⚠️ **THE `authenticated` PLAN CANNOT BE CAPTURED THROUGH THE MCP TOOL.** §2a requires the plan as
> the role the path runs as, because RLS predicates inline differently. `execute_sql` connects
> privileged, so it produces the `service_role` shape — the one §2a warns is not the same. Capture
> these from the SQL editor with an explicit `set local role authenticated` and a
> `request.jwt.claims` set, or they are the wrong plan wearing the right label.

1. **Feed** (`feed_for_viewer`, role `authenticated`): not captured — `posts` = 0.
2. **Circle detail**: not captured — `circles` = 0, `circle_profiles` = 0.
3. **People directory** (`/network` listing, role `service_role`): not captured — `profiles` = 58, `friendships` = 1.
4. **Practice log write** (insert + award path): not captured — `practice_logs` = 14. ⚠️ Note when
   this is captured: `EXPLAIN ANALYZE` **executes** the statement, so the insert path must be run
   inside a transaction that is rolled back, never against production as-is.
5. **Events catalog**: not captured — `events` = 67.

### 2d. Load and soak harness (LIVE-551, [ADR-1621](DECISIONS.md))

§2b's gate says when a baseline means something; this is the tool that takes one under load when
it does. `scripts/load-soak.mjs` drives the five §2 hot paths at a chosen arrival rate, records
p50/p95/p99 and the error rate per path, judges each against the executable SLO table in
`lib/observability/slos.ts` (read from the shipped module, never re-typed), and writes a JSON
report. `perf-baseline.mjs` stays what it is: one request at a time, a floor, not load.

🔴 **A preview is not isolated.** Local, preview and production share one Supabase project
([`WORKFLOW.md`](WORKFLOW.md)), so load on a preview is load on the production database. That is
why the harness has no default target and no CI job that points it at a deployment, and why it
refuses production twice: by host (`frequencylocal.com` and its subdomains, plus any host in
`LOAD_SOAK_PRODUCTION_HOSTS`) before a request leaves, and by build (`build.env` at
`<target>/api/status`, where `production`, or a remote target that cannot answer, is refused).
`--allow-production` lifts both and exists for an owner who asks for exactly that. No flag lifts the
100 rps ceiling (the 10x spike included). Announce a run, keep it off-hours, and watch §4's error
rate while it goes.

**What it drives.** Feed `GET /feed`, Circle detail `GET /circles/<slug>`, People directory
`GET /network` (not `/people`, which is a redirect into the Network hub, ADR-172, so timing it times
a 307), Events catalog `GET /events`, and the practice-log write, a `POST /practices` carrying the
build's `Next-Action` id for `logPracticeAction`. Reads are judged against `latency.read-hot-paths`,
the write against `latency.practice-log-write`, every path against `error-rate.requests` (a 5xx or
no response is an error; a 4xx is not). Latency is wall clock to the last byte of the body, because
a streamed page is not done at its first byte. The load is an open model: request *i* is due at
*i / rps* whatever the target is doing, and a slot that finds `--concurrency` requests in flight is
dropped and counted, so a saturated target shows as drops and a breach, not as a slower clock.

**Verdicts, per path and overall.** `pass` (p95 and error rate within the SLO, nothing dropped),
`breach` (either over, or drops), `unmeasured` (more than half the answers were redirects or
401/403, which is a login bounce, not the page: set a live session), `skipped` (a missing input,
named). The run is `pass` only when every path passed, `breach` when any breached, and
`incomplete` otherwise. Exit codes: 0 pass (or incomplete), 1 breach or a failed smoke (and
incomplete under `--strict`), 2 refused or bad usage, 3 the SLO table could not be read.

```bash
# CI-safe self-test: an in-process mock on 127.0.0.1, every hot path including the write, the real
# SLO table. Sends nothing off the machine. scripts/load-soak.test.ts runs it too.
node scripts/load-soak.mjs --smoke [--json]

# A steady run against a preview (read paths only; the write is off by default).
LOAD_SOAK_COOKIE='<Cookie header of a seeded member>' \
VERCEL_AUTOMATION_BYPASS_SECRET='<preview protection bypass>' \
node scripts/load-soak.mjs --target https://<preview>.vercel.app --circle <seeded-circle-slug> \
  --profile steady --rps 1 --duration 120 --data-volume "profiles=N, posts=N" --region <region>

# The plan's done-when: the measured rate, then 10x it, then back (spike), or a long soak.
node scripts/load-soak.mjs --target https://<preview>.vercel.app --profile spike --rps 2
node scripts/load-soak.mjs --target https://<preview>.vercel.app --profile soak --rps 1 --duration 1800
```

**Inputs.** The session is a seeded member's `Cookie` header, from the browser after signing in to
the preview (seed with the existing demo seeder first, `pnpm seed:demo-space`, which writes to the
shared database too). The practice write needs `--writes`, `LOAD_SOAK_PRACTICE_ACTION` (the
`Next-Action` request header the preview's browser sends when you log a practice; it is per build)
and `LOAD_SOAK_PRACTICE_ID` (a seeded practice). It writes real rows: the per-practice-per-day
idempotency guard makes repeats cheap no-ops after the first, which is part of what it measures,
and the 10-per-minute per-member rate limit in `logPracticeAction` answers most of a fast run with a
"slow down" result inside a 200, so read the write path's numbers as the guard's cost. Requests
carry `User-Agent: frequency-load-soak/1 (LIVE-551)`, so runtime logs and Sentry can filter them
out. Neither secret is printed or written to the report.

**The report.** `--out <file>` (a real run defaults to `load-soak-<profile>-<timestamp>.json` in
the working directory, git-ignored; smoke writes none unless asked): target origin, host kind,
`build.env` and commit; the SLO rows read; per phase and per path the request count, drops, error
count and rate, status classes, p50/p95/p99/max and the verdict with its reason; and the
`--data-volume` and `--region` you passed, because §2a's rule holds here too: a p95 without the data
volume and region is not a baseline. Paste the per-path p95 into §2b with both stated, once §2b's
gate has opened.

---

## 3. Cost baseline (H0-7)

Snapshot spend by vendor and derive a per-1k-members unit cost, so the scale decisions in
H3 (geocoder swap, partitioning, CDN, read replicas) are made cost-aware. Re-snapshot
monthly; the trend matters more than any single month.

### 3a. Per-vendor spend

> ⏳ **PARTLY OWNER-BLOCKED — the DOLLARS are, the PLAN TIERS were not.** The premise this note
> carried until 2026-09-07 was that *every* figure needs a billing console. Re-tested that day and
> two of the five tiers came back from the platforms' own management APIs, which this repo can
> reach: the Supabase org **Frequency™** (`hkveprznovcteywuczcv`) reports `plan: pro`, and the
> Vercel team `team_BQT87yt90JOxQEh0efoVZnQh` reports `plan: pro`. Both are recorded below with
> that date. Anthropic, Resend and Upstash expose no equivalent read here, so their tiers stay
> `⏳ owner` alongside every monthly figure.
>
> Read it as the reminder it is: *"no agent can check this"* is a claim with an expiry date, and
> two of these five had already expired. Re-test a blocker's premise before treating it as one.
>
> To fill the rest: read the current invoice for each vendor below, put the monthly figure in the
> table and state the snapshot month. The §3b denominator is MAU (ruled 2026-09-22) and §3b is
> filled at 1,000 profiles, not before. Source for each
> DOLLAR figure: the vendor's own billing console (not estimated). The ask is carried as a backlog
> row (`OWN-062`) rather than sitting as `⏳ owner` in a document nobody is accountable for.
>
> ⚠️ **The denominator is currently 58 profiles** (§2b), so a per-1k-members figure computed today
> would be an extrapolation from a twentieth of the unit and would read as fact. Capture §3b when
> the member count makes the division meaningful.

| Vendor | What it bills for | Plan / tier | Monthly spend (USD) | Primary cost driver | Notes |
|---|---|---|---|---|---|
| **Supabase** | Postgres, Auth, Storage, Realtime, egress | ✅ **pro** (org `hkveprznovcteywuczcv`, read from the management API 2026-09-07) | not tracked (ruled 2026-10-06: the billing figure is not collected) | DB compute + storage + egress | watch egress as media grows (H3-6) |
| **Vercel** | Hosting, edge, functions, bandwidth, Analytics | ✅ **pro** (team `team_BQT87yt90JOxQEh0efoVZnQh`, read from the platform API 2026-09-07) | **$690.52** usage billed 2026-08-31 to 2026-09-30 (FOCUS billing export read through the Vercel API 2026-10-05, five adjacent windows; Build CPU Minutes ≈ $282 and Observability Events ≈ $233 are two thirds of it) | function invocations + bandwidth | **28** crons + RSC traffic (re-counted in `vercel.json` 2026-09-08; this line said 18 until 2026-09-07 and 27 until 2026-09-08) |
| **Anthropic** | Vera + embeddings (Claude API) | API credits, pay as you go (auto-recharge) | **$15.00** (one auto-recharge receipt dated 2026-09-19, invoice PMJRAAII-0005; the $200 Max plan receipt of 2026-08-25 is a personal subscription, not this line) | tokens (Haiku-default) | governed by AI-CONTROLS.md caps |
| **Resend** | Transactional + digest email | free plan (the sending team, checked on its billing page 2026-10-06: 3,000 transactional emails and 1,000 marketing contacts at $0, no invoices) | **$0.00** (the $20 declines of 2026-09-02 to 2026-09-16 belonged to a second, unused Resend login, which shows no bill on 2026-10-06) | emails sent / month | digest + lifecycle + nurture |
| **Upstash** | Redis (rate-limit, cache) | not read | not tracked (ruled 2026-10-06: the billing figure is not collected) | commands / month | sliding-window rate limits |
| **Total** | | | **$705.52** tracked (Vercel + Anthropic + Resend); Supabase and Upstash are not tracked | | |

Snapshot month: September 2026. Supabase and Upstash are not tracked: on 2026-10-06 the owner chose not to collect those two billing figures (neither invoice reaches the connected inbox and the billing emails stay as they are), so the total is a floor, not the whole bill. `OWN-062` is closed on that ruling.

Add any other live vendor (geocoder once H3-3 swaps off keyless Nominatim, a CDN once
H3-6 lands, Sentry once volume exceeds the free tier) as a row when it starts billing.

### 3b. Unit economics (per 1,000 members)

The number that makes scale legible: divide each vendor's monthly spend by
(active members / 1000). This is what a marginal 1k members costs to serve today, and the
quantity H3 is trying to hold flat or bend down as the denominator grows.

| Metric | Value | How it is derived |
|---|---|---|
| Active members (denominator) | MAU (ruled 2026-09-22); filled at 1,000 profiles | MAU at snapshot; §3b is gated on 1,000 profiles (`OWN-062`) |
| Total infra spend / month | ⏳ owner | sum of §3a |
| **Cost per 1k members / month** | **⏳ owner** | total spend / (members / 1000) |
| Supabase per 1k | ⏳ owner | Supabase spend / (members / 1000) |
| Vercel per 1k | ⏳ owner | Vercel spend / (members / 1000) |
| Anthropic per 1k | ⏳ owner | Anthropic spend / (members / 1000) |
| Resend per 1k | ⏳ owner | Resend spend / (members / 1000) |
| Upstash per 1k | ⏳ owner | Upstash spend / (members / 1000) |

**Reading it:** a per-1k cost that rises with the denominator means a path scales
super-linearly and is an H3 target. A flat or falling per-1k cost means the
architecture is absorbing growth, which is the goal.

---

## 4. SLO targets (H0-8)

These are the targets later phases hold the line against. They are deliberately
achievable-but-honest for the current single-region beta scale, and tightened as the
foundation hardens. Each has a rationale, because an SLO without a reason gets
negotiated away the first time it is inconvenient.

The **window** for every SLO below is a rolling 28 days unless stated. The **signal**
column names where the number is read from (all already wired or read from the vendor).

> **SLOs as code (H0-8).** The table below is now also codified as typed,
> machine-readable data in [`lib/observability/slos.ts`](../lib/observability/slos.ts),
> with [`SLOs.md`](SLOs.md) as the prose companion and `slos.test.ts` keeping the two in
> lockstep (it asserts all 18 cron jobs have a freshness window). A status endpoint,
> the heartbeat monitor, or a CI gate can import the targets instead of re-typing them.
> When this table and the module disagree, the module (being executable) wins; keep
> this table in step with it.

| SLO | Target | Window | Signal | Rationale |
|---|---|---|---|---|
| **Uptime** (app reachable, 2xx/3xx on health path) | **99.9%** | 28d | Vercel + uptime monitor | ~43 min/month budget. Honest for single-region serverless; not five-nines we cannot yet back. |
| **p95 latency, read hot paths** (feed, circle, directory, events) | **< 800 ms** | 28d | Sentry perf / Vercel Analytics | A member-facing read over ~800ms feels slow. This is the bar the H0-6 plans must beat at 10x load. |
| **p95 latency, practice-log write** | **< 1000 ms** | 28d | Sentry perf | The write does an insert + idempotent ledger award; a slightly looser bar than reads, still sub-second-ish. |
| **Error rate** (5xx + unhandled, per request) | **< 0.5%** | 28d | Sentry (H0-4) | 1 in 200 requests. Tight enough that a real regression pages; loose enough to absorb transient upstream blips. |
| **Queue lag** (`process-queue` email worker backlog age) | **< 10 min** | live | worker log + heartbeat | The worker runs every 2 min; a backlog older than ~5 cycles means it is falling behind and a human should look (H4-2). |
| **Cron freshness** (every scheduled job ran within its schedule + grace) | **100% of jobs fresh** | per job | cron heartbeat (H0-5) dead-man's-switch — 🔴 **NOT CURRENTLY WORKING, see `OWN-065`** | A silently-dead cron is the exact future problem H0-5 exists to prevent. Grace = one interval. Any stale job = page. ⚠️ **As of 2026-09-08 no job can page**: every heartbeat ping is rejected `HTTP 404`, measured across all 27 live crons. The jobs themselves are fresh; the instrument named in this row is not running, so this target is currently unmeasured rather than met. |

### 4a. Per-cron freshness windows

Cron freshness is per-job because the schedules differ widely. A job is **fresh** if its
last success heartbeat (H0-5) arrived within `schedule interval + 1 interval` of grace.
The frequent jobs are the ones whose silence is most dangerous:

| Job | Schedule | Fresh-by (interval + grace) | Why it matters |
|---|---|---|---|
| `process-queue` | every 2 min | 4 min | email + async work backlog (H4-2) |
| `publish-scheduled` | every 5 min | 10 min | scheduled content goes live on time |
| `season-go-live` | every 10 min | 20 min | season transitions; silent failure breaks the economy |
| `nurture` / `event-reminders` | every 15 min | 30 min | member re-engagement + event attendance |
| `referral-release` / `embed-events` | every 30 min | 60 min | referral payouts + event search freshness |
| daily jobs (`this-week`, `lifecycle-triggers`, `enforce-retention`, embed-* nightly, etc.) | daily / weekly | 1 interval + grace | the Thursday calendar, retention, embeddings |

The schedule list is the source of truth in `vercel.json`; this table groups the jobs by
the urgency of their silence, and `CRON_FRESHNESS` in `lib/observability/slos.ts` is the
executable copy, held to `vercel.json` by `slos.test.ts` (every scheduled cron exactly once;
the list read 18 while `vercel.json` scheduled 29 until LIVE-548 made that a test). The
heartbeat monitor (H0-5) owns the paging; this row sets the contract it pages against.

**Which jobs are supposed to page (LIVE-548, ADR-1574).** The same module declares the
monitored set: `CRON_MONITORED` (the twenty checks that exist, in OWN-005's order by cost of
a silent failure) and `CRON_UNMONITORED` (each opt-out with a one-line reason). Together they
partition `vercel.json` exactly, and both `slos.test.ts` and `scripts/cron-freshness.mjs`
fail a scheduled cron named in neither list, so a cron added next month fails until someone
decides whether its silence pages. The heartbeat wrapper reads the same list: a rejected or
failed ping for a job in `CRON_MONITORED` is a Sentry event tagged by job (once per job per
process) as well as the `cron.heartbeat.ping_failed` warn line, because a monitored job whose
monitor is unreachable has no dead-man's switch. An opt-out that still pings keeps the warn
line and escalates nothing. Moving a job across the line is a code change here AND an account
change there (a check created or deleted, `CRON_HEARTBEAT_SKIP` edited); neither alone is the
move.

**Checking the contract.** `scripts/cron-freshness.mjs` reads `vercel.json`, derives each
job's fresh-by window (2 × interval per the rule above), and reports whether a heartbeat
monitor is configured for it — so a *paging-blind* cron (one whose silent death would
never reach a human) is visible instead of assumed-covered. It reads no secret; it only
checks for the presence of the `CRON_HEARTBEAT_*` env vars `cron-heartbeat.ts` resolves.
Run `pnpm check:cron-freshness` to print the table, or `--strict` in CI to fail when any
job lacks monitor coverage.

**Per-invocation duration and budget (LIVE-190, ADR-1221 + ADR-1229).** Every wrapped cron
emits one `cron.run` line per invocation, on the return and the throw path, carrying `job`,
`status`, `ok` (read from the response status, never from "did it throw"), `duration_ms`,
`budget_ms` and `over_budget`. The budget is stated in the seam: `DEFAULT_CRON_BUDGET_MS` is a
fifth of the platform's 300 s ceiling, and a route with a larger unit of work declares its own
through `withCronHeartbeat(name, handler, { budgetMs })`. Crossing it also emits a
`cron.over_budget` warning. A budget is a reading, not a limit: nothing is killed. Chart
`cron.run` by job over a busy week to see which routes need batching or a narrower window
before they ever reach the ceiling — the only thing the old timeout error group could see.
Note `journey-prompt` fires hourly since ADR-1225 and sends each member once, at their local
morning, so its fresh-by window is 2 h.

### 4b. What happens when an SLO is breached

- **Page (immediate):** uptime, error rate, any cron going stale, queue lag over budget.
  These have a wired signal (Sentry / heartbeat) and a human is expected to respond.
- **Track (review):** p95 latency drift. A single slow window is noise; a sustained p95
  over target opens an H3 investigation against the relevant §2c plan.
- **The contract:** an H3 change is "done" for a path only when that path's p95 is back
  under its SLO *and* the re-captured §2c plan shows the structural fix (no new Seq Scan,
  no per-row RLS subquery). Beating the SLO without fixing the plan is a regression
  waiting to happen at the next data-size doubling.
- **The runbook:** when a row pages, [`RUNBOOKS.md`](RUNBOOKS.md) is the page to open. One
  section per failure mode (cron failure, queue backlog, webhook failure, database degradation, AI
  outage, deploy rollback), each naming the row it serves, the signal that exists today, what to
  open first, the repair and who does each step. It records no status; the incident's lesson goes
  into an ADR or a row (HYG-131, [ADR-1561](DECISIONS.md)).

---

## 5. How to run the baseline scripts

Three dependency-light Node scripts document and (when configured) collect the baselines,
and a fourth puts load on them (§2d). The first three are **safe no-ops when unconfigured** and never hardcode secrets; they read from the
environment. Neither changes app behavior.

```bash
# Performance baseline: prints the per-path methodology, the exact EXPLAIN SQL to run,
# and, when PERF_BASELINE_BASE_URL is set, collects p50/p95/p99 latency samples.
node scripts/perf-baseline.mjs            # documents the plan; no-op collection if unset
node scripts/perf-baseline.mjs --plans    # print the EXPLAIN ANALYZE SQL for each path
node scripts/perf-baseline.mjs --json     # machine-readable output for pasting into §2

# Cost baseline: prints the per-vendor + unit-economics template and, when the
# corresponding *_MONTHLY_SPEND_USD and BASELINE_ACTIVE_MEMBERS env vars are set,
# computes the per-1k-members unit costs for §3b.
node scripts/cost-baseline.mjs            # prints the template + any computed unit costs
node scripts/cost-baseline.mjs --json     # machine-readable output

# Cron freshness: reads vercel.json, derives each of the 28 jobs' §4a fresh-by window,
# and reports which jobs have a heartbeat monitor configured (presence only — no secret
# read). Use --strict in CI to fail when a cron is paging-blind.
node scripts/cron-freshness.mjs           # print the freshness contract table
node scripts/cron-freshness.mjs --json    # machine-readable output
node scripts/cron-freshness.mjs --strict  # exit 1 if any job has no monitor

# Load and soak (§2d): --smoke is the CI-safe self-test against a local mock. A real run needs
# --target <preview-url>; production is refused twice, and a preview shares production's database.
node scripts/load-soak.mjs --smoke        # self-test, sends nothing off the machine
node scripts/load-soak.mjs --target https://<preview>.vercel.app --profile spike --rps 2
```

**Environment (all optional; unset = documentation-only no-op):**

| Var | Used by | Purpose |
|---|---|---|
| `PERF_BASELINE_BASE_URL` | perf | base URL to sample the hot-path routes against |
| `PERF_BASELINE_SAMPLES` | perf | sample count (default 50) |
| `BASELINE_ACTIVE_MEMBERS` | cost | denominator for the per-1k unit cost |
| `SUPABASE_MONTHLY_SPEND_USD` | cost | this month's Supabase bill |
| `VERCEL_MONTHLY_SPEND_USD` | cost | this month's Vercel bill |
| `ANTHROPIC_MONTHLY_SPEND_USD` | cost | this month's Anthropic bill |
| `RESEND_MONTHLY_SPEND_USD` | cost | this month's Resend bill |
| `UPSTASH_MONTHLY_SPEND_USD` | cost | this month's Upstash bill |
| `CRON_HEARTBEAT_BASE_URL` | cron-freshness | presence-checked (not read) to mark every job covered |
| `CRON_HEARTBEAT_URL_<SLUG>` | cron-freshness | presence-checked (not read) to mark one job covered |
| `LOAD_SOAK_TARGET` | load-soak | the preview to load when `--target` is not passed; no default |
| `LOAD_SOAK_COOKIE` | load-soak | a seeded member's session `Cookie` header (secret; never printed) |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | load-soak | preview Deployment Protection bypass (secret; never printed) |
| `LOAD_SOAK_CIRCLE_SLUG` | load-soak | the seeded Circle for the Circle detail path |
| `LOAD_SOAK_PRACTICE_ACTION` / `LOAD_SOAK_PRACTICE_ID` | load-soak | the write path, only with `--writes` |
| `LOAD_SOAK_PRODUCTION_HOSTS` | load-soak | extra hosts to refuse as production, comma separated |

No secret (API key, DSN, service-role key) is read or printed by the three baseline scripts;
load-soak reads its two secrets from env and never prints or reports them. Spend
figures are non-sensitive dollar amounts you copy from each vendor's billing console.

---

## 6. Cadence

| Cadence | Action |
|---|---|
| **Once now (H0 close-out)** | Owner fills the §2b latency table + §2c plans, the §3a/§3b cost tables. Scripts make this mechanical. |
| **Per H3 change** | Re-capture the affected path's row in §2b + its §2c plan; confirm it beats the §4 SLO, under load, with `load-soak.mjs --profile spike` against a preview (§2d). |
| **Monthly** | Re-run `cost-baseline.mjs`, append a dated §3 snapshot; watch the per-1k trend. |
| **Per deploy / CI** | `pnpm check:cron-freshness --strict` confirms no cron is paging-blind (every §4a job has a heartbeat monitor) before shipping. |
| **Per incident** | If an SLO pages, open [`RUNBOOKS.md`](RUNBOOKS.md); each section names the §4 row it serves. |

---

## 7. Known-benign error groups

The production error list (Vercel runtime errors, and Sentry when the DSN is set) is read by
people looking for defects. An error group that is NOT a defect but stays on that list is a tax on
every future reader, and camouflage for a real failure that lands beside it. So each one is
recorded here with its digest and the reason, and, where userland can reach the recorder, filtered
there with the same digest in a comment. Do not add a row here to make a real error go away.

| Digest | Message | Routes | What it is | Where it is handled |
|---|---|---|---|---|
| `3689792676` | `The destination stream closed early.` | eleven `.rsc` payload routes (`/marketplace`, `/housing`, `/spaces/directory`, `/index`, `/crew`, `/network/contacts`, `/classifieds`, `/nearby`, `/network`, `/events/[slug]`, `/people/[handle]`) | The browser closed the connection while the RSC payload was streaming. React's Flight server cancels the render with this plain `Error` when the destination emits `close`. The sample that settles it (read 2026-09-07, LIVE-210): at 06:12:55Z on 2026-09-03 one client logged seven of these in the same second on seven unrelated routes, every request `200`. That is the router prefetching a menu of links and then navigating, which aborts the prefetches it no longer needs. 19 occurrences, 4 users, 2026-08-17 to 2026-09-03. No response was owed and nothing downstream ran. | **Sentry:** not recorded. `instrumentation.ts` `onRequestError` consults `isClientAbortedStream` (`lib/observability/request-error.ts`, exact-message match, tested) before `Sentry.captureRequestError`. **Vercel:** still listed, and it cannot be filtered from userland: Next's `createReactServerErrorHandler` drops an abort only when `err.name` is `AbortError` or `ResponseAborted`, React throws a plain `Error`, and Next `console.error`s it with the digest BEFORE calling `onRequestError`. Read the routes: eleven unrelated `.rsc` routes at once is this row; one route, repeatedly, with a different message is not. |

**How to tell this row from a real stream failure.** A defect in shared code clusters on the
routes that share it; a defect in one route stays on that route. This group spreads thinly over
every route a member can prefetch, at the rate a handful of people navigate, and the message is
React's client-close message verbatim. A genuine mid-stream failure (an upstream that hung, a
payload that threw while flushing) carries a different message and still reaches Sentry: the
classifier matches the exact string, never a substring, and `instrumentation.test.ts` holds the
positive control.
