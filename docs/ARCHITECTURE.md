# Architecture

Engineering overview for `frequency-web`: how the tree is laid out, which module owns what,
and which invariants are enforced by a machine rather than by convention.

**This doc describes the system, never its progress.** Status for open work lives in
[`BUILD-BACKLOG.json`](BUILD-BACKLOG.json) (`pnpm backlog`), the one list (ADR-1043). Companions:
[GLOSSARY.md](GLOSSARY.md) (domain terms), [DATABASE.md](DATABASE.md) (schema),
[DECISIONS.md](DECISIONS.md) (the ADR ledger, which wins over any plan doc).

> **Verified against the tree on 2026-08-17.** Every backticked path, route and cron name below
> is checked by `pnpm check:arch-doc` (`scripts/check-arch-doc.mjs`), which fails when this doc
> names something that does not exist. When the code and this doc disagree, the code wins and
> this doc gets fixed in the same pass.

## Stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | **Next.js 16** (App Router, Turbopack) | Next 16 renamed *Middleware* to *Proxy*. The root `proxy.ts` is correct; do **not** rename it to `middleware.ts`. |
| UI runtime | **React 19**, **TypeScript** strict | `noUnusedLocals` is off, so unused locals/imports are ESLint warnings, not type errors. |
| Data | **Supabase** (Postgres + Auth + Realtime) via `@supabase/ssr` | Four clients — see [Authorization model](#authorization-model-read-this-first). |
| Styling | **Tailwind v4** over the DAWN semantic-token layer (`app/globals.css`) | **No component library** — still no shadcn or Radix in `package.json` (ADR-011). Primitives are hand-written in `components/ui`. |
| Icons | `lucide-react` in client components; `components/ui/icon.tsx` in Server Components | The `<Icon>` primitive renders Iconify sets (lucide + ph + tabler) as inline SVG, zero client JS. See [ICONS.md](ICONS.md) (ADR-505). |
| Rich text | `@tiptap/react` | Editor program: [EDITOR-ARCHITECTURE.md](EDITOR-ARCHITECTURE.md). |
| Money / mail / push | `stripe`, `resend`, `web-push` | |
| Maps / media | `maplibre-gl`, `sharp`, `@resvg/resvg-wasm` | `sharp` reach is budgeted in `postbuild` — see [DEPLOY-SAFETY.md](DEPLOY-SAFETY.md). |
| AI | `@anthropic-ai/sdk` | Voice primer for every generation path: `lib/ai/voice.ts`. |
| Ops | `@sentry/nextjs`, `@upstash/ratelimit` + `@upstash/redis` | |
| Tests | `vitest` (unit) + `@playwright/test` (e2e, a11y, visual) | |
| Hosting | **Vercel**; cron declared in `vercel.json` | Merging to `main` **is a deploy** ([DEPLOY-SAFETY.md](DEPLOY-SAFETY.md), ADR-1003). |

### Domain & canonical URL

Production is served at the apex domain **`frequencylocal.com`** (GoDaddy DNS → Vercel; Supabase
Site URL set to match). Two env vars carry it, and both **fall back to the apex**, so a deploy
that forgets one still advertises the right host:

| Var | Read by | Fallback | Used for |
|---|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | `lib/site.ts` (`SITE_URL`) | `https://frequencylocal.com` | Canonical tags, sitemap, robots, OpenGraph, JSON-LD |
| `NEXT_PUBLIC_APP_URL` | 33 server call sites directly, as `?? 'https://frequencylocal.com'` (measured 2026-08-17) | `https://frequencylocal.com` | Absolute links inside email, ICS feeds, QR targets, auth `redirectTo` |

⚠️ The apex is *inlined* at those call sites rather than read from one helper, so a domain change
is a tree-wide edit, not a config change. Prefer `SITE_URL` from `lib/site.ts` in new code.

## Directory map

Route groups do not appear in the URL. `(main)` is the authenticated shell; everything else is
public or standalone.

| Path | What lives there |
|---|---|
| `app/(main)` | Authenticated app shell — community sub-menu on top, features/admin rail on the side (ADR-057). Feed, `app/(main)/circles`, `app/(main)/events`, `app/(main)/spaces`, `app/(main)/messages`, `app/(main)/practices`, `app/(main)/journeys`, `app/(main)/settings`, … |
| `app/(main)/admin` | Operator consoles. Gated on the **staff** axis (`web_role`), not the community ladder — see [Authorization model](#authorization-model-read-this-first). Menu rows come from the catalog, never from the rail ([MENU-CONTRACT.md](MENU-CONTRACT.md), ADR-553). |
| `app/(marketing)` | Logged-out marketing + SEO article surfaces. |
| `app/(help)` | Public help center, generated from `content/help`. |
| `app/(capture)` | Short no-chrome capture flows (check-in, exchange, intro, unlock). |
| `app/discover` | Public, logged-out SEO/AEO read-only layer. |
| `app/api` | Route handlers: `app/api/cron`, `app/api/webhooks`, `app/api/unsubscribe` (RFC 8058 one-click POST), search, geocode, QR, vitals, observability. |
| `app/unsubscribe` | No-auth unsubscribe landing page (the GET half of RFC 8058). |
| `lib` | Shared modules, one directory per subsystem (`lib/comms`, `lib/core`, `lib/rewards`, `lib/studio`, `lib/queue`, `lib/observability`, …). |
| `components` | UI primitives (`components/ui`), layout chrome (`components/layout`), page templates (`components/templates`). |
| `scripts` | Contract guards (`check-*.mjs`) plus one-off migration/backfill helpers. |
| `supabase/migrations` | SQL migrations — **the** source of truth for schema. |
| `content/help` | Help-center source. |
| `docs` | This documentation. |

## Machine-enforced contracts

Several subsystems that were once "compose it by hand and review carefully" are now single-source
registries with a guard. **Do not hand-roll against any of these** — edit the source they derive
from.

| Contract | Edit here | Spec | Guard |
|---|---|---|---|
| Page layout | `components/templates` + `lib/layout/page-chrome.ts` | [PAGE-FRAMEWORK.md](PAGE-FRAMEWORK.md) | `pnpm check:templates` |
| Creation wizards / edit rails | `lib/studio/entities`, `lib/studio/registry.ts` | [STUDIO.md](STUDIO.md) (ADR-986) | `pnpm check:studio` |
| Admin menu + rail | `lib/admin/modules/registry.ts`, `lib/admin/modules/space-modules.ts` | [MENU-CONTRACT.md](MENU-CONTRACT.md) (ADR-553) | `pnpm check:menu` |
| Page editor / blocks | `lib/page-editor` | [EDITOR-ARCHITECTURE.md](EDITOR-ARCHITECTURE.md) (ADR-974) | `pnpm check:render-path` — an editable page's coded body may only shrink |
| Embeddable elements | `lib/elements/registry.ts` | [EMBEDDABLE-ELEMENTS.md](EMBEDDABLE-ELEMENTS.md) (ADR-792) | `pnpm check:elements` |
| Authorization | every `'use server'` file | [§ below](#authorization-model-read-this-first) (ADR-246) | `pnpm check:authz` |
| Design tokens | `app/globals.css` | [§ Styling](#styling--design-tokens-dawn) | `pnpm check:tokens`, `pnpm check:phantom` |
| The backlog | `docs/BUILD-BACKLOG.json` | ADR-1043 | `pnpm check:backlog`, `pnpm check:one-list` |
| Build artifact size | the fan-out, not the budget | [DEPLOY-SAFETY.md](DEPLOY-SAFETY.md) (ADR-1003) | `postbuild` only — CI never builds |

## Authorization model: READ THIS FIRST

Four Supabase clients, in `lib/supabase`:

| Client | File | Session | RLS |
|---|---|---|---|
| `createClient()` | `lib/supabase/server.ts` | Request-scoped, signed-in user | ✅ enforced |
| `createAdminClient()` | `lib/supabase/admin.ts` | Service role | 🔴 **bypassed** |
| `createClient()` (browser) | `lib/supabase/client.ts` | Browser session | ✅ enforced |
| `createPublicClient()` | `lib/supabase/public.ts` | Cookieless `anon` | ✅ enforced, and stays statically renderable |

`createAdminClient()` is called at roughly **1,350 sites across ~670 files** in `app/` + `lib/`
(measured 2026-08-17), because most mutations read or write rows the caller cannot see under RLS.
**Because it bypasses RLS, authorization MUST be enforced in application code.** Every server
action that uses the admin client is responsible for its own authz check. Do not assume the
database will stop an unauthorized write. It won't.

> **Enforced in CI (ADR-246).** `scripts/check-authz-guards.mjs` (`pnpm check:authz`, in the `ci`
> workflow's guard array) fails the build if a `'use server'` file uses `createAdminClient()`
> without establishing the caller, checking a capability, or verifying a signed token. A genuinely
> public action opts out with `// authz-ok: <reason>` or the script's allowlist. That converts the
> rule above from convention into a gate.
>
> **Input shape (ADR-1420).** Authz is the door; `parseInput` in `lib/validation.ts` is the parse
> at the top of the action. `scripts/check-parse-input.mjs` (`pnpm check:parse-input`) freezes the
> residual `'use server'` files under `app/(main)/admin` that still skip it. A new file fails
> unless it parses or carries `// parse-ok: <reason>` on the export; the baseline only shrinks.

**RLS convergence (ADR-042)** moves own-row and public reads back onto the session client so RLS
enforces them; cross-user aggregate reads stay on the admin client until they get `SECURITY
DEFINER` RPCs plus policy tests. When you add a read, prefer the session client if RLS already
covers it, and reach for the admin client only for cross-user aggregates, cron/webhooks, or
staff-only surfaces. `pnpm check:admin-client` ratchets the set of admin-client files.

### Caller identity

`lib/auth.ts` is the canonical home:

- `getMyProfileId(): Promise<string | null>` — profile id, or null if anon.
- `requireProfileId(): Promise<string>` — profile id, or `redirect()` to `/sign-in` / `/onboarding`.
- `getCallerProfile()` — use when an action makes a **community-role** decision.
- `getRealCallerRole()` / `getRealCallerWebRole()` — the true roles, ignoring any view-as overlay.
- `isPlatformStaff()` — the staff test.

### Two role axes, not one ladder

`lib/core/roles.ts` is the single source of truth (ADR-208, [NAMING.md](NAMING.md) §Roles):

| Axis | Column | Values | Means |
|---|---|---|---|
| Community trust | `profiles.community_role` | `member < crew < host < guide < mentor` (then the deprecated `admin`, `janitor` rungs) | Who leads Circles / Hubs / Nexuses. "host+" refers to **this** axis only. |
| Staff | `profiles.web_role` | `none` \| `admin` \| `janitor` \| `moderator` | Staff (`admin`/`janitor`) may enter admin surfaces and the janitor-only crown jewels. `moderator` is a granted Platform moderator (OWN-054), not staff. Not a ladder you climb. |

⚠️ Two rungs on the community axis are deprecated but **kept in the type and the Postgres enum**
for ordering parity: `crew` (paid standing moved to the `membership_tier` entitlement, migration
`supabase/migrations/20260612060000_retire_crew_role_value.sql`) and `admin`/`janitor` (staff moved
to `web_role`, migration `supabase/migrations/20260613000050_naming_canon_roles_split.sql`). Compare
with `ROLE_HIERARCHY` from `lib/core/roles.ts`; gate staff with the `WebRole` helpers, never with a
community rung.

### Database-side hardening

Two triggers on `profiles` block self-edit from the browser anon client:

- `prevent_role_self_escalation` — blocks `community_role` changes
  (`supabase/migrations/20240205000000_prevent_role_self_escalation.sql`).
- `prevent_economy_self_edit` — blocks `current_season_zaps`, `lifetime_zaps`, `lifetime_gems`,
  `current_season_rank`, `lifetime_rank`, `is_active`, `profile_border`, `profile_flair`,
  `custom_title`, `profile_theme`. Current definition:
  `supabase/migrations/20260702000001_rewards_v3_teardown.sql` (the Rewards Economy v3 rebuild
  dropped the `current_season_gems` and `season_challenges_complete` columns the earlier version
  also guarded).

Both allow the service role through, so legitimate writes via admin server actions work; direct
user `UPDATE`s to these columns are rejected. Execute is revoked from `public`/`anon`/`authenticated`
on every `SECURITY DEFINER` trigger function
(`supabase/migrations/20260926000000_lockdown_secdef_trigger_functions.sql`).

## Server-action error contract

Three conventions coexist deliberately; pick by how the caller consumes the result. The contract
type and helpers live in `lib/action-result.ts`.

1. **`ActionResult<T> = { data: T } | { error: string }`** — for actions invoked imperatively whose
   success/failure the UI must show. Build with `ok(data?)` / `fail(msg)`; discriminate with
   `isError(result)`.
2. **`throw`** — for mutations the client wraps in `try/catch`. Note: in production Next.js
   *redacts* thrown messages to a generic digest; the real text is only in Vercel function logs.
3. **void + `redirect(...)`** — for actions that navigate on completion.

## Cron

**`vercel.json` is the schedule's source of truth**, and every entry maps 1:1 to a route handler
under `app/api/cron`. **48 jobs as of 2026-12-27** (27 as of 2026-08-17; `signup-lead-recovery` joined on 2026-09-08, ADR-1274; `onboarding-throughput` joined on 2026-09-14, LIVE-311; `tag-library` joined on 2026-09-29, LIVE-587; `reconcile-transfers` joined on 2026-09-29, LIVE-622; `storage-backup` joined on 2026-09-30, HYG-144; `event-followups` joined on 2026-10-06, LIVE-802; `embed-posts` joined on 2026-10-06, LIVE-677; `this-week` joined on 2026-10-12, LIVE-806; `space-inbox-verify` joined on 2026-10-13, EMAIL-022; `indexnow` joined on 2026-10-22, LIVE-1137; `discovery-guidance-watch` joined on 2026-10-26, LIVE-1347; `launch-reminders` joined on 2026-10-29, EMAIL-044; `calendar-holds` joined on 2026-10-29, LIVE-1709; `create-space-draft-reminders` joined on 2026-11-03, LIVE-1968; `quiet-reengage` joined on 2026-11-11, LIVE-2265; `connect-resync` joined on 2026-11-17, LIVE-2328; `hunt-outbox` joined on 2026-11-30, FH-031V; `today-digest` joined on 2026-12-01, SCAN-1425; the demo cleanup job left on 2026-12-01 with demo content, LIVE-2636; `calendar-sync` joined on 2026-12-02, SCAN-1473; `outreach-replies` joined on 2026-12-08, EMAIL-108; `site-watch` joined on 2026-12-09, HYG-260; `seo-rank` joined on 2026-12-18, LIVE-4540; `quest-reward-recovery` joined on 2026-12-21; the Sunday digest job left on 2026-12-27 with the retired digest, EMAIL-171), in seven families:
| Family | Example jobs | Cadence |
|---|---|---|
| Delivery + queue | `process-queue`, `this-week` (the Thursday "This week in <region>" calendar built from live public Events, LIVE-806), `nurture`, `conversation-batches`, `space-inbox-verify` (carries a pending Space inbox address to verified on its own, EMAIL-022), `hunt-outbox` (sends the Hunt finish notices, FH-031V; dark until Hunts are on), `outreach-replies` (brings replies and bounces to founder outreach in from the Gmail inboxes, EMAIL-108; dark until OUTREACH_GMAIL_ENABLED) | 2 min → weekly |
| Events | `event-reminders`, `event-occurrences`, `space-follower-event-reminders`, `event-followups` (the guest follow-up the day after a gathering, LIVE-802) | 15 min / hourly / nightly |
| Growth + CRM | `space-campaigns`, `space-drips`, `journey-drips`, `referral-release`, `signup-lead-recovery`, `indexnow` (a daily IndexNow ping of public pages the sitemap shows changed, off until `INDEXNOW_ENABLED`, LIVE-1137), `seo-rank` (the competitor rank check behind the Insights Search tab: collects daily, posts weekly, off until `SEO_RANK_CHECK_ENABLED`, LIVE-4540), `onboarding-throughput` (a nightly reading of accounts stuck behind the admission gate, LIVE-311) | 5–30 min, daily |
| Embeddings | `embed-events`, `embed-posts` (the feed interest signal, LIVE-677), `embed-practices`, `embed-help`, `embed-library`, `embed-room-messages`, `tag-library` (Vera names Loom images nobody named, ahead of `embed-library`, LIVE-587) | nightly / 10–30 min |
| Lifecycle + season | `publish-scheduled`, `season-go-live`, `practice-lifecycle`, `lifecycle-triggers`, `calendar-holds` (releases lapsed Pencil holds, warns with a day left, nudges a slipped to-do, off until `CALENDAR_HOLDS_ENABLED`, LIVE-1709), `calendar-sync` (the hourly Google Calendar sync of every connected Space, off until `CALENDAR_SYNC_CRON_ENABLED`, SCAN-1473), `quest-reward-recovery` (every 30 min, finishes the rewards of a recorded Quest completion whose request stopped before they were paid) | 5 min → nightly |
| Money + retention | `billing-renewals`, `enforce-retention`, `refresh-traits`, `reconcile-transfers` (retries the seller transfers of a split order, LIVE-622, and the pro rata reversals a split refund still owes, LIVE-623), `storage-backup` (copies new Storage files to Cloudflare R2, HYG-144), `connect-resync` (re-reads every Stripe connected account daily and mirrors its payout flags, LIVE-2328) | nightly / 30 min |
| AI (Vera) | `vera-owner-brief`, `journey-prompt`, `summarize-vera-memory`, `discovery-guidance-watch` (fixed official public pages; hash changes require human review, no content or policy edits, LIVE-1347) | daily (`journey-prompt` fires hourly and sends each member once, at their local morning); guidance watch weekly |

Every handler is wrapped twice, and both wrappers are contract-checked:

1. **Authorization** — `rejectUnauthorizedCron(req)` from `lib/cron-auth.ts`, which is
   **fail-closed**: a missing `CRON_SECRET` in production rejects every request. (Vercel Cron sends
   `Authorization: Bearer <CRON_SECRET>`.) Dev allows an unset secret for local runs.
2. **Heartbeat** — `withCronHeartbeat(...)` from `lib/observability/cron-heartbeat.ts` pings a
   dead-man's-switch monitor on success and reports failures to Sentry, then re-throws. It is a safe
   no-op when unconfigured. `scripts/cron-freshness.mjs` (`pnpm check:cron-freshness`) asserts the
   wiring half strictly and reports the deployment half as *not established* rather than guessing;
   it runs weekly in `.github/workflows/maintenance.yml`, deliberately **not** in `ci.yml`
   (ADR-970). Contract: [OBSERVABILITY-BASELINES.md](OBSERVABILITY-BASELINES.md) §4a.

> ⚠️ **The Rewards Economy v2 crons are gone.** `coop-pulse` and `practice-streaks` (ADR-219) were
> deleted with the **Rewards Economy v3** rebuild (ADR-305), which retired Co-op Pulse, Carrier
> Wave, Co-op Synchrony and the Practice Shelf and dropped their tables in
> `supabase/migrations/20260702000001_rewards_v3_teardown.sql`. **No cron replaced them** — v3 pays
> out inline from the classifier on the event that earned it. Spec:
> [REWARDS-ECONOMY.md](REWARDS-ECONOMY.md).

## Notifications, email, push

- **The gate:** every outbound message passes one decision — `resolveSendGate` /
  `evaluateSendGate` in `lib/comms/send-gate.ts` (ADR-169), which folds together notification
  preferences, the consent ledger (`lib/consent/consent.ts`) and the suppression list
  (`lib/suppression.ts`). Use it rather than checking the three by hand.
- **Preferences:** `lib/notification-preferences.ts` holds the per-category bits; the ONE seam every send site asks is `resolveSendGate` in `lib/comms/` (consent + suppression + subject mutes + the bit), never `shouldSend` directly (`lib/comms/send-gate-seam.test.ts` pins that, 2026-09-04).
  Channels: `email` / `inapp` / `push`. Categories: `dispatches`, `events`, `mentions`,
  `lifecycle`, `comments`, `practice` (plus consent-governed `marketing`, which is *not* a
  preference category). Each category also carries a frequency: `realtime` / `daily_digest` /
  `weekly_digest`. Missing row = defaults (email + in-app on, push off).
- **Email:** `lib/email.ts` (Resend). Bulk email injects `List-Unsubscribe` headers and a
  `buildUnsubscribeUrl` link (HMAC tokens, `lib/unsubscribe-tokens.ts`, `UNSUBSCRIBE_SECRET`).
- **Web push:** `lib/push.ts` → `sendPushToProfile(...)` (web-push + VAPID keys; prunes dead
  subscriptions). Service worker at `public/sw.js`, which also serves `public/offline.html` when a page
  load finds no network and never caches a page or an API response (ADR-1638).

## Key lib modules

| Module | Responsibility |
|---|---|
| `lib/auth.ts` | Caller identity helpers (see above) |
| `lib/core/roles.ts` | The two role axes and their comparisons |
| `lib/action-result.ts` | Server-action result contract |
| `lib/cron-auth.ts` | Fail-closed cron authorization |
| `lib/observability/cron-heartbeat.ts` | Cron dead-man's-switch wrapper |
| `lib/supabase/server.ts`, `lib/supabase/admin.ts`, `lib/supabase/client.ts`, `lib/supabase/public.ts` | Supabase clients, typed with the generated `Database` |
| `lib/database.types.ts` | Generated DB types. Regenerate with `npx supabase gen types typescript --linked > lib/database.types.ts` |
| `lib/comms/send-gate.ts` | The one outbound send decision |
| `lib/notification-preferences.ts` | `shouldSend` + per-category frequency |
| `lib/email.ts`, `lib/push.ts` | Send channels |
| `lib/queue/outbox.ts` | Durable job queue drained by `process-queue` |
| `lib/rewards`, `lib/economy`, `lib/season-ranks.ts`, `lib/achievements.ts` | Rewards Economy v3 (ADR-305) |
| `lib/event-recurrence.ts` | Materialised recurring-event occurrences |
| `lib/ops/money.ts`, `lib/ops/money-core.ts` | The staff money view at `/admin/money` (LIVE-3740): what Frequency itself earns, who pays, who stopped. `money-core.ts` is the pure math; `money.ts` reads our tables and Stripe and says which wins. `loadMoneySummary()` is the small read a dashboard card or the goals page takes. See [RUNBOOKS.md](RUNBOOKS.md#money-view) |
| `lib/discover.ts`, `lib/jsonld.ts`, `lib/site.ts` | Public SEO/AEO layer |
| `lib/studio` | Entity manifests + the wizard kernel ([STUDIO.md](STUDIO.md)) |
| `lib/ai/voice.ts` | The voice primer injected into every AI generation path |
| `lib/ops/host-health.ts`, `lib/ops/host-health-core.ts` | Host health for `/admin/hosts` (LIVE-3742): one row per host and the count of outside hosts with weekly RSVPs against the goal of 20. The core file is pure and holds every rule (who hosts an event, what is Frequency's own, what counts as an RSVP, `WEEKLY_RULE`); the other file only reads, with the service role, and returns `available: false` with null numbers when a needed table cannot be read. `loadHostHealthSummary()` is the small shape for a dashboard card |
| `lib/ops/goals.ts`, `lib/ops/goals-core.ts` | The six year-one outcomes for `/admin/goals` (LIVE-3741). The core file is pure and holds every rule: the default targets, the zod schema for what is stored, the year-one clock, the straight-line pace and `buildGoals`. The other file reads Money, Host health and one `platform_settings` row (`ops_goals`: the start date, target overrides and the three goals entered by hand), and writes that row for the gated, audited server action (`ops.goals.update`). A source that does not answer leaves its goal with a null value, never a zero. `GRANTS_SOURCE` in `goals.ts` is plugged into `loadGrantsSummary()` (LIVE-3745), so the grant goal reads the grants pipeline and only its fiscal sponsor line is set by hand. `loadGoalsSummary()` is the small shape for a dashboard card. No migration |
| `lib/ops/check-in.ts`, `lib/ops/check-in-core.ts` | The weekly check-in for `/admin/check-in` (LIVE-3743): the meeting the COO and the Janitor hold every week. The core file is pure: the week (Monday to Sunday, home time zone, named by its Monday), `buildAgenda()` (an item only when its rule fires, each with a sentence, the number, a link and a weight; an area that could not be read is `unavailable`; `goals?` is an optional slot for `/admin/goals`), the form cleaning (`cleanList`, `planItemChanges`) and the headline snapshot. The other file reads each area through the loader its own page uses (`loadMoney`, `loadHostHealth`, `readSiteWatch`, `loadTeamBoard`) and holds the one write, `saveCheckIn()`, which freezes the week's headline numbers and writes an `ops.checkin.save` audit line. Storage is `ops_checkins` and `ops_checkin_items` (service role only); a missing table is `storage: 'off'`, so the agenda renders before the migration is applied. `loadCheckInSummary()` is the small shape for a dashboard card |
| `lib/ops/budget.ts`, `lib/ops/budget-core.ts` | Budget and spend for `/admin/budget` (LIVE-3744): the month by category against a limit, with six months of history. The core file is pure: the eight categories (`CATEGORIES`; AI and Ads are live, the rest by hand), `buildBudget()` (per category spent, limit, left, percent, over and a mode of live, by hand, not entered or not available; nothing entered is null, never zero), the projection from the live categories' daily rate, `needsBoth()` for an entry above the agreed spending limit, and the zod schemas for the forms. The other file reads AI from `ai_usage` (paged), Ads through `readAdCostByDay()` in `lib/site-watch/google.ts`, the limits from one `platform_settings` row (`ops_budget`), the by-hand amounts and one-off entries from `ops_budget_months` and `ops_budget_entries` (service role only; a missing table is `storage: 'off'`, so the page renders before the migration is applied), and net revenue from `loadMoneySummary()`. It holds the four writes behind the gated, audited server actions (`ops.budget.*`). `loadBudgetSummary()` is the small shape for a dashboard card |
| `lib/ops/grants.ts`, `lib/ops/grants-core.ts` | Grants and sponsors for `/admin/grants` (LIVE-3745), the pipeline behind year-one goal 4. A grant or a sponsorship is a Deal: a `crm_deals` row on Frequency's own Space whose lane (`source`) is `grant` or `sponsorship`, both registered in `PIPELINE_LANES` (`lib/crm/stage-templates.ts`). The Deal holds the name, the amount asked for (`value`, dollars), the deadline (`expected_close_date`) and open, won or lost; adds and edits go through `createDeal`, `updateDeal` and `moveDeal` in `app/(main)/admin/crm/actions.ts`, never a second write. `ops_grant_details` (one row per Deal, service role only) holds what a Deal has no column for: the lane's own stage, funder, amount awarded, decision date, report dates, restricted or not, the applying entity, document links. The core file is pure: `GRANT_STAGES` (each stage is open, won or lost), `effectiveStage` (the Deal's status wins over a stored stage that no longer fits), `buildGrantRows`, `buildDeadlines`, `summarizeGrants` and the form schema. The other file reads, with the service role, and holds the one details write; a missing details table is `details: 'off'` and each Deal still shows by its status, and unreadable Deals are `available: false` with null numbers. Won is counted over year one once `ops_goals` has a start date, else all time. `loadGrantsSummary()` is the small shape for a dashboard card and the source of the grant goal |
| `lib/ops/decisions.ts`, `lib/ops/vendors.ts`, `lib/ops/support-times.ts` (each with a `-core.ts`), `lib/ops/people.ts` | Three small COO tools (LIVE-3746). **Decisions** (`/admin/decisions`): the log of what was decided at which of the three levels of the COO role (`DECISION_LEVELS`). The core file holds the form schema (a level 2 decision cannot be marked decided with one name), `aboveAgreedLimit()` (a level 1 amount above the agreed spending limit, read through `readBudgetSettings()`, is a level 2 decision) and `buildDecisions()`. There is no delete: `reverseDecision()` writes only the status and the three reversal columns. **Vendors and access** (`/admin/vendors`): every outside service, its owner, who can get in, cost and renewal. The core file holds `looksLikeSecret()` (the form refuses a pasted password, token or key; the register stores how people sign in, never a secret), `buildVendors()` (fewer than two people with access, renewals in 30 days, not reviewed in 90 days, a person who left the Team and still has access) and `USUAL_VENDORS`, each row carrying the file and text that prove this codebase uses the service (a test reads them). **Support response times** (the block on `/admin/support`): first reply is derived from the earliest public staff message in `support_ticket_messages`, so no column was added; `FIRST_REPLY_TARGET_HOURS` is 24. `people.ts` reads who is on the Team today for both registers and adds no service-role importer. Storage for the first two is `ops_decisions` and `ops_vendors` (service role only); a missing table is `storage: 'off'` and the summaries return null numbers, so both pages render before the migration is applied. `loadDecisionsSummary()`, `loadVendorsSummary()` and `loadSupportTimesSummary()` are the small shapes for dashboard cards |
| `lib/ops/request-now.ts` | One clock and one read per request for the `lib/ops` loaders (LIVE-3747). A role dashboard renders several cards at once and most of them stand on the same money read, which calls Stripe. Every loader defaults its `now` to `requestNow()` (one instant per request, React `cache()`), and Money, Goals and Grants are wrapped in `perRequest()`, which runs a loader once per instant. Host health was already cached. Nothing is shared between two requests, and a caller that passes its own `now` (a test, a save) reads fresh. The weekly check-in's agenda also reads `loadGoalsSummary()` now: its Goals area flags the goals that are behind their pace (`goalsAgendaIn()` in `check-in-core.ts`) |
| `lib/fifth-seat/` | The Fifth Seat reservation (LIVE-4599 to LIVE-4606): a free place in line, one per person, no money. `core.ts` is pure and holds every rule (one seat per person, the inviter written once and never the holder, who counts toward a test, who the closed page answers, `RESERVE_TEST_TARGET`, `COUNTER_FLOOR`). `reservations.ts` is the only file that reads or writes `fifth_seats` and `fifth_seat_events` (service role only; the log is append only), through the two database functions `fifth_seat_reserve` and `fifth_seat_release`, which save a seat and its log line in one transaction and stamp the line under the seat's row. Its long reads page by where the last page ended and refuse to return a part. `reserve-flow.ts` is what `/fifth-seat` loads and what its two buttons do; it resolves the caller from the session and takes only the `by` code from a browser. `switch.ts` reads `FIFTH_SEAT_RESERVE_OPEN`: off, the page is a real 404 for everyone except staff, a staff member's guest and a person with a seat on record. `invite.ts` turns a seat id into the code on a personal link and back; a link earns nobody anything and sets no referral cookie. `reservation-email.ts` (the words, pure) and `notify.ts` (one email per person, once, through the outbox). `counter.ts` is the public count, shown from `COUNTER_FLOOR` real people up, and the holder's own list of who arrived on their link. `tally.ts` is the pure math of `/admin/fifth-seat`. `cutoff.ts` is the read at a cut-off day: a replay of the log up to the end of that Pacific day, and the frozen copy kept in one `platform_settings` row (`fifth_seat_reads`), saved only on top of the save it started from. Every `fifthseat.*` event except the page view is first-party only. See [RUNBOOKS.md](RUNBOOKS.md#fifth-seat-reservations-live-4604) |

## Styling & design tokens (DAWN)

`app/globals.css` is the **single source of truth** for the semantic colour names (DAWN's, which
every design fills). A second design (Frequency, ADR-1737) adds its own token sheets under
`app/themes/`: the generated `app/themes/frequency/core.css` and the hand-kept alias layer
`app/themes/frequency.css`. Raw hex appears *only* in those token files; the rules and the gate
that holds them are [THEME-PROTOCOL §3](THEME-PROTOCOL.md#3-style--the-token-cascade-parentchild-already-shipped). The flow:

1. `:root` (light) and `.dark` define semantic CSS variables (`--color-canvas`, `--color-text`,
   `--color-primary`, `--color-success`, `--color-info`, …).
2. The `@theme inline` block maps those into Tailwind v4 utilities, so components use classes like
   `bg-surface`, `text-muted`, `bg-info-bg text-info`.

Semantic families: surfaces (`canvas` / `surface` / `surface-elevated`), `border`, text (`text` /
`muted` / `subtle`), brand (`primary`, `signal`), states (`success`, `warning`, `danger`, `info`),
and the 10-color `rank-*` spectrum (each with a `-deep` and `-bright` variant).

**Adding a state color** means editing `app/globals.css` in three places (light `:root`, `.dark`,
and `@theme inline`), or the Tailwind utility won't be generated. Tailwind v4 only emits a utility
when its class string appears in scanned source, so `pnpm check:phantom` fails on a class no token
backs. After adding a token, restart the dev server / clear `.next` if the new utility doesn't show
up (the cache can serve a stale stylesheet).

## Local development

```
pnpm dev                 # Turbopack dev server
pnpm exec tsc --noEmit   # type check (a primary correctness gate)
pnpm lint                # eslint
pnpm test                # vitest, run once
pnpm backlog             # the one list, working view
pnpm check:authz         # a single contract guard; see package.json for the full check:* set
```

The safety nets, all run by `.github/workflows/ci.yml` on every PR, in three parallel jobs:

| Job | What it runs | ✅ Required by branch protection |
|---|---|---|
| `lint` | `pnpm lint` | ✅ |
| `test` | `pnpm test` — **~10,050 unit test cases across 809 files** (measured 2026-08-17), including the guards that migrated from the CI array into vitest so they cannot be forgotten (`scripts/guard-wiring.test.ts`, ADR-1011) | ✅ |
| `checks` | `pnpm exec tsc --noEmit` plus every source-only contract guard, aggregated so **all** failures report at once (ADR-962) | ✅ |

Two more gates live off the CI path on purpose:

- **Artifact gates run in `postbuild`, not CI**, because CI never builds — Vercel does.
  `check:build-budget`, `check:og-trace`, `check:cache-budget` and `check:shell-weight` measure the real
  output ([DEPLOY-SAFETY.md](DEPLOY-SAFETY.md), ADR-1003; the last two were promoted from `--warn-only`
  on 2026-08-19).
- **`pnpm test:rls`** (pgTAP RLS/RPC suite) runs via the manual `.github/workflows/db-tests.yml`
  workflow, and `pnpm check:cron-freshness` weekly via `.github/workflows/maintenance.yml`.

Change shared code carefully and keep the suite green.

## Database / migrations

Schema source of truth is `supabase/migrations/`. The CLI is project-local (`npx supabase ...`).
**Schema changes go via the Supabase dashboard / MCP and are mirrored as files in
`supabase/migrations/`; do not run `supabase db push`** until the migration baseline in
[WORKFLOW.md](WORKFLOW.md) ("Scaling to a team") is done — one shared database today. Inspect live
data with `npx supabase db query --linked "<sql>"`.

`pnpm check:migrations` compares the repo's migration set against the applied ledger as a **set,
not a count** — the 2026-08-12 incident was one file missing and one migration unapplied, which a
count reported as equal. See [DATABASE.md](DATABASE.md).
