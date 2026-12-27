// THE COUNTED SPACE METERS (LIVE-749, ADR-1709). Server-only.
//
// Four plan-axis meters were display-only: the ladder published a number for bookings a month,
// membership tiers, hosted Collaborators and people per Journey, and nothing counted any of them, so
// the end of beta grace (pricing_settings.beta_grace, 2027-01-31 in production) would have enforced nothing. Each one now counts
// where it is written and asks the ONE write seam (spaceAllowanceVerdict) before adding one.
//
// The rules are the seam's, restated so a reader does not have to open it:
//   - Not live (beta grace) means no count runs and every write passes.
//   - A full meter stops the NEXT write. It never hides, deletes or locks what already exists, and the
//     grandfather floor means a Space already over a new number keeps everything it has.
//   - Every failure grants. A broken count must never refuse a member.
//
// LIVE-750 adds the new Space meters the ladder introduced: Circles, upcoming Events, guests per Event
// (and its personal twin), published Practices, bookable services and shop listings.
//
// `space_multi_pipeline` is not here on purpose: a Space has exactly one pipeline (its crm_stages) and
// there is no write that creates a second, so there is nothing to count until multi-pipeline exists.
//
// Each refusal names the next step for the thing being attempted, never the wall (CONTENT-VOICE).
//
// THE PLANNER METERS (Path B decisions 2026-12-21, answer 3) are at the foot of this file: scheduled
// redirects, active cohorts, live loyalty campaigns and reward notices are counted and asked here.
// `space_checkin_stations` is NOT here on purpose, the same way space_multi_pipeline is not: a door
// station is a signed 12-hour pass (lib/events/door-shift.ts) and opening the scanner writes no row,
// so there is nothing to count. Enforcing it needs a stored record of open stations with a way to
// close one, and a refusal at the door of a live event needs the owner's wording first.
//
// CIRCLES, EVENTS AND JOURNEYS HOLD THEIR CAP IN THE DATABASE TOO (answer 9). The count here is the
// early, friendly answer. The write that holds under a race is one locked database call per app:
// lib/circles/capacity.ts, lib/events/locked-allowance.ts and lib/journeys/capacity.ts.

import { boundRpc } from '@/lib/supabase/bound-rpc'
import { createAdminClient } from '@/lib/supabase/admin'
import { featureGatesLive } from '@/lib/pricing/settings'
import { spaceAllowanceHeadroom, spaceAllowanceVerdict } from '@/lib/pricing/space-allowance'
import { memberWithinLeadershipAllowance } from '@/lib/pricing/member-leadership'
import { resolveHostingSpaceIdFromRow } from '@/lib/events/host-space'
import type { EntitlementTier } from '@/lib/core/entitlement'

type MeterCheck = { ok: true } | { ok: false; error: string }

const OK: MeterCheck = { ok: true }

const BOOKINGS_FULL_MESSAGE =
  'This Space has taken all the bookings its plan includes this month. Ask the Space to see its plan options, or book again next month.'
const TIERS_FULL_MESSAGE =
  'Your plan includes this many membership tiers. Every tier you have stays as it is. See plans to add more.'
const COLLABORATORS_FULL_MESSAGE =
  'Your plan includes this many hosted Collaborators. Everyone you host now stays. See plans to host more.'
const JOURNEY_SPACE_FULL_MESSAGE =
  'This Journey has every place its Space plan includes. Everyone already on it keeps their place.'

async function gatesLive(): Promise<boolean> {
  try {
    return await featureGatesLive()
  } catch {
    return false // a flag read that fails never turns a cap on
  }
}

/** The narrow query shape a head count needs. Several of these tables are not in the generated types,
 *  so this reads them loosely, the way booking.ts and memberships.ts already do. */
