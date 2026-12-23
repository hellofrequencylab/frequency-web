// Weekly community digest assembler.
//
// For each profile, gathers:
//   • Top 3 dispatches from their reachable audience in the last 7 days
//   • Next 7 days of events they've RSVP'd to
//   • Their highest current streak
//   • Their current season rank + zaps
//
// Returns null if there's nothing worth sending — we don't fill inboxes
// with "nothing happened" emails. The cron just skips those profiles.

import { createAdminClient } from '@/lib/supabase/admin'
import { RANK_LABELS, type SeasonRank } from '@/lib/season-ranks'
import { isAdmitted } from '@/lib/events/admission'
import { withVisibleLocation } from '@/lib/events/visible-location'

type DigestDispatch = {
  id:           string
  title:        string
  excerpt:      string | null
  url:          string
  authorName:   string
}

type DigestEvent = {
  id:        string
  title:     string
  startsAt:  string
  location:  string | null
  url:       string
}

type DigestPayload = {
  profileId:        string
  displayName:      string
  email:            string
  dispatches:       DigestDispatch[]
  upcomingEvents:   DigestEvent[]
  /** Public Events near the member's coarse home cell this week that they have not RSVPd to. The
   *  digest LEADS with these (launch sweep 2026-10-06, folded into LIVE-795): the Sunday email is the
   *  weekly nudge to show up, and a calendar of only what you already said yes to is no nudge. */
  nearbyEvents:     DigestEvent[]
  topStreak:        { type: string; count: number } | null
  rank:             { name: string | null; zaps: number } | null
  /** Practices whose term completed in the last week and were not picked back up — the
   *  fresh-start re-offer (ADR-920 Phase 3): the Sunday digest lands right before Monday,
   *  the strongest re-commitment landmark. One line each, at most two. */
  goAgain:          { title: string; url: string }[]
}

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'

