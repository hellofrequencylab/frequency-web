# Analytics — first-party tracking + admin dashboard (and GA4)

Delivery and activation evidence live in [BUILD-BACKLOG.json](BUILD-BACKLOG.json) through ledger fragments.

## Metric rules (one definition per number)

Every headline admin number has one written definition in `lib/metrics/core.ts`, and every page and Today
card that shows it imports the reading from `lib/metrics/scoreboard.ts` (LIVE-4519). A page never writes
its own query for a scoreboard number.

1. **Real people by default.** `classifyPerson` leaves out system accounts, staff (web role admin or
   janitor, team owner or admin), our own test addresses (`lib/comms/internal-addresses.ts` plus made-up
   domains) and sign-ups that never confirmed their email. The raw count rides along for "show all".
2. **Business numbers from their own tables, visitors from GA4.** Accounts, RSVPs, tickets, orders and
   plans come from their tables. Visits come from GA4 engaged sessions on the production host.
3. **Reuse the page that owns the number.** Active hosts is Host health's count; MRR is Money's. The
   scoreboard calls those loaders, so it cannot disagree with the page.
4. **Always a comparison.** Headlines compare the last 7 whole Pacific days with the 7 before; a number
   whose source keeps no history compares with its target instead. Lines bucket by Monday-start weeks.
5. **Small numbers stay honest.** Under 10 on either side, show the counts, never a percentage.

### Insights tabs

- **Traffic** (`?tab=traffic`): GA4 channels, landing pages and towns for 30 days (datacenter towns left
  out, counted in one line), Search Console clicks and impressions, QR and NFC scan totals (full scan
  detail stays in QR Studio), and referrals. The old Google Analytics tab and `/admin/referrals` redirect
  here.
- **Members** (`?tab=members`): the Read, Growth, Engagement, Experience and Outcomes panels on one page.
  Their old `?tab=` URLs redirect here.
- **Site health** (`/admin/site-watch`): Site Watch findings plus page speed against budget.
- **Email delivery** (`/admin/marketing/deliverability`): the outbox backlog and dead letters.

One tab strip covers them all (the Insights family in `lib/nav/studio.ts`, ADR-2029). Host health
(`/admin/hosts`) carries the city table (the old Expansion tab and Density by city) and Money
(`/admin/money`) carries the old Finances table; both stay under Platform, Business, and the dashboard
tiles open them.

Retired 2026-12-18 (LIVE-4523): the 4-week forecast and its strategy list (projected from single-digit
weekly counts), the experiments panel (0 experiments ever; code kept), and the funnel and expansion KPI
blocks on `/admin/growth` (they live once, on Insights). Marketing intel sits on Members; Market read is a
Vera AI link; email stats are the Email stats tab of Marketing, beside the sender.

`funnel.landing` (the "Arrived from outside" step) is posted only once a visitor shows they are there: a tap,
click, key, scroll or wheel, or ten seconds in view (LIVE-4524, `onFirstHumanSign` in
`components/analytics/funnel-landing.tsx`). Crawlers that render JavaScript with an ordinary user agent got
past the server's bot check and wrote about ten landings per real GA4 session. Counts from 2026-12-18 on
are not comparable with earlier ones. Raw `interaction_events` already expire at 90 days
(`INTERACTION_RETENTION_DAYS`, the enforce-retention cron).
6. **Fail safe.** A source that does not answer is "not available", never a zero.

| Number | Definition | Source |
| --- | --- | --- |
| Real visitors | Engaged visits (10 seconds, two pages or a key action) | GA4 daily engaged sessions |
| New members | Accounts made by real people | `profiles` + sign-in records + team list |
| RSVPs | Going RSVPs by real people and outside guests | `event_rsvps` |
| Active hosts | Outside hosts with an RSVP in 3 of the last 4 weeks | Host health |
| Monthly recurring revenue | Paying Spaces and members per month, Founding Years spread over 12 | Money |

### The Insights dashboard

`/admin/insights` opens on one screen (`components/admin/insights/overview-tab.tsx`): the five numbers
above with 12-week bars, the 30-day path (visited, joined, took a first step, came back, paid; from
`lib/metrics/funnel.ts`), where visits and joins came from, at most three open Site Watch findings, and
the five latest things that happened. GA4 is read keylessly through the Site Watch path
(`lib/metrics/ga.ts`), the same reader as `scripts/ga-report.mjs`. A step under 10 people shows counts,
never a percentage.