interface CountFilter extends PromiseLike<{ count: number | null; error: unknown }> {
  eq: (column: string, value: string | boolean) => CountFilter
  neq: (column: string, value: string) => CountFilter
  in: (column: string, values: string[]) => CountFilter
  gte: (column: string, value: string) => CountFilter
  is: (column: string, value: null) => CountFilter
  not: (column: string, operator: 'is', value: null) => CountFilter
  or: (filters: string) => CountFilter
}
interface CountTable {
  select: (columns: string, opts: { count: 'exact'; head: true }) => CountFilter
}

function looseTable(table: string): CountTable {
  return (createAdminClient() as unknown as { from: (t: string) => CountTable }).from(table)
}

/** A head count on one table, FAIL-SAFE to 0 (an under-count can only under-enforce). */
async function headCount(table: string, filter: (q: CountFilter) => CountFilter): Promise<number> {
  try {
    const { count, error } = await filter(looseTable(table).select('id', { count: 'exact', head: true }))
    if (error || typeof count !== 'number') return 0
    return Math.max(0, count)
  } catch {
    return 0
  }
}

type LooseRpc = (
  fn: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>

/** The service-role rpc handle, loose: these functions are not in the generated types until their
 *  migrations are applied and the types regenerated. */
function looseRpc(): LooseRpc {
  const admin = createAdminClient()
  return boundRpc<LooseRpc>(admin)
}

/** The first instant of the current calendar month, UTC. The bookings meter is per month. */
export function monthStartIso(now: Date = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
}

// ── Bookings a month (space_bookings) ───────────────────────────────────────────────────────────

/** Live bookings this Space took this month: confirmed, plus deposit holds still pending. */
async function countMonthBookings(spaceId: string): Promise<number> {
  return headCount('space_bookings', (q) =>
    q.eq('space_id', spaceId).in('status', ['confirmed', 'pending']).gte('created_at', monthStartIso()),
  )
}

/** May this Space take one more booking this month? BOOK-015: a refusal tells the owner, once a month. */
export async function checkSpaceBookingMeter(spaceId: string): Promise<MeterCheck> {
  try {
    if (!(await gatesLive())) return OK
    const verdict = await spaceAllowanceVerdict(spaceId, 'space_bookings', await countMonthBookings(spaceId))
    if (verdict.allowed) return OK
    // Loaded on refusal only, so the meter stays light on every booking that fits. Its own catch: a
    // failed notice must never fall into the grant below.
    try {
      const { notifyBookingCapReached } = await import('@/lib/spaces/booking-cap-notify')
      await notifyBookingCapReached(spaceId, verdict)
    } catch {
      /* best-effort */
    }
    return { ok: false, error: BOOKINGS_FULL_MESSAGE }
  } catch {
    return OK
  }
}

// ── Membership tiers (space_membership_tiers) ───────────────────────────────────────────────────

/**
 * May this Space save a tier set of `nextCount` tiers? The tier editor replaces the whole set, so this
 * asks for headroom rather than one more: a set that does not grow always saves (removing or editing
 * tiers is never refused), and a set that grows must fit inside what the plan still has room for.
 */
export async function checkMembershipTierMeter(spaceId: string, nextCount: number): Promise<MeterCheck> {
  try {
    if (!(await gatesLive())) return OK
    const existing = await headCount('space_membership_tiers', (q) => q.eq('space_id', spaceId))
    const adding = Math.trunc(nextCount) - existing
    if (adding <= 0) return OK
    const headroom = await spaceAllowanceHeadroom(spaceId, 'space_membership_tiers', existing)
    if (headroom == null || adding <= headroom) return OK
    return { ok: false, error: TIERS_FULL_MESSAGE }
  } catch {
    return OK
  }
}

// ── Hosted Collaborators (space_collaborators) ──────────────────────────────────────────────────

/** Collaborator Spaces this Space hosts or has asked to host. A pending request holds its place, so
 *  two requests cannot both be accepted into the last slot. Declined and revoked rows are terminal. */
async function countHostedCollaborators(hostSpaceId: string): Promise<number> {
  return headCount('space_collaborations', (q) =>
    q.eq('host_space_id', hostSpaceId).in('status', ['accepted', 'pending']),
  )
}

/**
 * May this Space host one more Collaborator? `alreadyCounted` is for the accept step: the pending row
 * being accepted is already in the count, so accepting it adds nothing new.
 */
export async function checkHostedCollaboratorMeter(
  hostSpaceId: string,
  opts: { alreadyCounted?: boolean } = {},
): Promise<MeterCheck> {
  try {
    if (!(await gatesLive())) return OK
    const used = await countHostedCollaborators(hostSpaceId)
    const verdict = await spaceAllowanceVerdict(
      hostSpaceId,
      'space_collaborators',
      opts.alreadyCounted ? Math.max(0, used - 1) : used,
    )
    return verdict.allowed ? OK : { ok: false, error: COLLABORATORS_FULL_MESSAGE }
  } catch {
    return OK
  }
}

// ── People per Journey (space_journey for a Space's Journey, journey_enrollees for a member's) ──

const JOURNEY_PERSONAL_FULL_MESSAGE =
  'This Journey\'s author has every active place their membership includes. Everyone already on it keeps their place.'

/**
 * May one more person enrol in this Journey? A Space-owned Journey asks its Space's plan
 * (space_journey: people active on this one Journey). A personal Journey (no Space, or the platform
 * root) asks its AUTHOR's tier (journey_enrollees, LIVE-752: people active across every Journey they
 * authored, the same count member-meter-usage.ts shows them).
 */
export async function checkJourneyPeopleMeter(planId: string, rootSpaceId: string | null): Promise<MeterCheck> {
  try {
    if (!(await gatesLive())) return OK
    const admin = createAdminClient()
    const { data } = await admin.from('journey_plans').select('space_id, author_id').eq('id', planId).maybeSingle()
    const plan = data as { space_id: string | null; author_id: string | null } | null
    if (!plan) return OK
    const spaceId = plan.space_id ?? null
    if (spaceId && spaceId !== rootSpaceId) {
      const used = await headCount('journey_enrollments', (q) => q.eq('plan_id', planId).is('completed_at', null))
      const verdict = await spaceAllowanceVerdict(spaceId, 'space_journey', used)
      return verdict.allowed ? OK : { ok: false, error: JOURNEY_SPACE_FULL_MESSAGE }
    }
    if (!plan.author_id) return OK
    const { data: authored } = await admin.from('journey_plans').select('id').eq('author_id', plan.author_id)
    const planIds = ((authored ?? []) as { id: string }[]).map((p) => p.id)
    if (planIds.length === 0) return OK
    const used = await headCount('journey_enrollments', (q) => q.in('plan_id', planIds).is('completed_at', null))
    const tier = await profileTier(plan.author_id)
    return (await memberWithinLeadershipAllowance('journey_enrollees', tier, used))
      ? OK
      : { ok: false, error: JOURNEY_PERSONAL_FULL_MESSAGE }
  } catch {
    return OK
  }
}

/** A member's REAL billed tier (profiles.membership_tier, ADR-414), 'free' when it cannot be read. */
async function profileTier(profileId: string): Promise<EntitlementTier> {
  const { data } = await createAdminClient().from('profiles').select('membership_tier').eq('id', profileId).maybeSingle()
  return ((data as { membership_tier: string | null } | null)?.membership_tier ?? 'free') as EntitlementTier
}

// ── The new Space meters (LIVE-750) ────────────────────────────────────────────────────────────

const CIRCLES_FULL_MESSAGE =
  'Your plan includes this many Circles, the Space Circle among them. Every Circle you have stays. See plans to add more.'
const EVENTS_FULL_MESSAGE =
  'Your plan includes this many upcoming events at once. As one finishes you can add the next, or see plans for more.'
const EVENT_GUESTS_FULL_MESSAGE = 'This event has every place its host\'s plan includes.'
const PRACTICES_FULL_MESSAGE =
  'Your plan includes this many live Practices. Every one you have stays live. See plans to publish more.'
const SERVICES_FULL_MESSAGE =
  'Your plan includes this many bookable services. Every one you have stays. See plans to add more.'
const SHOP_FULL_MESSAGE =
  'Your plan includes this many shop listings. Every one you have stays. See plans to list more.'

/** A plain "may this Space add one more" over a head count, for the meters below. */
async function oneMore(spaceId: string, key: string, used: () => Promise<number>, message: string): Promise<MeterCheck> {
  try {
    if (!(await gatesLive())) return OK
    const verdict = await spaceAllowanceVerdict(spaceId, key, await used())
    return verdict.allowed ? OK : { ok: false, error: message }
  } catch {
    return OK
  }
}

/** May this Space add one more Circle? The Space Circle counts (it is one of the three). Archived
 *  Circles do not. The create itself is held by lib/circles/capacity.ts. */
export async function checkSpaceCircleMeter(spaceId: string): Promise<MeterCheck> {
  return oneMore(
    spaceId,
    'space_circles',
    () => headCount('circles', (q) => q.eq('space_id', spaceId).in('status', ['draft', 'forming', 'active'])),
    CIRCLES_FULL_MESSAGE,
  )
}

/** May this Space schedule one more upcoming event? Past, cancelled and removed events never count.
 *  The create itself is held by lib/events/locked-allowance.ts. */
export async function checkSpaceEventMeter(spaceId: string): Promise<MeterCheck> {
  return oneMore(
    spaceId,
    'space_events',
    () =>
      headCount('events', (q) =>
        q
          .eq('host_space_id', spaceId)
          .is('removed_at', null)
          .or('is_cancelled.is.null,is_cancelled.eq.false')
          .gte('starts_at', new Date().toISOString()),
      ),
    EVENTS_FULL_MESSAGE,
  )
}

/** May this Space have one more live Practice? */
export async function checkSpacePracticeMeter(spaceId: string): Promise<MeterCheck> {
  return oneMore(
    spaceId,
    'space_practice_publish',
    () => headCount('practices', (q) => q.eq('space_id', spaceId).eq('status', 'approved')),
    PRACTICES_FULL_MESSAGE,
  )
}

/** May this Space list one more active product? */
export async function checkSpaceShopMeter(spaceId: string): Promise<MeterCheck> {
  return oneMore(
    spaceId,
    'space_shop_listings',
    () =>
      headCount('commerce_products', (q) =>
        q.eq('owner_kind', 'space').eq('owner_space_id', spaceId).eq('status', 'active'),
      ),
    SHOP_FULL_MESSAGE,
  )
}

/** May this Space save a service set of `nextCount` services? Like tiers: only a set that grows asks. */
export async function checkSpaceServicesMeter(spaceId: string, nextCount: number): Promise<MeterCheck> {
  try {
    if (!(await gatesLive())) return OK
    const existing = await headCount('space_service_types', (q) => q.eq('space_id', spaceId))
    const adding = Math.trunc(nextCount) - existing
    if (adding <= 0) return OK
    const headroom = await spaceAllowanceHeadroom(spaceId, 'space_services', existing)
    if (headroom == null || adding <= headroom) return OK
    return { ok: false, error: SERVICES_FULL_MESSAGE }
  } catch {
    return OK
  }
}

/**
 * May one more guest say yes to this event? A Space-hosted event reads its Space's plan
 * (space_event_guests); a personal event reads its HOST's membership tier (event_guests: Member 30,
 * Crew 100). Counts the going RSVPs on this one event.
 */
export async function checkEventGuestMeter(eventId: string): Promise<MeterCheck> {
  try {
    if (!(await gatesLive())) return OK
    const admin = createAdminClient()
    const { data: event } = await admin
      .from('events')
      .select('space_id, host_space_id, host_id')
      .eq('id', eventId)
      .maybeSingle()
    if (!event) return OK
    const row = event as { space_id: string | null; host_space_id: string | null; host_id: string | null }
    const going = await headCount('event_rsvps', (q) => q.eq('event_id', eventId).eq('status', 'going'))
    const hostingSpaceId = await resolveHostingSpaceIdFromRow(row)
    if (hostingSpaceId) {
      const verdict = await spaceAllowanceVerdict(hostingSpaceId, 'space_event_guests', going)
      return verdict.allowed ? OK : { ok: false, error: EVENT_GUESTS_FULL_MESSAGE }
    }
    if (!row.host_id) return OK
    const tier = await profileTier(row.host_id)
    return (await memberWithinLeadershipAllowance('event_guests', tier, going))
      ? OK
      : { ok: false, error: EVENT_GUESTS_FULL_MESSAGE }
  } catch {
    return OK
  }
}

// ── Marketing meters (LIVE-751) ────────────────────────────────────────────────────────────────

const CAMPAIGNS_FULL_MESSAGE =
  'Your plan includes this many campaigns a month. You can still email your people directly, and see plans for more.'
const FUNNELS_FULL_MESSAGE = 'Live splash pages come with Business. Your code still sends people to its link.'
const AUTOMATIONS_FULL_MESSAGE =
  'Your plan includes this many active automations. Turn one off to switch this on, or see plans for more.'

/**
 * May this Space commit one more campaign this month (schedule or send)? Scheduled, sending and sent
 * campaigns count, by the month they go out. `alreadyCounted` is for sending a campaign that is
 * already scheduled this month: it holds its place.
 */
export async function checkCampaignMonthMeter(
  spaceId: string,
  opts: { alreadyCounted?: boolean } = {},
): Promise<MeterCheck> {
  return oneMore(
    spaceId,
    'space_campaigns_month',
    async () => {
      const start = monthStartIso()
      const used = await headCount('campaigns', (q) =>
        q
          .eq('space_id', spaceId)
          .in('status', ['scheduled', 'sending', 'sent'])
          .or(`sent_at.gte.${start},scheduled_for.gte.${start}`),
      )
      return opts.alreadyCounted ? Math.max(0, used - 1) : used
    },
    CAMPAIGNS_FULL_MESSAGE,
  )
}

/** May this Space put one more splash page live on its codes? */
export async function checkSpaceFunnelMeter(spaceId: string): Promise<MeterCheck> {
  return oneMore(
    spaceId,
    'space_funnels',
    () => headCount('qr_codes', (q) => q.eq('space_id', spaceId).eq('active', true).not('splash', 'is', null)),
    FUNNELS_FULL_MESSAGE,
  )
}

// A previous owner's private schedules no longer run after transfer. They must not consume
// the current owner's slots while awaiting the next clock pass that disables them.
async function activeReviewCount(spaceId: string, excludeReviewId?: string) {
  const { data, error } = await createAdminClient().from('spaces').select('owner_profile_id').eq('id', spaceId).maybeSingle()
  const owner = data?.owner_profile_id
  if (error || !owner) return 0
  return headCount('flowweb_owner_reviews', (q) => {
    const reviews = q.eq('space_id', spaceId).eq('created_by', owner).eq('action_type', 'flowweb.review').eq('enabled', true)
    return excludeReviewId ? reviews.neq('id', excludeReviewId) : reviews
  })
}

/** May this Space switch one more automation (an enabled sequence or owner review) on? Autopilot's follow-ups
 *  are not counted (EMAIL-148). */
export async function checkActiveAutomationMeter(spaceId: string, options: { excludeReviewId?: string } = {}): Promise<MeterCheck> {
  return oneMore(
    spaceId,
    'space_automations_active',
    async () => {
      const [sequences, reviews] = await Promise.all([
        // EMAIL-148 (owner card 2026-12-27, "Don't count them"): Autopilot's own follow-ups (autopilot_kind set)
        // never use a slot, so a free Space keeps its one automation for something it writes itself.
        headCount('space_drip_sequences', (q) => q.eq('space_id', spaceId).eq('enabled', true).is('autopilot_kind', null)),
        // A review lookup failure must not discard a known sequence count.
        activeReviewCount(spaceId, options.excludeReviewId).catch(() => 0),
      ])
      return sequences + reviews
    },
    AUTOMATIONS_FULL_MESSAGE,
  )
}

// ── Published personal Practices (practice_publish, LIVE-752) ──────────────────────────────────

const PRACTICE_PUBLISH_CAP_MESSAGE =
  'You have published the Practices your free membership includes. Every one stays live. Join Crew to publish more.'

/**
 * May this member put one more personal Practice in front of the library? A Practice counts once it is
 * live (is_public) or waiting for review (status 'pending'), because a submission is the act of
 * publishing. Personal means stamped to the platform root (createPractice's default) or to no Space;
 * a Space's Practices are space_practice_publish. `tier` is the caller's REAL tier (ADR-414).
 */
export async function checkPersonalPracticeMeter(
  profileId: string,
  tier: EntitlementTier | null | undefined,
  rootSpaceId: string | null,
): Promise<MeterCheck> {
  try {
    if (!(await gatesLive())) return OK
    const used = await headCount('practices', (q) => {
      const mine = q.eq('created_by', profileId).or('is_public.eq.true,status.eq.pending')
      return rootSpaceId ? mine.eq('space_id', rootSpaceId) : mine.is('space_id', null)
    })
    return (await memberWithinLeadershipAllowance('practice_publish', tier, used))
      ? OK
      : { ok: false, error: PRACTICE_PUBLISH_CAP_MESSAGE }
  } catch {
    return OK
  }
}

// ── The planner meters (Path B decisions 2026-12-21, answer 3) ─────────────────────────────────

const REDIRECTS_FULL_MESSAGE =
  'Your plan includes this many scheduled redirects. Every schedule already set still runs. Clear one that is waiting, or see plans for more.'
const COHORTS_FULL_MESSAGE =
  'Your plan includes this many active cohorts. Every Run in progress carries on. When one finishes you can start the next, or see plans for more.'
const LOYALTY_CAMPAIGNS_FULL_MESSAGE =
  'Your plan includes this many live loyalty campaigns. Every live one keeps running and every reward already earned is honoured. End one to take this one live, or see plans for more.'

/**
 * May this Space set one more scheduled redirect? Counts its codes whose switch is still ahead
 * (qr_codes.switch_at in the future with somewhere to switch to). `alreadyCounted` is for editing a
 * code that already carries a waiting schedule: it holds its place.
 */
export async function checkScheduledRedirectMeter(
  spaceId: string,
  opts: { alreadyCounted?: boolean } = {},
): Promise<MeterCheck> {
  return oneMore(
    spaceId,
    'space_qr_scheduled_redirects',
    async () => {
      const used = await headCount('qr_codes', (q) =>
        q.eq('space_id', spaceId).gte('switch_at', new Date().toISOString()).not('alt_target_url', 'is', null),
      )
      return opts.alreadyCounted ? Math.max(0, used - 1) : used
    },
    REDIRECTS_FULL_MESSAGE,
  )
}

/** Runs in progress on this Space's Circles. A Run belongs to its Circle, so this is two reads: the
 *  Space's Circles, then their active Runs. FAIL-SAFE to 0. */
async function countActiveCohorts(spaceId: string): Promise<number> {
  try {
    const { data, error } = await createAdminClient().from('circles').select('id').eq('space_id', spaceId).limit(1000)
    if (error) return 0
    const circleIds = ((data ?? []) as { id: string }[]).map((c) => c.id)
    if (circleIds.length === 0) return 0
    return headCount('journey_runs', (q) => q.in('circle_id', circleIds).eq('status', 'active'))
  } catch {
    return 0
  }
}

/** May this Space start one more cohort (a Run of a Journey in one of its Circles)? Finished and
 *  called-off Runs never count. */
export async function checkProgramCohortMeter(spaceId: string): Promise<MeterCheck> {
  return oneMore(spaceId, 'space_program_cohorts', () => countActiveCohorts(spaceId), COHORTS_FULL_MESSAGE)
}

/**
 * May this Space take one more loyalty campaign live? A campaign is a Regulars hunt it hosts; live
 * ones whose window has not ended count. The stamp card itself is never a campaign, and drafts and
 * ended hunts never count.
 */
export async function checkLoyaltyCampaignMeter(spaceId: string): Promise<MeterCheck> {
  return oneMore(
    spaceId,
    'space_loyalty_campaigns',
    () =>
      headCount('loyalty_hunts', (q) =>
        q.eq('host_space_id', spaceId).eq('status', 'live').gte('ends_on', new Date().toISOString().slice(0, 10)),
      ),
    LOYALTY_CAMPAIGNS_FULL_MESSAGE,
  )
}

// ── Reward notices a month (space_reward_notices) ──────────────────────────────────────────────
//
// A reward notice is a message Regulars sends a member about their card (today the "one stamp away"
// push, lib/loyalty/visit.ts). The meter counts UNIQUE ACCEPTED sends in a calendar month, so this
// one cannot be a plain head count: the count and the row that takes the place are written in one
// locked database call (space_reward_notice_accept, migration 20270403020100), keyed by the event
// that caused the notice. The same event asked twice is one row and one unit, whoever asks.

/** Shown where an owner asks why a notice did not go out. The sender itself just stays quiet. */
export const REWARD_NOTICES_FULL_MESSAGE =
  'This Space has sent every reward notice its plan includes this month. Cards, stamps and rewards carry on as usual. Notices start again next month, or see plans for more.'

type RewardNoticeDecision =
  /** Send it. `release` gives the place back when the notice then goes to nobody (the member has that
   *  kind of message switched off, or the send failed), so an unsent notice uses no allowance. */
  | { send: true; release: () => Promise<void> }
  /** Do not send. `duplicate`: this event's notice was already accepted, so a retry sends nothing and
   *  counts nothing. `full`: the month's allowance is used. */
  | { send: false; reason: 'duplicate' | 'full'; error: string }

const SEND_UNCOUNTED: RewardNoticeDecision = { send: true, release: async () => {} }

/**
 * May this Space send the reward notice for this event, and if so take its place in the month?
 * `eventKey` is the identity of what happened (not of the attempt): a retry passes the same key.
 *
 * Not live, an unlimited plan, the root hub, a waived Space and every failure all answer "send" with
 * nothing written, which is exactly how a notice went out before this meter existed.
 */
export async function acceptRewardNotice(spaceId: string, eventKey: string): Promise<RewardNoticeDecision> {
  try {
    if (!(await gatesLive())) return SEND_UNCOUNTED
    const period = monthStartIso().slice(0, 10)
    const used = await headCount('space_reward_notices', (q) => q.eq('space_id', spaceId).eq('period_start', period))
    const verdict = await spaceAllowanceVerdict(spaceId, 'space_reward_notices', used)
    if (!verdict.enforced) return SEND_UNCOUNTED
    const rpc = looseRpc()
    const { data, error } = await rpc('space_reward_notice_accept', {
      _space: spaceId,
      _event_key: eventKey,
      _cap: verdict.effective,
      _period_start: period,
    })
    if (error) return SEND_UNCOUNTED
    const status = (data as { status?: string } | null)?.status
    if (status === 'replayed') return { send: false, reason: 'duplicate', error: REWARD_NOTICES_FULL_MESSAGE }
    if (status === 'over_cap') return { send: false, reason: 'full', error: REWARD_NOTICES_FULL_MESSAGE }
    if (status !== 'accepted') return SEND_UNCOUNTED
    return {
      send: true,
      release: async () => {
        try {
          await rpc('space_reward_notice_release', { _space: spaceId, _event_key: eventKey })
        } catch {
          /* best-effort: a place not given back can only under-send, never over-send */
        }
      },
    }
  } catch {
    return SEND_UNCOUNTED
  }
}