// Build a digest payload for one profile. Returns null if there's nothing
// to surface (no dispatches AND no upcoming events).
export async function assembleDigestForProfile(profileId: string): Promise<DigestPayload | null> {
  const admin = createAdminClient()

  const { data: profile } = await admin
    .from('profiles')
    .select('id, display_name, auth_user_id, current_season_rank, current_season_zaps, home_geocell_lat, home_geocell_lng')
    .eq('id', profileId)
    .maybeSingle()

  if (!profile || !profile.auth_user_id) return null

  const { data: { user } } = await admin.auth.admin.getUserById(profile.auth_user_id)
  if (!user?.email) return null

  // ── Memberships → reach matrix ─────────────────────────────────────
  const { data: memberships } = await admin
    .from('memberships')
    .select('circle_id, circles!circle_id ( hub_id, hubs!hub_id ( nexus_id ) )')
    .eq('profile_id', profileId)
    .eq('status', 'active')

  type MembershipRow = {
    circle_id: string
    circles: { hub_id: string | null; hubs: { nexus_id: string | null } | null } | null
  }
  const mems = (memberships ?? []) as MembershipRow[]

  const circleIds = mems.map((m) => m.circle_id)
  const hubIds    = mems.map((m) => m.circles?.hub_id).filter((x): x is string => !!x)
  const nexusIds  = mems.map((m) => m.circles?.hubs?.nexus_id).filter((x): x is string => !!x)

  // Space Dispatches (ADR-858) reach a Space's ACTIVE members plus its owner
  // (who holds no space_members row), so both reads feed the id set.
  const spaceIdSet = new Set<string>()
  {
    const [{ data: sm }, { data: owned }] = await Promise.all([
      admin.from('space_members').select('space_id').eq('profile_id', profileId).eq('status', 'active'),
      admin.from('spaces').select('id').eq('owner_profile_id', profileId),
    ])
    for (const r of (sm ?? []) as { space_id: string }[]) spaceIdSet.add(r.space_id)
    for (const s of (owned ?? []) as { id: string }[]) spaceIdSet.add(s.id)
  }
  const spaceIds = [...spaceIdSet]

  // Journey Dispatches (SCAN-1165) reach the plan's enrollees.
  const { data: enrolled } = await admin.from('journey_enrollments').select('plan_id').eq('profile_id', profileId)
  const journeyPlanIds = [...new Set(((enrolled ?? []) as { plan_id: string | null }[]).map((r) => r.plan_id).filter((id): id is string => !!id))]

  // ── Recent dispatches reaching this user ───────────────────────────
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
  const filters: string[] = []
  if (circleIds.length)  filters.push(`and(audience_scope.eq.circle,audience_id.in.(${circleIds.join(',')}))`)
  if (hubIds.length)     filters.push(`and(audience_scope.eq.hub,audience_id.in.(${hubIds.join(',')}))`)
  if (nexusIds.length)   filters.push(`and(audience_scope.eq.nexus,audience_id.in.(${nexusIds.join(',')}))`)
  if (spaceIds.length)   filters.push(`and(audience_scope.eq.space,audience_id.in.(${spaceIds.join(',')}))`)
  if (journeyPlanIds.length) filters.push(`and(audience_scope.eq.journey,audience_id.in.(${journeyPlanIds.join(',')}))`)

  let dispatches: DigestDispatch[] = []
  if (filters.length) {
    const { data: dispRaw } = await admin
      .from('dispatches')
      .select('id, title, excerpt, published_at, author:profiles!author_id ( display_name )')
      .eq('status', 'published')
      .is('hidden_at', null)
      .gte('published_at', weekAgo)
      .or(filters.join(','))
      .order('published_at', { ascending: false })
      .limit(3)

    type DispRow = {
      id: string; title: string; excerpt: string | null; published_at: string
      author: { display_name: string } | null
    }
    dispatches = ((dispRaw ?? []) as DispRow[]).map((d) => ({
      id:         d.id,
      title:      d.title,
      excerpt:    d.excerpt,
      url:        `${APP_URL}/nearby/${d.id}`,
      authorName: d.author?.display_name ?? 'A host',
    }))
  }

  // ── Upcoming RSVP'd events in next 7 days ──────────────────────────
  const weekAhead = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
  const { data: rsvps } = await admin
    .from('event_rsvps')
    .select('status, approval_status, events!event_id ( id, title, starts_at, location, slug, is_cancelled, hide_address, city, region )')
    .eq('profile_id', profileId)
    .eq('status', 'going')

  type RsvpRow = {
    status: string
    approval_status: string | null
    events: {
      id: string; title: string; starts_at: string; location: string | null;
      slug: string; is_cancelled: boolean; hide_address: boolean | null; city: string | null; region: string | null
    } | null
  }
  const upcomingEvents: DigestEvent[] = ((rsvps ?? []) as RsvpRow[])
    // Still waiting on the host's approval: a hidden address stays hidden.
    .map((r) => (r.events && !isAdmitted(r) ? withVisibleLocation(r.events) : r.events))
    .filter((e): e is NonNullable<RsvpRow['events']> => !!e && !e.is_cancelled)
    .filter((e) => e.starts_at >= new Date().toISOString() && e.starts_at <= weekAhead)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .slice(0, 5)
    .map((e) => ({
      id:       e.id,
      title:    e.title,
      startsAt: e.starts_at,
      location: e.location,
      url:      `${APP_URL}/events/${e.slug}`,
    }))

  // ── Public Events nearby this week (not already RSVPd) ─────────────
  // The coarse home geocell only (never the exact home point). The admin client bypasses RLS, so the
  // RPC's ids are re-read with the public-only filter before anything reaches an email.
  let nearbyEvents: DigestEvent[] = []
  try {
    const cell = profile as { home_geocell_lat?: number | null; home_geocell_lng?: number | null }
    if (typeof cell.home_geocell_lat === 'number' && typeof cell.home_geocell_lng === 'number') {
      const { data: near } = await admin.rpc('nearby_events', {
        _lat: cell.home_geocell_lat, _long: cell.home_geocell_lng, _radius_m: 25_000, _limit: 25,
      })
      const going = new Set(upcomingEvents.map((e) => e.id))
      const ids = ((near ?? []) as { id: string }[]).map((r) => r.id).filter((id) => !going.has(id))
      if (ids.length) {
        const nowIso = new Date().toISOString()
        const { data: pub } = await admin
          .from('events')
          .select('id, title, starts_at, location, slug, hide_address, city, region')
          .in('id', ids)
          .eq('visibility', 'public')
          .eq('is_cancelled', false)
          .gte('starts_at', nowIso)
          .lte('starts_at', weekAhead)
          .order('starts_at', { ascending: true })
          .limit(3)
        nearbyEvents = ((pub ?? []) as { id: string; title: string; starts_at: string; location: string | null; slug: string; hide_address: boolean | null; city: string | null; region: string | null }[])
          .map(withVisibleLocation) // not going to these, so never a hidden address
          .map((e) => ({ id: e.id, title: e.title, startsAt: e.starts_at, location: e.location, url: `${APP_URL}/events/${e.slug}` }))
      }
    }
  } catch {
    nearbyEvents = []
  }

  // ── Top streak ─────────────────────────────────────────────────────
  const { data: streaks } = await admin
    .from('streaks')
    .select('streak_type, current_count')
    .eq('profile_id', profileId)
    .gt('current_count', 0)
    .order('current_count', { ascending: false })
    .limit(1)

  type StreakRow = { streak_type: string; current_count: number }
  const topStreak = ((streaks ?? []) as StreakRow[])[0] ?? null

  // ── "Go again" — completed-term practices not yet picked back up ───
  // The fresh-start re-offer (ADR-920 Phase 3): a commitment that ran its course in the
  // last week and stayed retired gets one quiet line in the Sunday digest (which lands
  // right before Monday, the strongest re-commitment landmark). Never more than two;
  // fail-safe to none.
  let goAgain: { title: string; url: string }[] = []
  try {
    const { data: doneRows } = await admin
      .from('member_practices')
      .select('practice_id, retired_at, practice:practices(title, slug)')
      .eq('profile_id', profileId)
      .eq('active', false)
      .eq('retired_reason', 'completed')
      .gte('retired_at', weekAgo)
      .limit(2)
    type DoneRow = { practice_id: string; practice: { title: string; slug: string | null } | null }
    goAgain = ((doneRows ?? []) as unknown as DoneRow[])
      .filter((r) => r.practice?.title)
      .map((r) => ({
        title: r.practice!.title,
        url: `${APP_URL}/practices/${r.practice!.slug || r.practice_id}`,
      }))
  } catch {
    goAgain = []
  }

  // ── Skip if nothing to say ─────────────────────────────────────────
  if (!dispatches.length && !upcomingEvents.length && !nearbyEvents.length && !goAgain.length) return null

  type ProfileRow = {
    id: string; display_name: string; auth_user_id: string | null
    current_season_rank: string | null; current_season_zaps: number | null
  }
  const p = profile as ProfileRow

  return {
    profileId:      p.id,
    displayName:    p.display_name,
    email:          user.email,
    dispatches,
    upcomingEvents,
    nearbyEvents,
    topStreak: topStreak
      ? { type: topStreak.streak_type, count: topStreak.current_count }
      : null,
    rank: p.current_season_rank
      ? {
          name: RANK_LABELS[p.current_season_rank as SeasonRank] ?? p.current_season_rank,
          zaps: p.current_season_zaps ?? 0,
        }
      : null,
    goAgain,
  }
}