## Private Growth reporting

The Growth tab at `/admin/insights?tab=members` (was `?tab=growth`) combines the existing chart, infographic and table
primitives with a service-role-only `analytics_growth_snapshot(30)` reader. Every server action
checks the Insights permission. Application deployment does not apply its database migration;
release follows the reviewed migration and production acceptance process.

The Classic growth area names acquisition, activation, retention, referral and revenue evidence. Acquisition counts saved Members and lead records, activation uses mature seven-day signup cohorts, and retention uses mature 28-day first-attendance cohorts. Referrals and cohort revenue remain unmeasured until their own authoritative sources are connected. The Growth journey is a stage overview of independent populations and time windows, not an identity-linked conversion funnel; saved builder drafts never stand in for created Spaces.

The first-party ledger and host-confirmed attendance are authoritative for operational outcomes.
Campaign signup and captured-lead populations are separate. Recent cohorts remain pending until
their observation window matures; no denominator is an unmeasured result. Re-marking attendance
does not move an event into a new historical cohort. A missing host mark is not proof of absence.
Anonymous builder signals are not joined to Member accounts or divided by account-based counts.
Only ordered, mature visits support builder transition rates.

The user-flow panel distinguishes measured friction from weak signals and missing coverage.
Independent page totals cannot prove a path or abandonment. Read failures stay unavailable instead
of appearing as zero activity. The visible tab can refresh once a minute; this does not change
Google processing latency or prove that all emitters work.

Google reporting uses fixed hostname-filtered, read-only queries, private credential-specific
caching and server-only credentials. The reporting period ends yesterday in the property timezone.
Rows can overlap, be truncated, sampled or privacy-thresholded. Reading Google reports and exporting
a portable specification do not create a saved dashboard in Google Analytics.

Campaign links use opaque campaign identifiers and a private downloaded mapping. The CSV export
neutralizes spreadsheet formulas. Keep operational reporting private; do not publish member data
through a public embed. Google labels and arbitrary campaign text do not enter the AI prompt.

AI receives allowlisted aggregates through the existing accounting gateway with the
`growth-insights` feature cap. It drafts an evidence brief and investigation proposals; polling
does not call a model. It cannot publish changes, run arbitrary queries, start an experiment or
send a campaign. The Growth tab also mounts the separately reviewed controlled-pilot panel behind
its own Suspense boundary. Its storage and server controls come from the preceding experiment
release. An authorized operator must explicitly draft and start the closed-catalog pilot; mounting
the panel never starts it. Recommendation cards do not create or run experiments.

Production acceptance must reconcile deployed reports and durable signup, lead, reservation,
attendance and payment evidence; verify consent and staff exclusions, exactly one page view per
navigation, and Google reporting latency. Focused tests and synthetic render fixtures are not
production acceptance.

## Goal

Accurate, **real-time** product & community analytics on an **admin dashboard inside the app**,
plus rich acquisition data in GA4. As much faithful tracking as possible across the whole member
journey.

## Architecture principle (important)

**GA4 is the wrong source for an accurate admin dashboard** — it's sampled, delayed, and
acquisition-shaped. So we split by job:

- **First-party = source of truth for the dashboard.** Our own `engagement_events` (already the
  WAM/retention backbone) is accurate and live. The admin dashboard reads from it — never from GA.
- **GA4 = acquisition.** Where traffic comes from, devices, referrers — viewed in GA's UI, and/or
  surfaced in the dashboard via the GA Data API.

## Dual-emit tracking helper

One call, both systems. A single `track(event, props)` helper so we never instrument twice and
the two systems can't drift:
- **Server side** → insert into `engagement_events` (authoritative, idempotent where it matters),
  **and mirror to GA4 via the Measurement Protocol** (`lib/analytics/ga-server.ts`, ADR-093) so
  server-authoritative events that never touch the browser — QR scans (`/q` redirects off-site),
  referral attribution at onboarding, gift-a-zap — still reach GA. `actorProfileId` → GA `client_id`
  + `user_id`.
- **Client side** → fire the matching **GA4 custom event** via `gtag` (so GA funnels are rich,
  not just pageviews).
The helper is the *only* sanctioned way to record an analytics event; ad-hoc `gtag()` calls are
disallowed so coverage stays complete and consistent. Both mirrors are inert unless the GA env vars
are set in production.

