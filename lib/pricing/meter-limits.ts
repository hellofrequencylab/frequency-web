// The go-live map of quantities, split out of feature-meters.ts so a module can read a NUMBER
// without pulling that file's copy into its chunk. `lib/admin/modules/space-modules.ts` is a static
// import of the app shell (components/layout/settings-panel.tsx), so an edge from there into
// feature-meters puts ALLOWANCE_NUDGE and the whole meter config in every member's first-load JS —
// the regression dc47b89 fixed and `check:shell-weight` guards. Still ONE source of quantities
// (ADR-837): feature-meters.ts re-exports both symbols, so every existing import site is unchanged.

import { planPreview } from '@/lib/apps/local-pricing'

/** The sentinel for an UNLIMITED allowance (a tier with no cap on this dimension). PURE data, so the
 *  ladder + `withinAllowance` treat `null` as "never blocked". */
export type Allowance = number | null // a numeric cap, or null = unlimited

/** Plans that share a rank with a ladder rung (Non Profit and Independent with Business, Non Profit
 *  Collective with Collective). A row MAY give one of them its own number, which wins for that plan;
 *  otherwise it reads its rung. They are never rungs of the displayed ladder themselves. */
export const SIBLING_PLAN_TIERS: readonly string[] = ['nonprofit', 'independent', 'nonprofit_collective', 'network']


// ── THE ONE GO-LIVE MAP OF QUANTITIES (ADR-837) ─────────────────────────────────────────────────────

/** @placeholder THE single per-feature, per-tier allowance map — every metered quantity in the product
 *  lives HERE and nowhere else, so the go-live edit is ONE map (the quantities sibling of the
 *  PLACEHOLDER_*_PRICE_CENTS maps in feature-tiers.ts). Number = cap, null = unlimited; keys are tiers on
 *  the feature's axis. While pricing_settings.beta_grace holds (until 2027-01-31 in production, read from the row) meters inform and
 *  `withinAllowance` never hard-blocks (ADR-782 beta-soft); from that date every count here enforces
 *  with no deploy.
 *
 *  THE NUMBERS ARE THE FIVE-TIER LADDER (ADR-1709, LIVE-748), from the owner's pricing ladder report of
 *  2026-10-06. Plan-axis rows carry three rungs: `free` (the free Space), `business` and `collective`.
 *  Non Profit and Independent rank with Business and Non Profit Collective ranks with Collective
 *  (PLAN_CAPABILITY_RANK), so they read those rungs with no column of their own. Tier-axis rows carry
 *  `free` (a Member) and `crew` (the Crew host kit).
 *
 *  A row may also name a SIBLING_PLAN_TIERS plan when the owner gave it its own number (space_qr).
 *
 *  Rows the ladder report does not name keep their earlier free and Business numbers, and Collective
 *  never gets LESS than Business: space_tickets, space_crm_playbooks, space_member_benefits.
 *
 *  Live mirrors that read a row here rather than keeping their own number:
 *   - space_qr     — lib/qr/space-codes.ts (the cap a Space hits IS this row).
 *   - space_team   — lib/spaces/seats.ts baseSeatAllowance (seats are included per tier, never sold, ADR-1810).
 *   - vera_unlimited.free — PRICING_DEFAULTS.vera_free_daily_cap.
 *   - journey_publish / space_journey_publish — lib/journeys/publish-limits.ts (ADR-838).
 *  Separately, lib/spaces/email.ts DAILY_SEND_CAP is a per-day deliverability throttle on every plan,
 *  not pricing. */