// Returns the digest's candidate profile IDs: anyone with at least one ACTIVE circle
// membership, anyone with at least one ACTIVE Space membership, and every Space owner.
// Drives the cron loop.
//
// 🔴 THIS ENUMERATED CIRCLE `memberships` ONLY (LIVE-521). The payload above has been
// Space-aware since ADR-858 — it unions space_members with spaces.owner_profile_id to
// decide which Dispatches reach a person — but the RECIPIENT set did not, so a member
// whose only home is a Space was structurally unreachable by the one recurring email the
// platform sends. No amount of Space activity could reach them. The two sets now agree:
// whatever affiliation makes a Dispatch reach you also makes you a digest candidate.
//
// Owners are IN, deliberately. A Space owner holds no space_members row (ADR-858), so
// membership alone would have left an owner-only profile exactly as unreachable as the
// bug this fixes — while `assembleDigestForProfile` already treats their own Space's
// Dispatches as reaching them. Matching that read is the whole safety property here.
//
// This is a CANDIDATE set, not a send list. Notification preference, lifecycle consent and
// suppression are one decision downstream in the caller (`resolveSendGate` in
// app/api/cron/weekly-digest/route.ts, ADR-169), and nothing here may grow a second copy of
// it: every arm below feeds that one gate, so the new arms are filtered by construction.
export async function listProfileIdsForDigest(): Promise<string[]> {
  const admin = createAdminClient()
  const [{ data: circleRows }, { data: spaceRows }, { data: ownerRows }] = await Promise.all([
    admin.from('memberships').select('profile_id').eq('status', 'active'),
    admin.from('space_members').select('profile_id').eq('status', 'active'),
    admin.from('spaces').select('owner_profile_id'),
  ])

  // One Set: a person in both a Circle and a Space is one candidate, not two emails.
  const ids = new Set<string>()
  for (const row of (circleRows ?? []) as { profile_id: string }[]) ids.add(row.profile_id)
  for (const row of (spaceRows ?? []) as { profile_id: string }[]) ids.add(row.profile_id)
  for (const row of (ownerRows ?? []) as { owner_profile_id: string | null }[]) {
    if (row.owner_profile_id) ids.add(row.owner_profile_id)
  }
  return Array.from(ids)
}