Browser events send one Google event and one first-party request. The authenticated
`/api/track` collector passes the internal `mirrorGa: false` option, so it records the
first-party row without emitting the browser event to Google a second time. The option
is never read from the request payload. When the browser tag is unavailable, the
collector still records an eligible member event; it does not create a replacement
Google identity. Direct server-authoritative signup, lead and purchase callers retain
their existing mirror and durable-key behavior.

## Two streams: semantic events vs. the raw firehose (PI.1, [ADR-166](DECISIONS.md))

`track()`/`engagement_events` is the **semantic** stream — named, reviewable, business-meaningful
events (one row per join / RSVP / verified practice), the source of truth for dashboards and rewards.
Its client sink `POST /api/track` (`nav.page_view`, UI interactions) is member-tied and
**consent-gated** (`analytics` scope, the same gate as `/api/observe`): a member who turned off
Product analytics gets a 204 and no row. Server-authoritative events call `track()` directly and
are never gated, because they are the ledger (SCAN-765).

Alongside it runs the **raw interaction firehose** — `interaction_events`, the high-volume twin for
the fine-grained behavioral signal the AI + reward engine read history from:

- **Client buffer** `lib/analytics/observe.ts` — `observe(kind, props)` BATCHES events and flushes
  in bulk via `sendBeacon` (interval · buffer-full · page-hide). Unlike `trackClient` (one POST per
  event), this is built for volume.
- **Auto-capture** `components/analytics/observe-provider.tsx` (mounts beside `PageViewTracker`):
  view · dwell · scroll-depth milestones · rage-click · visibility. Explicit signals call `observe()`.
- **Sink** `POST /api/observe` — batch, member-tied, **consent-gated** (`analytics` scope), service-
  role bulk insert. The `kind` taxonomy is **open** (`lib/analytics/interaction-events.ts`): any safe
  slug is accepted, so a new signal needs no migration. **Retention-bounded** — raw rows are purged
  after `INTERACTION_RETENTION_DAYS` (90) by the nightly cron; the durable aggregate is the PI.2
  rollups. Use this for *behavioral telemetry*; keep `track()` for *semantic events*.

There is one deliberate **third stream** beside those two: **anonymous Core Web Vitals**
([ADR-922](DECISIONS.md)). `components/analytics/web-vitals.tsx` (mounted in the ROOT layout, so
anonymous marketing/discover/help traffic is covered) buffers LCP/INP/CLS/FCP/TTFB per page load →
`POST /api/vitals` → `interaction_events` rows with **`profile_id` NULL and `surface` NULL**, so both
member rollups ignore them by their existing filters. Vitals describe the page + device, never the
person — that is what keeps this stream **outside the `analytics` consent scope** (account-tied data);
adding a profile id here would immediately require the gate. Paths are templated (`/circles/:id`),
`props.mid` (the per-page-load metric id) dedupes retried beacons, the 90-day purge bounds the table,
and Sentry's incidental vitals (tracing default) are NOT the dashboard source of truth — this is.

## The journey registry — five funnels over the markers that already exist (Lift 1a)

`lib/analytics/journeys.ts` names the five journeys that decide the product's fate and, for
each step, **which existing marker proves it**. No new tracking: the semantic ledger is live,
and the registry only makes it queryable as a funnel. `/admin/insights?tab=members` reads it.

| Key | Funnel | Steps (marker → marker) |
|---|---|---|
| `land_to_beta` | Land to beta | `web_vital` · `web_vital` (path `/beta%`) · `waitlist.joined`/`application.submitted` · `account.created` · `onboarding.induction_completed` |
| `join_to_circle` | Join to first Circle | `onboarding.induction_completed` · `onboarding.vera_opened` · `nav.page_view` (path `/circles%`) · `circle.joined`/`circle.started`/`circle.claimed` |
| `circle_to_rsvp` | First Circle to first RSVP | `circle.joined`/`circle.started`/`circle.claimed` · `nav.page_view` (path `/events%`) · `event.rsvp` |
| `practice_to_return` | First practice to the return | `practice.adopted`/`practice.claimed` · `practice.verified` · `practice.verified` within 7 days |
| `claim_to_published` | Operator: claim to published | `circle.claimed`/`event.claimed` · `nav.page_view` (path `%/manage%`) · `event.posted`/`entry_point.created` |