export const PLACEHOLDER_METER_LIMITS: Record<string, Record<string, Allowance>> = {
  space_crm: { free: 250, business: 5_000, collective: 25_000 },
  // Email sends a month (LIVE-3671, owner 2026-12-12 "publish only limits the code delivers"): every Space is
  // throttled to DAILY_SEND_CAP (500 a day, lib/spaces/email.ts), about 15,000 a month, so the published
  // 25,000 and 100,000 could never be sent. Business 10,000 and Collective 15,000 both fit under it.
  space_email: { free: 1_000, business: 10_000, collective: 15_000 },
  space_bookings: { free: 15, business: null, collective: null },
  space_journey: { free: 25, business: null, collective: null },
  space_journey_publish: { free: 1, business: 10, collective: null },
  space_tickets: { free: 50, business: null, collective: null },
  // QR codes (owner ruling 2026-10-06, after the ladder report): a free Space gets its stock QR code,
  // downloadable and not editable, and no managed (dynamic) codes. Business 3. Collective and Non
  // Profit 5 per entity: per Space. These rise on February 1, 2027 (FEBRUARY_NUMBERS below).
  space_qr: { free: 0, business: 3, collective: 5, nonprofit: 5, nonprofit_collective: 5 },
  space_automation: { free: 100, business: 2_000, collective: 10_000 },
  // Operator seats: the three rungs OWN-033 settled (owner 2026-10-06, pinned by its probe). Network's
  // own number lives in SIBLING_METER_LIMITS below (LIVE-992) and is folded in at load.
  space_team: { free: 1, business: 2, collective: 3 },
  space_multi_pipeline: { free: 1, business: 5, collective: null },
  space_vera: { free: 10, business: 200, collective: null },
  space_crm_playbooks: { free: 100, business: 5_000, collective: 5_000 },
  // Network (SCAN-956) is not a displayed rung: it reads Collective's numbers except where a row names
  // it. Vera AI's metered depth is five times Collective's (NETWORK_PLAN.veraMonthlyMatches).
  space_crm_resonance_ai: { free: 10, business: 2_000, collective: 10_000, network: 50_000 },
  space_collaborators: { free: 0, business: 3, collective: null },
  space_membership_tiers: { free: 1, business: 5, collective: null },
  space_member_benefits: { free: 1, business: null, collective: null },
  // New Space meters (LIVE-750, ADR-1709). The Space Circle counts toward space_circles; events count
  // while upcoming; guests are per Event; shop listings on free are inquiries only (selling is LIVE-753).
  // Circles per Space (owner ruling 2026-10-16, SCAN-981): a free Space runs its Space Circle only,
  // Business 5, Collective 10, Network unlimited.
  space_circles: { free: 1, business: 5, collective: 10, network: null },
  space_events: { free: 5, business: null, collective: null },
  space_event_guests: { free: 100, business: null, collective: null },
  space_practice_publish: { free: 5, business: null, collective: null },
  space_services: { free: 1, business: null, collective: null },
  space_shop_listings: { free: 5, business: null, collective: null },
  // Marketing meters (LIVE-751, ADR-1709). They replace the space_campaigns Business wall: a free Space
  // sends 2 campaigns a month with a Frequency footer; live funnels are the splash pages on its codes.
  space_campaigns_month: { free: 2, business: null, collective: null },
  space_funnels: { free: 0, business: 5, collective: null },
  space_automations_active: { free: 1, business: 10, collective: null },
  // ── The five planner meters (Path B decisions 2026-12-21, answer 3). PROPOSALS for the owner: the
  // Business number of each is where the plan slider starts (lib/apps/plan-preview.ts reads this map), and
  // nothing here bites before featureGatesLive(). The larger numbers that start with the new prices on
  // February 1, 2027 are in FEBRUARY_NUMBERS below.
  //
  // Check-in stations open at once on a Space's events. A station is a person running the door, not a
  // device licence. Free 1, because a free Space runs its own door today. Business 1.
  // Collective 3.
  // NOT ENFORCED YET: a door station is a signed pass with no stored row, so there is nothing to count
  // (lib/spaces/counted-meters.ts says what enforcement needs).
  space_checkin_stations: { free: 1, business: 1, collective: 3 },
  // Scheduled redirects still waiting to switch (qr_codes.switch_at in the future). Free 0, the same as
  // its managed codes (space_qr free 0: a free Space has only its stock code, which cannot be edited,
  // so it has no schedule to lose). Business 1 (planner floor). Collective 3.
  space_qr_scheduled_redirects: { free: 0, business: 1, collective: 3 },
  // Active cohorts: Runs in progress on the Space's Circles (journey_runs.status 'active'). Free 1,
  // because a free Space can start a Run on its Space Circle today and keeps that. Business 1 (planner
  // floor). Collective 3.
  space_program_cohorts: { free: 1, business: 1, collective: 3 },
  // Live loyalty campaigns: Regulars hunts this Space hosts that are live. The Regulars stamp card
  // itself is not a campaign and is never counted. Free 0: Regulars is already a Business feature
  // (lib/loyalty/store.ts loyaltyEligibility), so a free Space cannot take a hunt live today.
  // Business 1 (planner floor). Collective 3.
  space_loyalty_campaigns: { free: 0, business: 1, collective: 3 },
  // Reward notices accepted for sending in a calendar month (the "one stamp away" push today). Free 0
  // for the same reason as campaigns: only a Space running Regulars sends one. Business 100 (planner
  // floor). Collective 500.
  space_reward_notices: { free: 0, business: 100, collective: 500 },
  // ── Add-on meters (answer 5). RESERVED keys: neither add-on is on sale, and no rung changes what a
  // Space has today.
  //
  // Client reports prepared by a Space's authorised report operators (lib/onesky/report-access.ts).
  // A member's own chart is personal and never counts here. No plan includes it: it is a paid
  // add-on, so every rung is 0 and an allocation in the purchased-allowance ledger is what opens it.
  // Nobody is refused while the add-on cannot be bought (lib/onesky/report-addon.ts).
  onesky_client_reports: { free: 0, business: 0, collective: 0 },
  // Saved mindmaps. Every rung is the standard 12 (with 8 versions kept per map). The expanded 24 maps
  // and 16 versions apply only when the meter seam answers 24 or more for a Space the member owns,
  // which today nothing does (lib/mindmap-studio/private-maps.ts, mapCapacity).
  mindmap_expanded: { free: 12, business: 12, collective: 12 },
  vera_unlimited: { free: 10, crew: null },
  // FIRST ONE FREE — the personal leadership allowances. A free Member leads at one of each; Crew gets
  // the host kit (ADR-1709): 5 Circles, 10 Events, 5 Journeys, 50 people per Journey. Nothing here is
  // a wall: a free Member still hosts a real Circle and is still made a Host (community_role stays
  // earned, never billing — ADR-207).
  journey_publish: { free: 1, crew: 5 },
  journey_enrollees: { free: 10, crew: 50 },
  circle_host: { free: 1, crew: 5 },
  // FREE 3 (LIVE-225 / ADR-908's original number). Authoring is open to any signed-in member
  // (`practice.create`, lib/core/capabilities.ts), so the free rung is a real quantity.
  practice_publish: { free: 3, crew: null },
  event_create: { free: 2, crew: 10 },
  // Guests per personal Event (LIVE-750): Member 30, Crew 100.
  event_guests: { free: 30, crew: 100 },
  // Blocks on a personal Spotlight (owner picks 2026-10-28, the Spotlight split): a free Member's page is a
  // real page, Crew gets room to build. Counts placed blocks; a layout no bigger than the saved one is
  // always allowed, so nobody is locked out of a page they already built.
  spotlight_blocks: { free: 12, crew: 40 },
}

