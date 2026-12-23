# Database

Postgres on Supabase. Schema source of truth is `supabase/migrations/`. Generated
TypeScript types live at `lib/database.types.ts` and are wired onto all Supabase
clients via the `Database` generic. See [ARCHITECTURE.md](ARCHITECTURE.md) for the
RLS / admin-client authorization model and [GLOSSARY.md](GLOSSARY.md) for what
these tables mean.

## Retired relations (verified dropped, 2026-07-27)

The inventory below is historical in places: these tables are named in the domain sections
that follow but **no longer exist**. Verified against the live database, not inferred from
the migrations. Read any mention of them further down as a record of what the mechanic used
to be, never as a description of the current schema.

| Relation | Dropped by |
|---|---|
| `circle_current_transactions`, `circle_awards`, `witnessed_grants`, `practice_streaks` | `20260702000001_rewards_v3_teardown.sql` — the rewards v3 teardown retired every circle-collaborative mechanic (Circle Current, Co-op Pulse, Co-op Synchrony, Carrier Wave) plus the peer-award and practice-shelf layers |
| `circle_topics`, `menu_config`, `listing_saves`, `library_renditions`, `library_usages`, `conversation_room_migration` | `20260925000000_retire_orphaned_tables_and_functions.sql` — the meta-scan orphan retirement (each verified to have 0 code references, 0 incoming FKs, 0 triggers, 0 policy deps before dropping) |

`area_permissions` and `profile_personas` are still live and are described accurately below.

## Table inventory by domain

**Identity & social**
`profiles`, `friendships`, `push_subscriptions`, `notification_preferences`,
`notifications`

**Community hierarchy**
`outposts`, `nexuses`, `nexus_regions`, `hubs`, `circles`, `memberships`,
`invite_links`

**Pillars (game taxonomy)**
`pillars` (Mind / Body / Spirit / Expression, renamed 2026, see docs/NAMING.md; migration
`20260613000010`; **never** called Channels). FKs that point at it keep the column name
`domain_id` for now (`practices.domain_id`, `journey_plan_items.domain_id`,
`journey_plans.domain_id`, …). Those column renames are deferred to Wave 3.

**Channels (topical forum)**
`topical_channels` (FK `pillar_id`, renamed from `domain_id` in the same migration),
`topical_channel_memberships` (the global topical layer, and the only one — the
hierarchy-v2 `channels` / `channel_memberships` pair was dropped, empty, on
2026-09-15, [ADR-1349](DECISIONS.md))

**Content & feed**
`posts`, `post_reactions`, `post_mentions`

**Dispatches (broadcast)**
`dispatches`, `dispatch_comments`, `dispatch_likes`, `dispatch_poll_options`,
`dispatch_poll_votes`

**Messaging**
`conversations`, `conversation_participants`, `messages`, `rooms`, `room_members`,
`room_messages`

**Events**
`events`, `event_rsvps`, `event_tickets`, `event_ticket_types`, `event_embeddings`,
`event_blurb_cache` (ticketing per EVENTS-SYSTEM; embeddings/blurbs power the "For
You" lane; ADR entries 2026-06)

**Moderation & safety**
`reports`, `blocked_users`

> **`blocked_users`** (ADR-036, supersedes ADR-015's "no blocking"): directional
> rows (`blocker_id` to `blocked_id`); `is_blocked_between(a,b)` checks both
> directions and gates DM creation. Blocking also unfriends (`lib/blocking.ts`).
> Account deletion is hard-delete via `auth.admin.deleteUser` (cascades the
> profile + content); see `lib/account.ts` and `/settings/account`.

**Gamification**
`achievements`, `user_achievements`, `streaks`, `challenge_progress`,
`season_challenges` (+ `is_active` archive flag, ADR-219), `challenge_qr_codes`,
`season_trophies`, `seasons`, `quests`,
`crew_tasks` (+ `circle_id`/`assigned_to`/`claimed_at`, ADR-205), `crew_completions`,
`gem_config`, `gem_transactions`, `zap_config`, `zap_transactions`, `store_items`
(+ `season_id`/`expires_at`, ADR-219), `store_redemptions`,
`reward_grants` (idempotent claim-then-pay, ADR-168/200),
`practice_streaks` (per-practice consistency + depth cache, ADR-219),
`witnessed_grants` (peer-granted awards, UNIQUE (season, award, granter), ADR-219),
`circle_awards` (circle-level awards: Circle Current banner, Co-op Synchrony, ADR-219).
Profiles gained `amplitude` (lifetime XP, accrued only by `after_zap_transaction()`);
practices gained `weight_class` (the per-log payout FALLBACK; `reward_zaps` is the explicit
per-log value when set, cadence-based in the Quest library, ADR-303) and `duration_min`
(typical session length in minutes); nodes gained `city` (admin-entered, for the long-range award).

**Circle Current & circle challenges (collaborative)**
`circle_current_transactions` (append-only ledger; trigger owns `circles.season_current`,
renamed from `circle_field_transactions` / `circles.current_season_field`, migration
`20260613000040`), `circle_challenge_adoptions` (a circle adopts a global challenge together,
ADR-201)

> **`quests`** (ADR-152, Phase B1) is the **Quest** (season-instance) container: canon
> hierarchy **Quest → Journey → Practice** ([NAMING.md](NAMING.md); "Seasonal Quest" is retired
> phrasing, a `quests` row simply **is** the season). A `quests` row is a season's official,
> free collection of Journeys (`season` = `season_number`, null = evergreen). Official Journeys
> nest under it via **`journey_plans.quest_id`** (+ `official` flag); a NULL `quest_id` is a
> member-built Journey in the open library. Public read; service-role writes. The B1 migration
> seeds the active season's Quest + one official Journey per Pillar (≤3 of that Pillar's practices
> each). **Everything is free** (ADR-150/152).
>
> The **legacy action-chain engine** (dropped, ADR-152)
> is **fully retired AND dropped** (ADR-152 Phase B3, migration `20260609104000`, applied
> 2026-06): the tables and the `quest_outcomes()` RPC no longer exist; `/admin/quests` is the
> Journey-Library manager. The mechanic lives on in `season_challenges`/achievements.

> **Journey intensity + completion (ADR-197 to 200).** `practice_tiers` holds the three depths
> (`tier ∈ initiate|adept|master`, renamed 2026, see docs/NAMING.md; migration `20260613000020`)
> per practice (RLS: as visible as the practice); tier *selection* lives on
> `journey_plan_items.default_tier`, `circles.default_intensity_tier` (Host-set), and
> `journey_plan_adoptions.tier_override` (member), resolved member→circle→item→`adept`
> (the middle-tier default; was `current`).
> `journey_plans` gains `status` (review), `page_config` (JSONB widget layout),
> `min_practices_per_day`, `target_weeks`, `season_locked`, `completion_gems`. Completion is
> **derived** from `practice_logs` against the season's fixed 91-day / 13-week buckets
> (`lib/journey-arc.ts`); no progress table; bonuses (Full Day / Weekly Rhythm / completion) fire
> once via `reward_grants` (`lib/journey-grants.ts`). Full spec: [JOURNEYS.md](JOURNEYS.md).

> **`seasons`** gives seasons a first-class identity (`season_number`, `name`,
> `theme`, `starts_at`/`ends_at`, `status`; one `active` at a time). `reset_season()`
> reads the active season for trophy numbering, then closes it and opens the next.
> `lib/seasons.ts` (`getCurrentSeason`, `endSeasonNow`); admin control on
> `/admin/gamification` (janitor-gated). The `season-go-live` cron runs the rollover itself
> (SCAN-1392): when a `scheduled` season is due and the Live one has passed its `ends_at` and is
> the previous number, it calls `reset_season()` (whose next-number insert then conflicts and does
> nothing), promotes the scheduled row, archives the old season's Quest (its official Journeys keep
> a 7-day completion grace) and opens the new season's `scheduled` Quest.