**Coverage is a first-class value, not an assumption.** Each step carries `observed` (rows
exist in prod), `emitted` (an emitter exists, no rows yet), or `unimplemented` (🔴 nothing
emits it). **The registry itself is the state; this doc does not restate it** (read
`journeyGaps()` in `lib/analytics/journeys.ts`, or the readout, for what is 🔴 right now). Two
steps carried 🔴 for most of the registry's life, and each turned out to be a different failure
worth keeping in view:

| Was a gap | What it turned out to be | Where it is emitted now |
|---|---|---|
| `account.created` | Not a wiring gap at all by the end: `app/auth/callback/route.ts` had been emitting it, production held 7 rows, and the REGISTRY was stale. A green test pinned the stale pair, so the funnel suppressed a conversion it could already compute. | `app/auth/callback/route.ts`, keyed `account.created:<profileId>`. `observed`. |
| `event.rsvp` | A real hole for the registry's whole life: an RSVP wrote an `event_rsvps` row and stopped, so the last step of the funnel this product exists to produce read 0 and meant "not measured" (LIVE-189). | `app/(main)/events/actions.ts` → `recordRsvpConversion`, from the `onGoing` block of `toggleRSVP` and `setRsvpStatus`, keyed `event.rsvp:<eventId>:<profileId>` so a re-RSVP cannot double count. `emitted` until prod rows land. |

**Re-measure, never trust the constant.** `coverage` is a hand-written declaration about the
world, and the `account.created` row above is what a stale one costs. Check the emitter and the
ledger before believing a step's value; `lib/analytics/journeys.test.ts` asserts the gap list is
EMPTY, which catches a step reverting to 🔴 but can never tell you a declaration went stale in
the other direction.

**The identity seam.** `engagement_events` is keyed by profile; the anonymous vitals stream is
keyed only by an ephemeral per-tab session id, and the two can never be joined (joining them
would drag the vitals stream inside the `analytics` consent scope, ADR-922). `land_to_beta`
crosses that seam, so the funnel **restarts the walk there** and reports `linked=false`; the
readout draws a break instead of a fabricated conversion rate.

**Reads:** `journey_funnel(_journey_key, _steps jsonb, _days)` — a SEQUENTIAL funnel (a subject
counts at step N only if it counted at step N-1 and its step-N event came after). The step spec
is passed in from the registry, so **SQL holds no second copy** of the journey definitions.

## Vitals budgets + the readout (Lift 7)

`lib/analytics/vitals-budgets.ts` holds per-template-class p75 budgets, keyed to the templated
path names the vitals stream already records (`templatePath`, ADR-922) so nothing new is stored:

| Class | LCP p75 | INP p75 | CLS p75 | Surfaces |
|---|---|---|---|---|
| `marketing` | ≤ 2.0s | ≤ 200ms | ≤ 0.1 | the (marketing) group, `/`, `/help`, legal, and the public entity profiles (`/spaces/<slug>`, `/events/:id`, `/people/<handle>`) |
| `app` | ≤ 2.5s | ≤ 200ms | ≤ 0.1 | the signed-in shell (`/feed`, `/circles`, `/practices`, `/settings/*`, …) — also the default for anything unclassified |
| `operator` | ≤ 2.5s | ≤ 300ms | ≤ 0.1 | `/admin/*`, `/studio`, and anything containing `/manage` or `/edit` |

Lift 7a names marketing's three, the app shell's LCP+INP, and the operator INP. The rest are
inherited rather than left blank so the table can be scored: CLS 0.1 is universal, and only INP
is relaxed for operators. Status per docs/PRESENTATION.md — ✅ under budget, ⚠️ within 10% of it,
🔴 over, ⏳ fewer than `MIN_SAMPLES` (5) loads, which is left unscored rather than guessed at.

**Read:** `vitals_p75(_days, _path_template, _viewport)` — p75 per (templated path, metric) over
`interaction_events kind='web_vital'`, plus the same statistic over the **preceding window of
equal length**, which is the 28-day trend the readout prints beside each number.

Both RPCs are `SECURITY DEFINER`, granted to `service_role` ONLY (so neither is reachable on
`/rest/v1/rpc` at all), with an in-body staff check as defense in depth — the posture of
`public.delete_topical_channel`. Neither returns a profile id, a session id, or any row-level
detail. Migration: `supabase/migrations/20270207000000_insights_journey_and_vitals_rpcs.sql`.

### `viewport_class` on the vitals beacon (Lift 7d)