/** CREW SPACE FLOORS (owner ruling 2026-12-12, LIVE-3683: "Give Crew 1 editable code"). A Crew Space keeps
 *  plan `free` (CREW_SPACE_ENTITLEMENT_KEYS), so it reads the free rung of every meter. Where the owner gave
 *  Crew its own number, it lives here: the cap a Crew owner's Space hits (lib/qr/space-codes.ts) and the
 *  number the /pricing Crew column shows (pricing-grid meterCell) read this one map. A floor never lowers a
 *  rung, it only lifts a free Space whose owner pays for Crew. */
export const CREW_SPACE_METER_FLOORS: Readonly<Record<string, number>> = {
  space_qr: 1,
}

/** A SIBLING plan's own number on a row whose rungs are settled by an owner decision, so the rung
 *  literal above stays exactly what that decision pinned. Folded into PLACEHOLDER_METER_LIMITS at load:
 *  readers see ONE map (ADR-837), and allowanceAt / siblingAllowanceText read the sibling's number off
 *  it the same way they read space_qr's. Network's ten seats are its central admins (LIVE-992,
 *  NETWORK_PLAN.centralAdmins, pinned by network-seats.test.ts): a Network that read Collective's 3
 *  would be over its licence the day beta grace ends. */
const SIBLING_METER_LIMITS: Record<string, Record<string, Allowance>> = {
  space_team: { network: 10 },
}
for (const [feature, own] of Object.entries(SIBLING_METER_LIMITS)) {
  PLACEHOLDER_METER_LIMITS[feature] = { ...(PLACEHOLDER_METER_LIMITS[feature] ?? {}), ...own }
}

/** THE NUMBERS THAT START WITH THE NEW PRICES (owner rulings 1A, 2A and 4A, 2026-12-22). Until then the live
 *  site shows and counts the map above. Business gets at least what the standalone apps give (25 codes,
 *  5 stations). Collective is where the Business slider can end, so moving up never loses anything. */
const FEBRUARY_NUMBERS: Record<string, Record<string, Allowance>> = {
  space_qr: { business: 25, collective: 100, nonprofit: 25, nonprofit_collective: 100 },
  space_checkin_stations: { business: 5, collective: 5 },
  space_qr_scheduled_redirects: { collective: 25 },
  space_program_cohorts: { collective: 20 },
  space_loyalty_campaigns: { collective: 10 },
  space_reward_notices: { collective: 1_500 },
}
/** Midnight in California, the same moment the Founding Year closes. */
export const FEBRUARY_NUMBERS_START = Date.parse('2027-02-01T08:00:00Z')
export const februaryNumbersLive = (now: number) => now >= FEBRUARY_NUMBERS_START

/** The whole map as it stands from February 1, 2027. The plan calculator and the plan mix sell from this. */
export const FEBRUARY_METER_LIMITS: Record<string, Record<string, Allowance>> = Object.fromEntries(
  Object.entries(PLACEHOLDER_METER_LIMITS).map(([key, row]) => [key, { ...row, ...FEBRUARY_NUMBERS[key] }]),
)
// The local preview shows February's numbers now. Everywhere else they arrive on the day.
if (planPreview || februaryNumbersLive(Date.now())) Object.assign(PLACEHOLDER_METER_LIMITS, FEBRUARY_METER_LIMITS)