> **`gem_config` / `zap_config`** are the tunable reward economy: `action_type` to
> amount, read by `awardGems` / `awardZapsForAction` (gems also enforce `daily_cap`
> via `gem_transactions`; zap caps are enforced upstream at `engagement_events`
> idempotency). Code holds fallback defaults so a missing row never breaks a grant.

> **`gem_transactions` / `zap_transactions`** are the twin ledgers, one row per
> grant, and the single source of the "how you earned" Vault log
> (`/crew/store/ledger`, `lib/economy/ledger.ts`). Each has an `AFTER INSERT`
> trigger that is the **only** place profile totals move: `after_gem_transaction`
> bumps `current_season_gems`/`lifetime_gems`; `after_zap_transaction` bumps
> `current_season_zaps`/`lifetime_zaps` **and** advances `current_season_rank`
> (auto up to Conduit; Luminary stays a manual promotion). `awardZaps` /
> `awardGems` only ever insert a ledger row, never write the profile directly
> (ADR-139). Crew-task completions route through the zap ledger too (the
> `after_crew_completion` trigger appends a row instead of touching the profile).

**Local Marketplace (vertical 5)**
`market_listings`

> **`market_listings`** (ADR-148): Foundation, **no-fee, no-payment** local exchange:
> `kind` (offer/free/lend/request), free-text `price_note` (no processing), geo
> (neighborhood/city/lat/lng) + optional `circle_id` locality anchor, `status`
> (active/claimed/closed), `is_demo`. RLS: public read active, author manages own.
> `lib/marketplace.ts` (admin handle + app-code authz); `/market`. Contact hands off to
> the seller's profile/DMs, no in-app payment.

> **`density_by_city()` RPC** (ADR-151): the Density / demand read-model. A
> deterministic, `service_role`-only aggregate (security definer) joining circles +
> capacity, members-in-circles, residents (+ 30-day arrivals), and active listings per
> normalized city. `lib/analytics/density.ts` scores each city into a 0 to 100 Lab-readiness
> (🌱 Seed → ⏳ Growing → ✅ Ready, + ⚠️ capacity-crunch); surfaced at `/admin/expansion`.

**Journeys**
`journey_plans`, `journey_plan_items`, `journey_plan_adoptions`, `practice_tiers`
(Initiate/Adept/Master, ADR-197/198, rename migration `20260613000020`; spec in JOURNEYS.md).
`journey_plans.space_tier_id` (LIVE-427, ADR-1476) is the optional enrol gate onto one
`space_membership_tiers` row. Apply `20270345006600` after merge.

**Practices (North Star)**
`practices`, `circle_practices`, `member_practices`, `practice_logs`,
`practice_tags`, `practice_tag_defs`, `practice_subcategories`, `circle_topics`

> A **practice** is what a member does. A host sets a circle's current practice
> (`circle_practices`, one active per circle) or a member adopts their own
> (`member_practices`); logging it (`practice_logs`, unique per member+practice+day)
> emits `practice.verified` (the WAM North-Star event) + zaps + a weekly attendance
> streak tick + the **daily practice streak** via `lib/practices.ts` (`logPractice`).
> The daily streak is derived from `practice_logs` and owns
> `profiles.current_streak` / `longest_streak`; its freeze tokens + milestone-payout
> bookkeeping live in `profiles.meta.practiceStreak` (no new table, ADR-145,
> `lib/practice-streak.ts`).

> **Practice column additions (Movement timer + un-log; ADR-345/346).** Three additive columns:
> - `practices.timer_kind` (`practice_timer_kind` enum `none | mindless | movement`, default `mindless`, NOT NULL; migration `20260718000000`): the authoritative discriminator for which timer a practice opens (none = one-tap Log it, mindless = the On Air sit/breathe, movement = the Movement timer). It **supersedes** the binary `uses_timer`, which is now a GENERATED STORED mirror `= (timer_kind <> 'none')`, kept so existing readers (`lib/practices.ts`, the `completeSession` timer-proof, the `practices_ranked` view) are untouched and the two can never drift. Seeded `true -> mindless` / `false -> none`. `duration_min` seeds the timer.
> - `practices.movement_config` (jsonb, nullable; migration `20260718000000`): the Movement mode + tuning when `timer_kind = 'movement'` (`{ mode: walk|yoga|play|workout, plus walkMinutes / walkIntervalMin / yogaKind / workoutKind / workSec / restSec / rounds }`, mirroring `lib/movement.ts` `MovementConfig`); NULL otherwise.
> - `practice_logs.zaps_awarded` (integer, nullable; migration `20260717000000`): the exact base Zaps a log awarded at log time, stored by `logPractice` so the today-only un-log (`unlogPractice`) can debit the grant EXACTLY via a compensating `zap_transactions` row, since the live amount can drift between log and un-log. NULL on pre-feature rows (treated as 0, never over-debits).
>
> `practices_ranked` was recreated (migration `20260718000000`) to read the GENERATED `uses_timer` transparently; it does NOT expose `timer_kind` / `movement_config` (the library does not need them; the editor + timer routing read those from the `practices` table). All three columns are reached through the untyped admin handle until `lib/database.types.ts` is regenerated (ADR-246).

> **`practice_sessions.mode` CHECK widened (migration `20260722000000`; constraint-vs-code drift fix).** `practice_sessions` records timed-practice HISTORY (airtime / depth; the economy itself runs through `practice_logs` + `logPractice`, see "On Air" in [ON-AIR.md](ON-AIR.md)). `completeSession` writes `mode` as a Be Still `SessionMode` (`timer | breath | journal | stillness | ritual | log`) or as `movement:<walk|run|yoga|strength|stretch|play>` for a Get Moving sit, but the old CHECK allowed only `('timer','breath','log')`. Because the session insert is best-effort ("errors never block the log"), every `journal` / `stillness` / `ritual` and EVERY movement sit was SILENTLY rejected: Zaps + streak still ran, but the session history row was lost. The migration widens the constraint to `mode in ('timer','breath','journal','stillness','ritual','log') OR mode like 'movement:%'`, so history records correctly (the `movement:%` pattern is future-proof for new Get Moving sub-modes). Matters more after the timer merge (ADR-360) unified everything under one Mindless door. No schema decision beyond aligning the constraint with the code it always intended to allow, so no new ADR; the rationale lives in the migration header.

**RPCs / views (public read layer)**
`get_my_role`, `public_circles`, `public_circle_by_id`, `public_events`,
`public_event_by_slug`, `public_posts`, `search_handles_public`

**Entry Points & distribution (lead funnels)**
`qr_codes` (+ entry-point columns `template_id`, `flyer`, `campaign_id`), `qr_scans`
(+ `variant_key`), `entry_campaigns`, `entry_point_variants`,
`entry_point_conversions`, `entry_template_settings`, `nurture_sequences`,
`nurture_steps`, `nurture_enrollments`