A phone and a desktop are two different products at the same URL, and a blended p75 hides
whichever one is losing. Each vital now carries a `viewportClass` of `mobile` / `tablet` /
`desktop`, derived from viewport WIDTH at first metric (Tailwind's md/lg breakpoints) and
stored as `props.vp`. **Account-free by construction** — a bucket of three is a property of the
page view, never of a person, which is exactly what keeps this stream outside the `analytics`
consent scope (the ADR-922 invariant). `vitals_p75` takes it as an optional filter and is
correct both before and after the collector starts writing it.

## Instruments held until there is traffic

Three instruments are designed and deliberately not built, because each one measures a
distribution and a distribution needs volume before it means anything. They are held on a
**number**, not on a decision, so the trigger is written here rather than carried as a
follow-up someone has to remember.

| Instrument | The metric that releases it | Threshold | What ships when it is crossed |
|---|---|---|---|
| **Vitals ratchet** (UX-MATURITY-PLAN Lift 7, the follow-up 7e stands in for) | live field p75 per budget class, from `vitals_p75` over `interaction_events kind='web_vital'` | every budget class scores — no `⏳` cell in the readout (its `MIN_SAMPLES` floor is 5 loads per cell) — on two consecutive weekly reads | The [ADR-928](DECISIONS.md) ratchet shape applied to live p75: a frozen number per budget class, a rise fails, a fall is annotated and re-frozen. Its own seeding floor is set from that first real window, **not guessed** — the lesson 7e's first-run thresholds already carry. It then replaces the Lighthouse smoke alarm as the gate, and 7e becomes the pre-merge stopgap it was always described as |
| **Collector sample rate** (Lift 7d, the half still open) | daily page loads reaching the `/api/vitals` beacon | **~10k / day** | `SAMPLE_RATE` in `lib/analytics/vitals.ts` drops from `1` to `0.25`. Sampling stays **head-based, decided once per page load** — never per metric, which would desynchronize LCP/INP/CLS for the same load — and a p75 over the 7-day window keeps ample n at that rate. The collector stays account-free either way; that invariant is the consent posture, not a tuning knob. (7d's other half, the `viewport_class` dimension, is already on the beacon — see above.) |
| **Session-replay lite**, consent-gated (Lift 1d) | weekly active members | **>1k WAM** | Revisit only. The default answer stays **no new vendor** (the ADR-922 stance); if one is adopted it gates on the existing `analytics` consent scope and the adoption is recorded as its own ADR |

Below its threshold, each instrument would report noise, and a gate that reports noise is the
thing four ADRs in this repo warn about: it gets muted, and then it reads as coverage.

**Each threshold is also recorded beside the constant it governs, and that adjacency is gated**
([ADR-1263](DECISIONS.md), 2026-09-08). A table a reader has to already know about is not where an
engineer stands when they change one of these numbers, so the number now sits in the comment block
directly above the code, and `pnpm check:backlog` fails if it drifts from the live value or goes
missing:

| Instrument | The constant it is recorded beside |
|---|---|
| Vitals ratchet | `MIN_SAMPLES` in [`lib/analytics/vitals-budgets.ts`](../lib/analytics/vitals-budgets.ts) — the per-cell floor of 5 loads IS the trigger |
| Collector sample rate | `SAMPLE_RATE` in [`lib/analytics/vitals.ts`](../lib/analytics/vitals.ts) — 1 during beta, 0.25 past the threshold, and no third value |
| Session-replay lite | `weeklyActive` on `HealthSummary` in [`lib/dashboard/scores.ts`](../lib/dashboard/scores.ts) — the WAM number that crosses 1k |

**Where the readings stood on 2026-09-08**, measured against the three triggers rather than assumed
(the first re-measurement since the instruments were tabled):

| Instrument | Trigger | Reading | Distance |
|---|---|---|---|
| Vitals ratchet | every budget class scores all three metrics, two weeks running | marketing ✅ and app ✅ clear the 5-load floor in both weeks; **operator** is ⏳ on all three (LCP 3 / INP 2 / CLS 2 this week, 1 / 1 / 0 last) | ⚠️ **one class short** — closer than "no traffic", and the operator class is the one a synthetic visit could move, so read it before assuming |
| Collector sample rate | ~10k page loads / day | 398 measured loads over 7 days, ~57/day | 🔴 0.6% of the threshold |
| Session-replay lite | >1k weekly active members | 5 members with an interaction in the last 7 days | 🔴 0.5% of the threshold |

## Event taxonomy (canonical)

Every key action in the member journey emits a named event. Initial set:

| Event | Emitted when | Key props |
|---|---|---|
| `account.created` | new auth user / profile row | source (oauth/email) |
| `lead.captured` | server-confirmed durable lead saved; stable key deduplicates retries | closed source only |
| `onboarding.induction_completed` ✅ | beta induction finished | hasAvatar, hasIntent |
| `onboarding.vera_opened` ✅ | reached the Vera concierge | — |
| `profile.completed` ✅ | name/handle/avatar set | hasAvatar |
| `circle.joined` ✅ | membership becomes active | circle id |
| `event.rsvp` | RSVP created | event id |
| `event.claimed` | an organizer claimed a posted event from its claim link (GA4 key event `event_claimed`) | none |
| `walkthrough.booked` | the free Frequency walkthrough was booked, one per booking (GA4 key event `walkthrough_booked`) | guest |
| `practice.adopted` ✅ / `practice.verified` ✅ | WAM loop | practice id |
| `qr.referral_activated` | a referred member activates and the referrer is credited | referrer |
| `commerce.checkout_started` | a buyer pressed Buy or Get ticket | kind |
| `commerce.purchase` | a Checkout Session settled paid (webhook) | kind, value, currency, transaction_id |
| `commerce.trial_started` | a Space plan Checkout Session completed with nothing due today (webhook, SCAN-1366) | kind, plan, transaction_id |
| `shop.order_completed` | a commerce_order session settled paid (writer for the shop vertical) | kind, value, currency, transaction_id |
| `space.spotlight_published` | a Space publishes its Spotlight from the console (first-party only) | spaceId |
| `space.website_published` | a Space switches its website on (first-party only) | spaceId |
| `space.campaign_sent` | a Space campaign or block email went out (first-party only) | spaceId, recipientCount |

Not built yet, so not listed (SCAN-1378, 2026-11-28): a tour step pair (shown, done), a post published, the
invite lifecycle and a session start. Each gets a row here in the same change that adds it to the module.

GA4 key events (12-09 cleanup): `sign_up`, `generate_lead`, `purchase`, `event_rsvp`, `event_claimed`,
`walkthrough_booked`. A server mirror joins the visitor's own browser session when the caller passes
`gaIdentity`, so a key event keeps its ad or search source.

(Extends as features land; the taxonomy lives in one module so it's reviewable. The table above is
the prose copy; `lib/analytics/events.ts` is the module, and it is the source of truth when the two
disagree. 2026-09-05, scan two: `qr.referral_activated` had been in the module since the referral
credit shipped and was missing from this table, which is the direction of drift a reader notices
last, because a taxonomy that is short reads as complete.)

## Admin dashboard (Studio)

A dashboard surface in the admin/Studio area, reading first-party aggregates (via SQL
aggregates / `SECURITY DEFINER` RPCs, not raw scans). Panels:
- **New-member activation funnel** ✅ — induction → Vera → first circle → adopt → verify practice
  (`activationFunnel` in `lib/analytics/dashboard.ts`, surfaced on `/admin/engagement`). The ✅ events
  above are now emitted server-side via `track()`, so this funnel reflects real drop-off (ADR-075).
- **WAM & retention** — the North Star + cohort retention.
- **Community health** — circles forming/active, events, posts, invites.
- **Acquisition** — GA4 headline numbers (traffic, top sources) via the GA Data API widget, or a link out.
- **Realtime** — active members now.
- **Experience** ✅ — funnels on `/admin/insights?tab=members`, page speed on `/admin/site-watch` (LIVE-4522): the five journey funnels and the page-speed
  budget table (above). Two panels, each behind its own `<Suspense>`; the tab component lives at
  `app/(main)/admin/insights/experience-tab.tsx`, the reads at `lib/analytics/insights-read.ts`.
  No new menu row: `/admin/insights` is already a rail-bank destination, and this is a tab on it.

There is likely an existing admin/WAM surface to extend rather than build fresh — confirm at
build time.

## GA4 "fully embedded"

- The **dual-emit helper** fires GA4 custom events on the same actions above, so GA's funnels
  and audiences reflect real product behavior, not just page views (GA4 Enhanced Measurement
  already covers SPA route changes — ADR-048).
- **Acquisition in the dashboard:** pull GA's headline metrics through the **GA Data API**
  (service account; this is what the Google Analytics MCP also uses) as a dashboard widget — or,
  simplest, link out to GA. Open decision.

### Durable lead conversion mirror

`recordVerifiedLeadCapture` is called only after the capture RPC returns a durable lead ID. Its server-only `lead.captured` event records the first-party fact and maps to GA4 `generate_lead` only on the first ledger insert. Browser identity is required; missing identity and explicit-null background captures never get a synthetic Google ID. The lead-only mirror rechecks canonical browser consent and the verified account’s analytics choice, excludes actual platform and team staff even during role previews, and withholds on unavailable identity or staff evidence. Google receives only `lead_source` from the closed source catalog, never contact details, the lead ID or private practice context. A declined or unavailable mirror does not remove the already accepted first-party fact. This conversion is prospective; it does not backfill historical Google events.

## Privacy

### Request-backed analytics eligibility

The root layout stays static. Its pure inline bootstrap checks the current browser choice first,
then requests `/api/analytics/policy` with same-origin credentials and no caching. That route
returns only `{allowed: boolean}`, with private/no-store response headers. It checks the verified
session, the real profile's web role, team membership and account consent. View-as identities do
not supply permission; unavailable account evidence denies. A known anonymous visitor can still
use the existing opt-out default outside the prior-consent region.

Google configuration, the global tag function and its external loader appear only after that
positive decision. Closed campaign identifiers are retained; human campaign labels, search terms,
private page names and arbitrary query values are excluded. External referrers retain only their
origin. When Google is disabled for a preview or lacks its measurement ID, the same policy resolver
still supports first-party product events without loading Google.

Client events recheck browser consent and the positive policy flag. Account/staff changes,
withdrawal and cross-tab policy updates invalidate that flag synchronously. A stale in-flight
response cannot restore a revoked decision. The member collector rechecks policy server-side;
request identity, checkout attribution, sign-up and verified-lead mirrors share the same request
policy. A browser/staff suppression cookie can deny permission, never grant it.

Authoritative background business-ledger writes keep their existing semantics. This request policy
does not reinterpret webhook execution as an anonymous browser request; background mirrors and
their existing account-consent and captured-checkout-metadata rules remain separate.

- First-party events are internal product telemetry tied to the member's own account — no
  *additional* cookies, no new consent surface.
- GA4 stays per ADR-048 (anonymized, ad signals off).
- ✅ **The EU/UK consent banner is no longer deferred** ([ADR-1370](DECISIONS.md), OWN-061). It was
  deferred here for most of this doc's life, and the deferral outlived its reason: the gap was not
  the banner, it was that the ONLY consent surface in the product (`<GaConsentGate/>`) lived in the
  authenticated `(main)` layout while the GA4 tag mounts in the ROOT layout, so no anonymous visitor
  ever met one. The design, in one line: `lib/consent/cookie-consent.ts` is the law, and the two
  non-essential writers both ask it first — the GA4 head script, and `proxy.ts` before it writes the
  90-day first-touch cookie (HYG-048).
  - **Opt-IN in the EU/EEA/UK, opt-OUT everywhere else**, keyed off `x-vercel-ip-country` at the
    edge. The `analytics` scope default in `lib/consent/scopes.ts` is UNCHANGED, and so is every
    existing visitor's behaviour outside that region.
  - **`<GaConsentGate/>` is untouched and still runs.** Two layers, ANDed: this one is the browser,
    for a visitor with no profile row; the `analytics` scope stays the account layer.
  - ⚠️ The consent ORDERING is proved at runtime, never by source shape: `lib/consent/cookie-consent.test.ts`
    executes the real head string in a DOM, `proxy-consent.test.ts` runs the real proxy and reads its
    `Set-Cookie` headers. Both arms fail against the pre-OWN-061 tree.

## Dependencies / notes
- Builds on the existing `engagement_events` backbone and the GA4 tag (ADR-048).
- Performance: aggregates / materialized views for the dashboard as volume grows.
- Feeds **Vera's memory** ([AI-VERA.md](AI-VERA.md)) from the same event stream — one source,
  two consumers (dashboard + AI).

## Open decisions
- GA acquisition data **embedded via GA Data API** vs **linked out**.
- Dashboard metric priorities for v1.
- Client-vs-server split for each event (some only exist server-side).