> **Entry Points** (ADR-126; full spec `docs/ENTRY-POINTS.md`) is the distribution
> layer: an entry point is a `qr_codes` row with `template_id` set (`purpose` NULL, so
> the unique `(owner, purpose)` index doesn't cap them) carrying `flyer` slot content,
> optionally grouped under an `entry_campaigns` row. Scans log to `qr_scans`
> (`record_qr_scan` RPC, now with `p_variant`); owner credit on signup rides the
> `fq_ref` cookie → `profiles.referred_by_profile_id`.
> **Nurture** (ADR-131): `nurture_sequences` (one per persona) → `nurture_steps`
> (timed emails) → `nurture_enrollments` (a contact's cursor; cron `/api/cron/nurture`).
> **A/B** (ADR-136): `entry_point_variants` (weighted destinations) + `qr_scans.variant_key`
> + `entry_point_conversions` (per-variant signups via the `fq_var` cookie).
> **Template curation** (ADR-126 Phase 2b): `entry_template_settings` (a missing row ⇒
> the code-registry template is enabled). These tables are **service-role only** (no
> client RLS policies), like `contacts` / `qr_codes`.

**Partners & captures (in-person earning)**
`partners`, `partner_offers`, `partner_redemptions`, `nodes`, `captures`. A loyalty-card claim is `claim_loyalty_reward` (SCAN-841, ADR-1766): service-role, advisory-locked per (member, card), so two taps cannot both insert.

**Engagement & intelligence (PI.1 to PI.5)**
`engagement_events` (semantic), `interaction_events` (wide firehose, 90-day purge),
`member_traits`, `member_tags`, `segments`, `ai_usage`, `ai_help_queries`,
`ai_member_context`, `vera_config`, `consent_records`, `agent_actions`,
`studio_site_changes` (audited one-click site actions, ADR-167)

**Support & onboarding**
`support_tickets`, `support_ticket_messages`, `help_chunks` (help-RAG index),
`welcomes`, `introductions`, `training_paths` (role training, ADR-157), `tips`

**Money & platform plumbing**
`stripe_webhook_events` (replay/idempotency claim), `connection_settings` (ADR-186),
`admin_audit_log` (crown-jewel action log), `platform_flags`, `platform_flag_events`,
`area_permissions`, `page_content` (operator-editable headers/SEO/hero/CTA,
ADR-180/206; `body` intro copy since migration `20270345002700`, ADR-1284, inherited down the
route tree by the copy cascade with the reserved site row `'*'` set from `/admin/page-layout/copy`),
`pages` + `pillars` + `sequence_overrides` (page editor), `team_members`,
`email_events`, `email_suppressions`, `notification_queue` (durable outbox),
`profile_personas` (partner hats, P3.1), `conversation_room_migration`,
`pricing_settings` + `pricing_feature_gates` (pricing P1, ADR-362),
`pricing_stripe_prices` (pricing P2, ADR-363),
`supporter_contributions` (PWYW Supporter-badge contribution ledger, pricing Phase C, ADR-495)

> **Supporter contributions (ADR-495; migration `20261005000000_supporter_contributions.sql`).
> DORMANT while `billing_live` is OFF.** The ledger behind the Crew "Supporter" PWYW badge
> (`profiles.is_supporter`), mirroring the `tips` posture. Each row is one real-money CONTRIBUTION —
> a ONE-TIME direct-platform Stripe charge (`mode:'payment'`, not a Connect destination charge), so the
> full amount is the Foundation's revenue, booked as a `donation` on the entity-partitioned ledger
> (`financial_transactions`). Columns: `id`, `profile_id` (FK `profiles`, `on delete set null` so the
> Foundation record survives account deletion), `amount_cents (> 0)`, `currency`, `status`
> (`pending`/`succeeded`/`failed`), `stripe_checkout_session_id` (UNIQUE where not null — the idempotency
> key for the `pending -> succeeded` flip), `stripe_payment_intent_id`, `created_at`, `succeeded_at`.
> RLS: a member reads only their own contributions; ALL writes go through the service role (the checkout
> creator inserts `pending`; the Stripe webhook + success-page confirm flip to `succeeded`). Not yet in
> `lib/database.types.ts`; reached untyped (ADR-246). Written by `lib/billing/supporter.ts`.

> **Pricing foundation (ADR-362, [docs/PRICING.md](PRICING.md); migration
> `20260723010000_pricing_foundation.sql`). EVERYTHING SHIPS OFF — nothing charges in P1.**
> The entitlements + admin-config layer for the launch pricing model, built on the THREE
> INDEPENDENT FLAGS (billing_tier · community_role · gamification_access). Additive + idempotent;
> operator-config tables are service-role / admin-gated (RLS on, no client write policy), mirroring
> `platform_settings` / `page_chrome_overrides`. Not yet in `lib/database.types.ts`; the readers
> (`lib/pricing/*`) reach them untyped (ADR-246) and FAIL-SAFE to the seeded code defaults.
> - **`profiles` additions** (the personal pricing bits — NOT a new tier column; `membership_tier`
>   stays the `billing_tier`): `gamification_access_override text CHECK (earn_only|full)` (nullable
>   = derive from tier — the THIRD flag's switch), `is_founding_member boolean default false`,
>   `locked_price_id text` (founder price-lock reference, honored at checkout in P2).
> - **`pricing_settings`** (`key text PK, value jsonb, updated_at, updated_by`): the editable VALUES
>   (tier/plan prices in cents, take-rate bps per plan, Vera free daily cap, trial days, annual
>   discount), seeded from the launch spec. Read via `lib/pricing/settings.ts` (`getPricingValues`,
>   fail-safe to `PRICING_DEFAULTS`).
> - **`pricing_feature_gates`** (`feature text PK, min_entitlement text, enabled boolean default
>   true, updated_at, updated_by`): the §4/§5 feature→entitlement map as DATA. A row OVERRIDES the
>   code default in `lib/pricing/gates.ts` (merged like `page_chrome_overrides`); `featureAllowed`
>   is fail-safe to the code map.
> - **Flags** (reuse `platform_flags`, audited in `platform_flag_events`): master `billing_live`
>   (default **OFF** — the live gate is `billingLive()` = `billingEnabled()` env keys AND this flag,
>   so OFF even with keys), per-tier/plan `*_enabled` (all OFF), and per-role `gamification_full_*`
>   (member OFF, crew ON to match today's derive-from-tier default). `gamification_full_supporter`
>   was seeded here too; it left the code on 2026-08-24 with the Supporter tier (ADR-1106). HYG-078 /
>   ADR-1442 stops the seed and deletes the row on greenfield replay. Production: `execute_sql`
>   `delete from public.platform_flags where key = 'gamification_full_supporter'` (no ledger row).

> **Pricing P2 — Stripe products/prices + subscriptions (ADR-363, [docs/PRICING.md](PRICING.md);
> migration `20260723020000_pricing_stripe.sql`). STILL SHIPS OFF — no charge / no live Stripe call
> unless env keys + `billing_live` + the per-tier switch are all on.** Additive + idempotent; the new
> map table is service-role / admin-gated (RLS on, no client write policy). Not yet in
> `lib/database.types.ts`; the readers/writers reach them untyped (ADR-246) and FAIL-SAFE.
> - **`pricing_stripe_prices`** (`key text PK`, `stripe_product_id text`, `stripe_price_id text`,
>   `archived boolean default false`, `updated_at`, `updated_by`): the resolved Stripe Product/Price
>   per pricing key (e.g. `crew_monthly`, `practitioner_annual`, `crew_monthly_founder`). Written by
>   `syncPricingProductsToStripe` (`lib/billing/pricing-products.ts`), invoked ONLY from the env-gated
>   `/admin/pricing` "Sync products to Stripe" action. Founder variants stored `archived=true` so they
>   are referenced by `profiles.locked_price_id` but never offered publicly.
> - **`space_membership_tiers` addition**: `stripe_product_id text` (the synced Product for a paid
>   space tier; NULL until billing live).
> - **`space_memberships` additions**: `stripe_subscription_id text`, `payment_status text CHECK
>   (pending|active|past_due|canceled) default 'pending'` (reconciled by the gated `space_membership`
>   webhook; v1 display-only memberships stay `pending`).
> - **`spaces` additions**: `stripe_customer_id text` + `stripe_subscription_id text` (the owner's
>   plan subscription; set by the gated `space_plan` Checkout/webhook → `setSpacePlan`).

> **CRM & marketing** tables (`contacts`, `campaigns`, `automation_rules`, `segments`,
> `member_tags`, `member_traits`, `network_contacts`, `network_contact_notes`,
> `network_contact_tags`, `network_contact_reminders`, `crm_stages`, `crm_deals`,
> `crm_activities`) are specified in `docs/COMMS-CRM-ARCHITECTURE.md` and
> `docs/NETWORK-CRM.md`, the source of truth for that domain; the My Contacts CRM layer
> (the reminders table + `last_contacted_at`) is in [`docs/CRM-STRATEGY.md`](CRM-STRATEGY.md).

> **`signup_leads` — half-finished signups, NOT a mailing list** (ADR-959; migration
> `20270215000000_signup_leads.sql`, additive). One row per person (unique on `lower(email)`) for a
> visitor who started an onboarding funnel, whether or not they finished: `source`
> (`beta_induction` | `feature_funnel`), `step_reached`, `payload jsonb` (the answers so far),
> `attribution jsonb` (first touch, as `lib/attribution/server.ts` resolves it), and
> `converted_profile_id` / `converted_at`, stamped when the induction finalises a profile. It
> carries **no consent column by design** — the follow-up it enables is transactional ("finish
> setting up your account"), and marketing consent stays on `contacts.consent_state` behind the
> `/subscribe` double opt-in. RLS on with **no policy**: anon can write but never read, through
> `capture_signup_lead` / `update_signup_lead` / `mark_signup_lead_converted` (SECURITY DEFINER).
> The capture returns a bare uuid so it cannot be used to test whether an address is registered.
> `recovery_sent_at` (migration `20270345002400`, ADR-1274) is the one column the recovery cron
> writes: `/api/cron/signup-lead-recovery` stamps it with a conditional update BEFORE it enqueues
> the note, so a lead is mailed at most once; NULL means never mailed. The partial index
> `signup_leads_recovery_due_idx` covers exactly the cron's read (unconverted, unmailed, by
> `updated_at`). Note the `set_updated_at` trigger: the stamp itself moves `updated_at`.
> `convert_signup_leads_for_me()` (migration `20270345003300`, authenticated only) is the second
> conversion door, proved by the caller's confirmed `auth.users` address rather than by a claim
> token; the auth callback calls it at every sign-in. Since `20270345008700` (ADR-1537, LIVE-450)
> the call that stamps also spends the lead's `display_name` (else `first_name`) onto
> `profiles.display_name`, but only while the profile is still the signup trigger's mint (the
> `lib/onboarding/identity.ts` test, reconstructed in SQL); a chosen name or handle is never
> overwritten. Apply `20270345008700` after merge.

> **My Contacts CRM · Phase 1** (ADR-361; migration `20260723000000_network_contacts_crm_p1.sql`,
> additive). `network_contact_reminders` is the owner-scoped follow-up table
> (`owner_id, contact_id, due_at, note, done_at, created_at`; partial index on
> `(owner_id, due_at) WHERE done_at IS NULL`; RLS mirrors the `network_contacts` owner
> policies). `network_contacts` gains `last_contacted_at timestamptz` (stamped on a note or a
> completed follow-up) and `'qr_scan'` joins its `source` CHECK set. These power the free
> "reach out" list, sorting, and the Card / QR Scan facet tabs. Source of truth:
> [`docs/CRM-STRATEGY.md`](CRM-STRATEGY.md) P1.

> *(`spatial_ref_sys` is PostGIS's reference table, not ours, no RLS by design.)*

**Entity partition (Foundation ⊕ Labs, ADR-246, migration `20260618000000`)**
`entities` is the two-row legal-entity registry (`foundation` nonprofit / `labs` for-profit),
the partition key for **all money**. `event_tickets.entity_id` tags each ticket's revenue
(defaults to Foundation). `financial_transactions` is the append-only, entity-partitioned
ledger every dollar flow writes to (`revenue_type ∈ dues|donation|commerce|payout|transfer|refund`);
points (gems/zaps) stay separate and entity-blind. `profile_personas.entity_id` is now FK'd to
`entities`. Full rationale: [PLATFORM-VISION](PLATFORM-VISION.md) §1, [BASELINE-ASSESSMENT](BASELINE-ASSESSMENT.md) Phase 2.

**Entity Spaces (tenancy + booking; ADR-320/321/322/325; applied Phase 0-1)**
The `spaces` row is the **tenant**. Entity-spaces Phase 0 adds the tenancy spine: a per-space
membership table, ownership FKs on the core objects, and mode/feature-gating columns on `spaces`.
Full design: [ENTITY-SPACES-SYSTEM.md](ENTITY-SPACES-SYSTEM.md) §4 · build/backlog:
[ENTITY-SPACES-BUILD.md](ENTITY-SPACES-BUILD.md) Phase 0. These migrations are **applied**
(Phase 0-1); the rollout was **expand → dual-write → backfill → contract**
(ENTITY-SPACES-SYSTEM §4.12) so the **root space owns all pre-existing data and behaves exactly
as today**.

| Table | Status | Key columns | Tenancy |
|---|---|---|---|
| `space_members` | applied (ADR-320; `20260711010000`) | `space_id, profile_id, role text CHECK (viewer\|editor\|moderator\|admin), status, invited_by, created_at`; unique `(space_id, profile_id)`; `space_id`-leading index | `space_id` |
| `space_invites` | applied (ADR-320; `20260712000000`; `20270350900000` adds `invited_profile_id` and closes the table to signed-in callers, LIVE-4725) | `space_id, email, role CHECK (viewer\|editor\|moderator\|admin), token (single-use), invited_by, status CHECK (pending\|accepted\|revoked), expires_at, accepted_at`; partial unique `(space_id, lower(email)) WHERE status=pending` (one live invite); service-role RLS. Accepting seats the invitee in `space_members` | `space_id` |
| `space_follows` | applied (`20260712010000`) | `space_id, follower_profile_id, created_at`; unique `(space_id, follower_profile_id)`; service-role RLS. The network-follow ledger behind FollowSpaceButton + the "Following" directory filter | `space_id` |
| `space_availability` | applied (ADR-325; `20260711050000`) | `space_id, weekday 0-6, start_minute/end_minute (local-midnight minutes), slot_minutes, timezone (one IANA tz per Space), created_at` (Practitioner 1:1 booking v1 weekly windows) | `space_id` |
| `space_bookings` | applied (ADR-325; `20260711050000`) | `space_id, member_profile_id, starts_at/ends_at (UTC), status CHECK (confirmed\|cancelled), note`; partial unique `(space_id, starts_at) WHERE status=confirmed` (double-book guard); service-role RLS | `space_id` |
| `space_membership_tiers` | applied (ADR-327; `20260711070000`, `20260723020000`) | `space_id, name, price_cents, interval CHECK (month\|year\|once), benefits jsonb, sort, is_active`, **+ `stripe_product_id` (P2, ADR-363)**; price/interval DISPLAY-ONLY in v1 (no billing); service-role RLS | `space_id` |
| `space_memberships` | applied (ADR-327; `20260711070000`, `20260723020000`) | `space_id, member_profile_id, tier_id, status CHECK (active\|cancelled), started_at`, **+ `stripe_subscription_id` + `payment_status` CHECK (pending\|active\|past_due\|canceled) default pending (P2, ADR-363)**; partial unique `(space_id, member_profile_id) WHERE status=active` (one-active guard); service-role RLS | `space_id` |
| `space_donation_asks` | applied (ADR-342; `20260716000000`) | `space_id, fund_label, description, suggested_amounts_cents jsonb, is_active`; display only, NO charge (no Stripe; real giving is Phase 4); unique `(space_id)` (one ask per Space); service-role RLS | `space_id` |
| `space_programs` | applied (ADR-343; `20260716000100`) | `space_id, name, description, schedule (free text), starts_on/ends_on, capacity (0=no cap), is_published`; NO price column (no payment in v1); partial unique `(space_id)` (one program per Space); service-role RLS | `space_id` |
| `space_enrollments` | applied (ADR-343; `20260716000100`) | `space_id, program_id, member_profile_id, status CHECK (active\|cancelled), enrolled_at`; partial unique `(space_id, member_profile_id) WHERE status=active` (one-active guard); service-role RLS | `space_id` |
| `space_ticket_tiers` | applied (ADR-344; `20260716000200`) | `space_id, name, kind CHECK (free\|rsvp), capacity (nullable, NULL=unlimited), description, sort, is_active`; NO price column (no money in v1; real paid ticketing is Phase 4); service-role RLS | `space_id` |
| `space_ticket_rsvps` | applied (ADR-344; `20260716000200`) | `space_id, tier_id, member_profile_id, status CHECK (going\|cancelled), reserved_at`; partial unique `(tier_id, member_profile_id) WHERE status=going` (one-going guard); service-role RLS | `space_id` |
| `client_notes` | applied (ADR-333; `20260713010000`) | `space_id (NOT NULL), contact_id, author_profile_id, body, created_at, updated_at`; GDPR/CCPA PERSONAL DATA; RLS enabled with NO policies (service-role only via `lib/crm/client-notes.ts`, owner-gated, never cross-space) | `space_id` |

> **Phase 2 per-Space column additions (ADR-332/333/334).** Existing shared tables gained a NULLABLE `space_id` (backfilled to root, interim per ADR-321/331) so a Space owns its own slice without breaking the global tools: `qr_codes` (+ `splash jsonb`, ADR-332), `crm_deals`/`crm_activities`/`crm_stages`/`contacts` (ADR-333, the global `/admin/crm` reads unscoped and is unchanged), and `nodes` (+ `kind` marker: 'standard' or 'checkin') / `captures` (ADR-334, Event Space check-in reuses the existing scan pipeline).

| `outreach_sends` | applied (ADR-335; `20260714000000`) | `space_id (not null), campaign_id, contact_id, email, status CHECK (queued\|sent\|delivered\|bounced\|complained\|failed\|suppressed), resend_id, error, created_at, updated_at`; the per-Space email send ledger; service-role RLS, no policies | `space_id` |

> **Phase 3 per-Space email additions (ADR-335/336/337).** `campaigns` gained nullable `space_id` (backfilled to root) + `scheduled_for`; `email_suppressions` gained nullable `space_id` (NULL = a GLOBAL suppression honored by every Space; set = one Space) and its email-only PK was replaced by a synthetic `id` + a unique `(coalesce(space_id, zero-uuid), lower(email))` index; `spaces.email_enabled boolean default false` is the per-Space email KILL-SWITCH (fail-closed). The global Studio campaigns + global unsubscribe + Resend webhook are unchanged; per-Space sending (`lib/spaces/email.ts`) is gated on the kill-switch, a 500/day cap, and suppression, on the existing Resend integration.

> **`ai_usage.space_id` (per-Space AI attribution; `20260712020000`).** The AI cost ledger `ai_usage` gained a NULLABLE `space_id uuid REFERENCES spaces(id) ON DELETE SET NULL` plus an `(space_id, created_at)` index. NULL is **correct and intended**: it means platform-level / non-space AI usage (help-search, vera-chat, and every pre-existing row), so it stays nullable. A space-scoped feature (the Vera co-host, `lib/ai/space-copilot.ts`) sets it to attribute its cost to the Space it ran for, which gives per-Space spend visibility AND lets the daily cap be enforced per Space (see ADR-330: the cap was per-feature-global at write time; this column is the seam that makes it per-Space). `ON DELETE SET NULL` keeps the COGS record even if the Space is later deleted.

> **`space_members`** (ADR-320) is the **per-space membership + authorization** primitive: a
> **third, orthogonal authority axis**, distinct from the **community trust ladder**
> (`profiles.community_role`, network-wide reputation) and the **staff axis**
> (`profiles.web_role`, global platform power). `role ∈ (viewer, editor, moderator, admin)` is the
> per-space ladder; a person's role in space A is independent of space B (unique `(space_id,
> profile_id)`). The space owner (`spaces.owner_profile_id`) is the implicit super-admin. The
> capability resolver (`lib/core/access-matrix.ts`) gains "admin/editor of the owning space,"
> mirroring the existing `host → their circles` edge; it grants **no** `web_role` power. RLS is
> `TO authenticated` with auth functions wrapped in `(select …)`. The admin-read policy resolves
> through the `is_space_admin(space_id)` **SECURITY DEFINER** helper (migration `20260711060000`,
> ADR-056) so it never re-enters `space_members` RLS, eliminating the policy-recursion footgun (a
> self-referencing subquery would otherwise raise "infinite recursion"); the helper also folds in the
> owner, and writes stay service-role only.

> **`spaces` row visibility (ADR-326, security fix):** the `spaces_read_active` SELECT policy is
> visibility-aware: `status = 'active' and (visibility is distinct from 'private' or
> is_space_member(id))`. Network (and unset) Spaces stay publicly readable; **Private Spaces resolve
> at the DB layer only for the owner or an active member**, via the `is_space_member(space_id)`
> SECURITY DEFINER helper (migration `20260711080000`, ADR-056, the same recursion-safe pattern as
> `is_space_admin`). App reads use the service-role admin client (bypasses RLS) plus the
> `getVisibleSpaceBySlug` gate; this policy closes the direct anon/session-client read of a Private
> Space's metadata (the prior policy was visibility-blind).
>
> **`space_private_state` (SCAN-827, ADR-1757; `20270346009800`).** Website editor drafts, review
> comments, version history, scheduled publishes, and the Executive Overview live on this
> service-role-only row (`space_id` PK). `spaces.preferences` stays anon-readable and may carry only
> the comment-free published snapshot plus revision (`websiteEditor.v` / `revision` / `published`).
> `save_website_editor` and `publish_due_websites` write both. RLS on, no policies; browser roles
> revoked.

> **New `spaces` columns** (ADR-322): `visibility text CHECK (network|private)` default `'network'`,
> the first-class public-vs-walled axis (`network` spaces appear in cross-network discovery /
> feed / people-search; `private` = Private and White-Label modes are excluded), orthogonal to the
> existing `network_connected` (gamification) flag; `plan text` default `'free'` (the plan label,
> ridden on the JWT for cheap RLS reads); `entitlements jsonb NOT NULL DEFAULT '{}'`, the
> per-space feature-gate bag (`crm`, `email`, `gamification`, `white_label`, …) so a new capability
> is **one key, never a migration**. Defaults make every existing row a Networked, free,
> no-add-ons space; a **mode** is a named bundle of these flags, and mode changes are flag edits,
> not data migrations (ENTITY-SPACES-SYSTEM §1.3 to §1.5).

> **`space_id` ownership FKs** (ADR-321): a nullable `space_id uuid REFERENCES spaces(id)` is added
> to `circles`, `events`, `practices`, `journeys`/`journey_plans` (and `programs`) as the
> **tenancy** axis. The existing `host_id` / `created_by` FKs are **kept** for authorship/audit:
> `space_id` answers "which space owns this," they answer "who authored it." Rollout is
> expand/contract: column nullable → app dual-writes (default = resolved space, root for legacy
> flows) → backfill existing rows to the **root space** in batches (verify `GROUP BY space_id`) →
> add `space_id` RLS (`TO authenticated`, `(select …)`-wrapped) + composite indexes with `space_id`
> as the **leading column** → `NOT NULL`. Per-table contract tests assert space A cannot read/write
> space B's rows. CRM / QR / commerce tables gain `space_id` in later phases (ENTITY-SPACES-SYSTEM
> §4.4 to §4.9). Note: money stays **`entity_id`**-partitioned (ADR-246); `space_id` is the tenancy
> axis, `entity_id` is the legal-money axis.
>
> **Read-isolation contract (ADR-328, migration `20260711090000`):** each of the five `space_id`-bearing
> content tables (`circles`/`events`/`practices`/`journey_plans`/`programs`) gains an `AS RESTRICTIVE`
> SELECT policy `can_view_space_content(space_id)` that ANDs onto its existing permissive policy. The
> `can_view_space_content` SECURITY DEFINER helper is true for unpartitioned rows, network/unset spaces,
> or the owner/active-member of a Private space, so **a Private space's content is hidden from
> non-members at the DB layer** while network/root content reads exactly as before. A companion
> **write-isolation** guard (ADR-329, migration `20260711100000`) adds `AS RESTRICTIVE`
> INSERT/UPDATE/DELETE policies via `can_write_space_content(space_id)` (null / root / owner /
> active editor+), so a writer can only create, alter, or move content in a Space they control;
> community (root) authoring is unchanged. The layout infra (`pages`/`page_settings`) and child
> tables (rsvps/blocks) are deferred follow-ups.
> **Default-to-root on insert (ADR-331, migration `20260712030000`):** because both helpers treat a NULL
> `space_id` as visible/writable to all, a `BEFORE INSERT` trigger (`default_space_id_to_root`, SECURITY
> DEFINER, root resolved at insert time) stamps the root id on any insert that omits `space_id`, so a null
> can never escape tenancy; it only fills nulls (rows that set `space_id` are untouched), and `NOT NULL` is
> deferred until app dual-write is confirmed.

> **Profile copy columns** (ADR-324, migration `20260711030000_spaces_about_tagline.sql`): `about text`
> (the long profile bio rendered by the `entity-about` module) and `tagline text` (the one-line hero
> subtitle + directory-card description). Both nullable; member/operator-facing copy (obey
> CONTENT-VOICE) and the persistence target for the per-space Vera co-host drafts (`draftSpaceBio` /
> `suggestTagline`, `lib/ai/space-copilot.ts`). The owner edits them on the `/spaces/<slug>/settings`
> Focus surface (`updateSpaceProfile`); a Space is created via the `/spaces/new` wizard (`createSpace`,
> which also seats the owner as a `space_members` admin). See ENTITY-SPACES-BUILD §B.6.

## The `profiles` table: universal entity record

`profiles` is the single identity row for **every** entity, not just logged-in
members: members, vendors, performers, service providers, collaborators, officials.
Key design columns beyond the obvious (`display_name`, `handle`, `avatar_url`, `bio`):

| Column | Type | Purpose |
|---|---|---|
| `auth_user_id` | `uuid` **nullable** | Supabase auth link. **Null is valid**: a café or official can exist in the directory with no login. |
| `entity_types` | `text[]` | What kind(s) of entity this is (`member`, `vendor`, `performer`, `service`, …). A somatic healer who is also crew is **one** row with two tags, no duplicate records. |
| `community_role` | `community_role` enum | The **community trust ladder** axis (`member < crew < host < guide < mentor`), separate from `entity_types`. A performer may have no role; a mentor may also be a vendor. The enum's `admin`/`janitor` rungs are **deprecated no-ops**; staff authority now lives on `web_role` (below). |
| `web_role` | `text` (`none`/`admin`/`janitor`/`moderator`) | The **operational axis** (Site Admin / Executive Admin / Platform moderator), added in migration `20260613000050`, widened for `moderator` in `20270345006500` (OWN-054). Staff (`admin`/`janitor`) is the coarse gate for admin surfaces + janitor-only crown jewels; `moderator` is granted and is not staff. Read by `get_my_web_role()`. Orthogonal to `community_role` and to `membership_tier` (billing). The fine-grained per-domain staff layer is `team_members` (ADR-127). See [NAMING.md](NAMING.md) §Roles. |
| `meta` | `jsonb` | Type-specific data (vendor hours, performer genres, booking contact) until a type is complex enough to warrant its own table. No premature normalization. |
| `nexus_region_id` | `uuid` FK → `nexus_regions` | **Legacy** geography link (see below). Still read by the `get_my_region_id()` RLS helper. |
| `embedding` | `vector(384)` | Reserved for semantic search (all-MiniLM-L6-v2). Column exists; embedding-based search is **not yet built** (ROADMAP P6.25). |
| `is_crew_lead` | `boolean` | Elevated within a small group. |
| `is_active` | `boolean` | Soft-deactivation: records are deactivated, not hard-deleted, to preserve history. |

Cosmetic (`profile_border/flair/theme`), presence (`last_seen_at`), and moderation
(`suspended_*`) columns are added by later migrations (gem store, presence, moderation).

> **Legacy tables, present but being phased out:** `nexus_regions` (self-referencing
> geography tree) still exists and backs `get_my_region_id()`. The *current* place
> model is `outposts → nexuses → hubs → circles` (see GLOSSARY). The original
> `groups` / `group_memberships` tables were **dropped** in
> `20240102000000_hierarchy_v2.sql` and replaced by `circles` / `memberships`. Do
> not reference them.

## Key enums

| Enum | Values |
|---|---|
| `community_role` | `member`, `crew`, `host`, `guide`, `mentor` (+ `admin`, `janitor`: **deprecated no-ops**, kept for enum-order stability; staff authority moved to `web_role`) |
| `season_rank_enum` | `ghost`, `echo`, `signal`, `beacon`, `conduit`, `luminary` (renamed 2026, see docs/NAMING.md; migration `20260613000030`; declaration order is load-bearing for `lifetime_rank`) |
| `web_role` | `none`, `admin`, `janitor`, `moderator` (`text` + CHECK, not a PG enum; migration `20260613000050`, widened `20270345006500`) |
| `space_members.role` | `viewer`, `editor`, `moderator`, `admin` (`text` + CHECK; per-space role ladder, ADR-320; migration `20260711010000_space_members.sql`) |
| `spaces.visibility` | `network`, `private` (`text` + CHECK, default `network`; public-vs-walled axis, ADR-322; migration `20260711000000_spaces_visibility_plan_entitlements.sql`) |
| `spaces.type` | `root`, `practitioner`, `business`, `organization`, `coaching`, `event_space`, `lab`, `partner` (`text` + CHECK; the role axis that selects a profile blueprint, ADR-323; `event_space` added in migration `20260711040000_spaces_type_event_space.sql`, ADR-325) |
| `practice_tiers.tier` | `initiate`, `adept`, `master` (`text` + CHECK; renamed 2026, see docs/NAMING.md; migration `20260613000020`) |
| `circle_type` | `in-person`, `online` |
| `group_status` | `draft`, `forming`, `active`, `inactive`, `archived` (`draft` added in `20260803000000`; a caller-role UPDATE may not leave `draft`, `20270346009900` / SCAN-848) |
| `channel_content_type` | `group`, `event`, `thread` |
| dispatch type | `post`, `poll`, `challenge`, `article` |
| recurrence type | `none`, `daily`, `weekly`, `monthly` |
| report `status` | `pending`, `reviewed`, `actioned`, `dismissed` |
| report `target_type` | `post`, `dispatch`, `comment`, `member`, `event`, `guestbook` (a Spotlight Guestbook note, ADR-1279) |

## Conventions & invariants

- **RLS is bypassed by the service-role client.** App-code authz is the real gate.
  See [ARCHITECTURE.md](ARCHITECTURE.md#authorization-model--read-this-first).
- **Role escalation:** trigger `prevent_role_self_escalation` blocks
  `profiles.community_role` changes except by the service role.
- **Circle publish:** trigger `guard_circle_draft_status` refuses a caller-role
  UPDATE that leaves `circles.status = 'draft'`. Publish goes through the admin
  client (`publishCircle`). Session-client edits that stay on draft still land.
- **Soft-hide:** posts/dispatches use `hidden_at` / `hidden_by`. Member-facing
  list queries MUST filter `.is('hidden_at', null)`; admin views intentionally
  don't.
- **Suspension:** `enforce_member_not_suspended()` BEFORE INSERT trigger on posts
  and dispatches blocks suspended members at the DB layer.
- **FK on-delete:** "owned/authored by" FKs to `profiles(id)` use
  `ON DELETE SET NULL` (e.g. `events.host_id`, `reports.reviewed_by`,
  `channels.creator_id`) so member hard-delete doesn't get blocked by RESTRICT.
  A member's *own content* may CASCADE. **New tables should follow this.**
- **Hierarchy nullability:** `circles.hub_id` and `hubs.nexus_id` are nullable so
  Circles can exist before a Hub/Nexus emerges. `nexuses.outpost_id` is **NOT
  NULL**: creating a Nexus requires an Outpost.
- **Notification preferences:** a missing `notification_preferences` row means
  canonical defaults (email + inapp on, push off). No backfill needed.

## Menu system (DB-backed nav)

Migration `20260721000000_menu_system.sql` (ADR-357). The editable source of truth
for every nav surface; read by `lib/menus/read.ts`, written by the janitor-gated
`lib/menus/actions.ts`, edited at `/admin/menu`. Reads are PUBLIC (anon +
authenticated) since the public header serves logged-out visitors; writes go only
through the service role (no client write policy).

- **`menus`** — one editable menu per `(space_id, surface_key)`. `space_id` NULL =
  the GLOBAL menu (the only scope seeded/edited now; per-space is a later phase, no
  migration needed). `surface_key` in `public_discover` / `public_explore` /
  `admin_subheader` / `left_rail` / `marketing_footer`. `columns` (1..12, default 6)
  is the free-grid column count.
- **`menu_categories`** — groups within a menu, nested via `parent_id`. `position` +
  free-grid placement (`grid_col` / `grid_row` / `col_span`).
- **`menu_items`** — the links. `mode` in `active` / `ghost` / `hidden` (default
  active); `role_modes` jsonb = per-role overrides `{ "<role>": mode }` (keys
  whitelisted to the known role set on write); `min_access` is the hard floor;
  `ghost_tier` + `ghost_message` drive the upgrade lightbox; `subheading`, `icon`
  (a NAV_AREAS key or a lucide name), and free-grid placement.
- **`menu_rail_cards`** — left/right featured cards per menu (the "Find your first
  circle" shape): `side`, `title`, `body`, `href`, `cta`, plus `mode` / `role_modes`.
- **`menu_settings`** — singleton (`id = 1`): global `open_delay_ms` / `dwell_ms` /
  `fade_ms` for the mega-menu motion.

Fallback: when a surface has no DB rows (pre-migration or unseeded), the reader
returns the code-default menu (`lib/menus/defaults.ts`, adapted from `PUBLIC_MEGA_NAV`
/ `ADMIN_NAV` / `NAV_AREAS` / `MARKETING_NAV`), flagged `isDefault`. The left rail
stays on its legacy `menu_config` / `area_permissions` gating until `left_rail` is
seeded (a non-default menu), so it is unchanged pre-seed. Tables are not in
`lib/database.types.ts` until regenerated after the migration is applied (ADR-246);
`lib/menus/db.ts` is the untyped handle in the meantime.

## Working with migrations

**Prod is MCP-apply-only. Never `supabase db push` against prod (ADR-496).** The repo
`supabase/migrations/*.sql` files are the authored SOURCE; the applied set in the prod
`schema_migrations` table is prod TRUTH.

> ⚠️ **Re-measured 2026-08-11: the stamps do NOT diverge, and this section used to say they did.**
> It read "their stamps deliberately DIVERGE (prod stamps are apply-time wall-clock; repo stamps are
> logical/rounded), so `db push` would see ~300 already-applied files as unapplied". Measured against
> the live ledger, the two sets are **byte-identical** on both columns:
>
> 🔴 **The digest table that used to sit here has been REMOVED, not updated.** It pinned `598` rows and
> two `sha256` prefixes, and it was stale within days. Pinning a number in prose is the same mistake
> `ledger-parity.test.ts` made — that pin was re-frozen **five times in one day** and still could not
> see a real divergence, because it compared a count and a count is not a set
> ([ADR-1007](DECISIONS.md)).
>
> **Run the guard instead of citing a number:**
>
> ```
> SUPABASE_ACCESS_TOKEN=… SUPABASE_PROJECT_REF=… pnpm check:migrations --require-ledger
> ```
>
> It reads both sides at run time and fails on a set difference across `version` AND `name`. It is
> armed in CI, so a repo⇄production divergence now fails a pull request directly.
>
> The substantive finding still stands: there is **zero** stamp divergence and **zero** name variants,
> so the "~300 unapplied" hazard does not exist. **Keep the `db push` ban anyway** — it rests on
> ADR-496 and on the destructive re-run risk, neither of which depends on the divergence claim.

- **Apply a new migration to prod** with the Supabase MCP `execute_sql` tool for the DDL, followed by
  an explicit ledger insert at the **repo file's own version** — never `db push`, and 🔴 **never
  `apply_migration`**. Ship the migration as a repo file first with a monotonic logical stamp later
  than every existing file.

  ```sql
  -- 1. the DDL, via execute_sql
  -- 2. then, in the same session:
  insert into supabase_migrations.schema_migrations (version, name)
  values ('<the repo file's version>', '<the repo file's name>')
  on conflict (version) do nothing;
  ```

  🔴 **Why `apply_migration` is banned.** It stamps a **wall-clock** version, not the file's. On
  2026-08-12 it stamped `studio_draft` as `20260812134657` — sorting ~400 rows *before* the file it
  came from — and because an explicit row had also been inserted, production briefly carried the same
  migration **twice** (606 ledger rows against a 605-file repo). The trap bit three times in one day.
  A mis-sorted stamp means a fresh `db reset` replays the migrations in a different order than
  production ever ran them.

  **Then re-read the ledger.** Never trust the version the tool chose, and check for a *duplicate* as
  well as a mis-sorted row. `pnpm check:migrations --require-ledger` does both.
- 🔴 **Then reconcile the ledger row, in the same sitting.** `apply_migration` stamps the ledger with
  **apply-time wall-clock** and ignores the filename's version prefix. A file named
  `20270220000000_fk_indexes_and_billing_policy_merge.sql` landed as version `20260811003019`. This
  is the mechanism behind all four "ledger drift" recurrences: each one leaves exactly one repo file
  with no ledger row and one ledger row with no repo file, **sharing a `name`**. That shared name is
  the signature, and the repair is one statement:

  ```sql
  update supabase_migrations.schema_migrations
  set version = '<repo filename prefix>', name = '<repo filename, WITHOUT its version prefix>'
  where version = '<wall-clock stamp>' and name = '<the name the ledger actually holds>';
  ```

  Nothing re-runs and no DDL is involved. Skipping it is what makes `db push` see the file as
  unapplied, which is the hazard the ban above exists to avoid. Reconcile, then re-check parity.

  ⚠️ **Set BOTH columns, and never assume the ledger's `name` is the bare name.** This snippet set
  only `version` until 2026-09-05, and the version is only half of what `apply_migration` gets
  wrong. It also writes the WHOLE FILENAME — version prefix included — into `name`, so a file
  shipped as `20270345001100_redeem_locks_the_item_not_the_buyer.sql` lands as version
  `20260905172410`, name `20270345001100_redeem_locks_the_item_not_the_buyer`. Repairing the
  version alone leaves the two sides agreeing on WHICH versions ran and disagreeing about which
  migration each one IS, and `check:migrations` fails on that second column just as hard — which is
  how this correction was found.

  🔴 **The repair belongs on the LEDGER, not on the filename.** Renaming the repo file to the
  wall-clock stamp also silences the guard, and it is the wrong half: the filename version is what
  the repo sorts and replays by, so a `20260905*` name on a repo stamped `20270345*` moves that
  migration ~250 rows earlier on the next `db reset` — the mis-sort hazard the `apply_migration`
  ban exists to prevent, reintroduced by the repair. The guard's failure text says this; heed it.
- 🔴 **Applying to prod makes every branch that lacks the file go red, and that is the gate
  working.** `check:migrations --require-ledger` reads the LIVE ledger, so it compares a
  *branch-local* file set against a *project-global* row set. The instant a migration is applied,
  every open PR whose tree does not carry that file fails with "N applied migration(s) the repo DOES
  NOT RECORD". Two rules follow ([ADR-1111](DECISIONS.md)): a migration file never gets split away
  from the PR that needs it, and when work is split across PRs, **the one carrying the migrations
  merges first** while the others take `main` before they can go green. A branch red on this gate
  ALONE, naming files that exist on another open PR, is an ordering fact rather than a defect in
  that branch. The gate is symmetric — a committed-but-unapplied migration fails it from the other
  side — so the file and the apply always travel together.
- **Reviewed main-first readiness (HYG-217).** The production comparison remains strict on
  main, pushes, local `check:migrations`, and after application. Migration-touching PRs additionally
  use `scripts/migration-pr-readiness.mjs` materialized from the current **main** Git blob, with a
  self-hash check on an isolated `pull_request_target` runner. It installs and executes no
  candidate code; candidate Git blobs are read as data only. Required candidate CI consumes the
  current-main/current-head workflow proof via GitHub API. Candidate code and approval JSON cannot
  supply production readiness facts. Migration SQL must be regular Git files, never symlinks. Existing SQL
  cannot be changed, renamed or removed even when version/name parity happens to match.

  A pending migration can pass PR readiness only after a separate reviewed policy-only PR adds
  one finite entry for that PR number to main's `scripts/migration-readiness-policy.json`.
  The entry contains `pullRequest`, future `expiresAt`, `migrations` (`file`, whole-file `sha256`),
  `reviewedChanges` (every candidate diff path, `added|modified|removed`, whole-file `sha256`;
  removals hash the base bytes; pin `baseMode` and `headMode` too), `workflowPath` (`.github/workflows/db-tests.yml`), its
  `workflowSha256`, `apiAcceptanceStep`, and `requiredSteps`. Required steps must include full
  migration replay, pgTAP, stated-skip enforcement, the reviewed real API acceptance step and
  unconditional staging cleanup. Review the API exercise's assertions, not just its step label.
  Pin the **complete** candidate diff so an unreviewed workflow, harness, dependency, test or
  runtime change cannot inherit approval. Never generate these pins from an unreviewed branch
  and call that approval. The bootstrap policy has no registrations and grants no exception.

  After the policy merges, update the candidate to current main, rerun isolated database staging
  on its exact head, then rerun PR checks. The collector independently reads Git blobs, current
  PR/main identities, the live version/name ledger and GitHub Actions run/job/check identities.
  Main must already match production exactly; no orphan, name mismatch or unrelated pending
  migration is allowed. Only exact registered add-only SQL with versions later than every main migration may be
  reported **pending apply**. An earlier stamp requires a separate explicit
  main-side `orderingExceptions` entry containing that exact `file`, `sha256` and reviewed `reason`;
  its count and bytes must match exactly the earlier additions. A wildcard or blanket permission
  is unavailable. It still requires the same exact-head full replay and real API proof.
  A moved branch/ledger, unavailable read, missing proof, skipped cleanup or expired approval
  fails closed. Neither staging success nor this verdict applies SQL or authorizes a merge.

  Root coordinates the separately approved merge and canonical application after every other
  exact-head release gate passes, then immediately runs strict live parity. Until application,
  main's strict check correctly remains red. The ledger proves version/name correspondence,
  not the actual bytes of historical SQL executed in production. Remove consumed/expired policy
  entries in a policy-only housekeeping change.

  The isolated workflow's job is `migration-readiness-runner`; it checks out trusted base
  source while Actions run/job/check metadata identifies the candidate SHA. Its main-owned
  publisher explicitly creates the distinct `migration-readiness` check with
  `head_sha` equal to the fresh candidate SHA. Check write permission is confined to that
  isolated job. Completion rechecks current PR/main before and after the API write; stale or
  failed evaluation marks the candidate-head check failed. Its finite receipt binds PR/head/base,
  trusted run/attempt, collector/publisher/workflow/policy hashes, and applicable registration and
  isolated staging run/attempt. No raw errors, SQL, tokens or provider bodies enter the receipt.
  The `migration-readiness` no-SQL fallback is explicit and
  reads no production ledger. A PR with no SQL is judged against its own base and exact head, so a moving
  main does not stale it; only a PR that adds SQL needs a current base (ADR-1930). Since SCAN-1498 (2026-12-02), "current" means main has only moved forward from the base with nothing migration-relevant: no migration file, readiness policy, gate source or staging workflow (`scripts/lib/migration-main-quiet.mjs`). Any of those landing on main still stales the proof. Bootstrap rollout must prove real exact-head PR association and
  require the candidate-head context (or its trusted required-workflow equivalent) before
  claiming enforcement against candidate edits to CI/verifier code. Until then, the candidate CI
  consumer is enforced under the repository's existing guard-code review assumptions only.
  Expected-source app identity (GitHub Actions) alone is not a workflow-file signature: preserve
  trusted guard/workflow review restrictions, or use a main-pinned required-workflow mechanism
  where available, rather than claiming a status name/app alone resists arbitrary workflow edits.
  Main can advance after the final identity read: before activation, prove strict branch-up-to-date
  or merge-queue refresh (or a separate trusted base-change invalidation). A completed head check
  alone does not promise perpetual freshness against later changes to main.
  This packet does not edit rulesets. Existing candidate guard environment credentials are
  unchanged; isolation here describes the new collector, not a complete CI credential redesign.
  This does not change production credentials or
  the existing apply workflow's own preconditions; never bypass them to emulate this path.
- **The apply itself runs from GitHub Actions** (`.github/workflows/apply-migration.yml`, Run
  workflow, PR number). It holds the production URL as the `SUPABASE_DB_URL` secret on the protected
  `production-db` environment, applies only files the PR ADDS, only when they are stamped above
  every version on `main` and in the ledger, only after `db-tests`, `test` and `lint` are green on
  the PR head, and then re-runs the PR's failed CI so it can merge at once. It does exactly what
  the SQL Editor paste did (DDL, then the ledger insert at the file's version), one run at a time.
  The paste path stays the fallback when the secret is not set.
  **Who may run it (SCAN-847).** The job refuses any dispatch not from `main`'s copy of the
  workflow file, trusts only check runs the GitHub Actions app posted (a branch can name a job
  `db-tests`; it cannot post as another app), and wants an APPROVED review from someone other
  than the PR's author, or, in this one-person repo, a repo admin as the dispatcher who also
  clicks the environment's required-reviewer approval. The `production-db` environment must
  carry all three settings: the secret, **Deployment branches: `main` only** (or any branch's
  workflow that names the environment receives the secret), and **Required reviewers: the
  owner**. Those three are owner settings; the workflow cannot read or set them.
- **Author + review** happen on the repo file. Local/branch/CI ephemeral databases build from the
  repo files on a clean slate (there is no prod history to collide with there), so `db push` is fine
  *only* against a throwaway DB, never the linked prod project.

```
npx supabase migration list                 # check local vs remote tracking
npx supabase db query --linked "<sql>"       # inspect live data, read-only (no Docker needed)
npx supabase gen types typescript --linked > lib/database.types.ts  # regenerate types
# Prod apply: MCP execute_sql for the DDL, THEN an explicit ledger insert at the repo file's own
#   version. NEVER apply_migration (it stamps a wall-clock version — see the ban above), and never
#   `supabase db push` against prod (ADR-496).
# `db push` is acceptable ONLY against a clean throwaway/branch DB built from the repo files.
```

If prod ever needs filename-stamp parity for a tool that only reads filenames, do a deliberate,
one-time `migration repair --status applied <id>` reconciliation, not an ad-hoc rename or a `db push`.

### Name-variant bookkeeping — ✅ resolved, none remain

This section used to say that about 35 migrations with logical stamps before `202611*` carried
**name variants** (repo filename and prod `schema_migrations` name differing, from renames during
authoring, dashboard-side applies, and parallel MCP applies), verified harmless on 2026-07-26.

Re-measured 2026-08-11: **there are none.** The `version\tname` digest matches on both sides
(`c9f8be01…`), so every one of the 598 rows agrees with its repo filename on both columns. The
variants were reconciled at some point after 2026-07-26 and the note was never retired.

The standing advice survives the correction and still holds: **do not re-apply repo files to "fix"
bookkeeping**, because re-running several of them is destructive. Reconcile the ledger row with an
`update` (see the migration workflow above), never with a re-apply or a `db push`.

### Recovery of the pre-applied room migrations (LIVE-4585)

Only #6605 may use a separately reviewed registration marked `"recovery": "applied-rooms-6605"`.
The current main must have 991 migrations. Both 20270350399000 and 20270350400000 must be new
regular files with the reviewed names and pinned bytes. All 993 candidate names and versions
must exactly match production. Earlier SQL and file modes stay unchanged. All registration,
source, full-diff, isolated replay, API, cleanup and live recheck requirements still apply.
The result `registered_already_applied` is ineligible for the apply workflow. Never replay the
room SQL or remove ledger entries. Verify strict parity on main after the merge and retire the
registration. The ledger alone cannot establish the historical SQL bytes.
