import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { AudienceReadError, orEmpty, readEveryRow, type AudienceReadOptions } from '@/lib/audience/read-every-row'
import { listActiveSpaceMemberIds } from '@/lib/spaces/resonance-roster'
import { listActiveCircleMemberIds } from '@/lib/circles/crm-roster'
import { listEventCrmMemberIds } from '@/lib/events/crm-roster'
import { unionSegmentIds } from '@/lib/events/broadcast-audience'
import type { BroadcastSegment } from '@/components/comms/broadcast-types'
import { hostingSpaceId } from '@/lib/events/belonging'
import { loadRootSpaceId } from '@/lib/spaces/store'

// THE SPACE BROADCAST AUDIENCE (ADR-858). The segments a Space's send surface offers, and the ONE
// server-side resolver its send action trusts (ADR-274: the client's profileIds exist only for the
// live count; the action re-resolves from keys). The Space analogue of
// lib/events/broadcast-audience.ts, with the same posture throughout.
//
// ⚠️ THE SURFACE MOVED (LIVE-293). This was written for the Space Message center, which is retired.
// The segments now feed the EMAIL composer's audience picker (/spaces/<slug>/settings/email), through
// lib/spaces/member-segment-audience.ts, which pairs a segment to the Space's own contacts BY EMAIL.
// The Message center's DM and Dispatch lanes were dropped on purpose; `scopeForSelection` below was
// the DM lane's spine-coordinate helper and now has no production caller.
//
//   members            — every ACTIVE space member plus the owner (the same set the roster
//                        and resonance surfaces read, via listActiveSpaceMemberIds)
//   tier:<id>          — one paid membership tier's ACTIVE members (space_memberships), so
//                        "message the Gold members" is one chip. With a tier's circle linked
//                        (ADR-858 phase 2) this converges with that circle's segment — both
//                        are offered, because the tier read is the billing truth while the
//                        circle read is the communications-hub truth.
//   circle:<id>        — one of the Space's OWN circles' members (circles.space_id = space,
//                        the attach model from ADR-857), via the same read the circle CRM
//                        roster uses. Hosts count as members, mirroring the owner rule.
//   event:<id>         — one UPCOMING space event's RSVPs (going or maybe — the Message
//                        Attendees set), for events the space owns or hosts
//                        (hostingSpaceId, the ADR-819 convention with root excluded).
//   journey:<id>[:in_progress|:finished]
//                      — the people enrolled in one of THIS Space's Journeys. Never listed in the
//                        picker (the Journey launch page is its surface); resolved here only, and
//                        only when the plan's space_id is this Space, so a key for another Space's
//                        Journey resolves to nobody.
//
// Every read is service-role BEHIND the caller's space-manage gate, deduped by profile id, and reads
// every row (lib/audience/read-every-row.ts). The PICKER is fail-safe: a broken read shows an empty
// segment. The SEND resolver is not: a broken read throws AudienceReadError, so nothing goes out to
// the part of the audience that happened to load.

export const MEMBERS_SEGMENT_KEY = 'members'

/** Read caps: a message console lists a scannable set, not an unbounded archive. */
const CIRCLES_CAP = 12
const EVENTS_CAP = 10

/** Untyped admin handle for the reads below (loose row narrowing, ADR-246). */
function db(): { from: (t: string) => any } { // eslint-disable-line @typescript-eslint/no-explicit-any
  return createAdminClient() as never
}

/** One `tier:<id>` segment per ACTIVE paid tier that has active members. */
async function readTierSegments(spaceId: string): Promise<BroadcastSegment[]> {
  const [tiersRes, memberships] = await Promise.all([
    db()
      .from('space_membership_tiers')
      .select('id, name')
      .eq('space_id', spaceId)
      .eq('is_active', true)
      .order('sort', { ascending: true }),
    readEveryRow('membership list', () => db()
      .from('space_memberships')
      .select('id, tier_id, member_profile_id')
      .eq('space_id', spaceId)
      .eq('status', 'active')),
  ])
  if (tiersRes?.error) throw new AudienceReadError('membership levels')
  const byTier = new Map<string, Set<string>>()
  for (const m of memberships as { tier_id: string | null; member_profile_id: string | null }[]) {
    if (!m.tier_id || !m.member_profile_id) continue
    const set = byTier.get(m.tier_id) ?? new Set<string>()
    set.add(m.member_profile_id)
    byTier.set(m.tier_id, set)
  }
  const segments: BroadcastSegment[] = []
  for (const t of (tiersRes?.data ?? []) as { id: string; name: string | null }[]) {
    const ids = byTier.get(t.id)
    if (!ids || ids.size === 0) continue
    segments.push({ key: `tier:${t.id}`, label: `${t.name || 'Membership'} members`, profileIds: [...ids] })
  }
  return segments
}

/** One `circle:<id>` segment per non-archived circle the Space owns. */
async function readCircleSegments(spaceId: string): Promise<BroadcastSegment[]> {
  const { data, error } = await db()
    .from('circles')
    .select('id, name')
    .eq('space_id', spaceId)
    .neq('status', 'archived')
    .order('created_at', { ascending: false })
    .limit(CIRCLES_CAP)
  if (error) throw new AudienceReadError('circle list')
  const circles = (data ?? []) as { id: string; name: string | null }[]
  const segments = await Promise.all(
    circles.map(async (c) => {
      const ids = await listActiveCircleMemberIds(c.id, { strict: true })
      return {
        key: `circle:${c.id}`,
        label: c.name || 'Circle',
        profileIds: [...ids],
      } satisfies BroadcastSegment
    }),
  )
  return segments.filter((s) => s.profileIds.length > 0)
}

/** One `event:<id>` segment per upcoming event the Space owns or hosts. Deliberately the
 *  OPERATOR view (any status/visibility, not the public-calendar filter): a host messages
 *  the RSVPs of a private event exactly as easily as a public one. */
async function readEventSegments(spaceId: string): Promise<BroadcastSegment[]> {
  const nowIso = new Date().toISOString()
  const { data, error } = await db()
    .from('events')
    .select('id, title, starts_at, space_id, host_space_id')
    .or(`host_space_id.eq.${spaceId},space_id.eq.${spaceId}`)
    .gte('starts_at', nowIso)
    .is('removed_at', null)
    .order('starts_at', { ascending: true })
    .limit(EVENTS_CAP)
  if (error) throw new AudienceReadError('event list')
  const root = await loadRootSpaceId()
  const rows = ((data ?? []) as { id: string; title: string | null; space_id: string | null; host_space_id: string | null }[])
    // ADR-819 convention: host_space_id wins; a row whose host is ANOTHER space is not ours.
    // 🔴 Root EXCLUDED, and on THIS surface the direction of the trade-off is the argument.
    // Every event inherits the root tenant, so before the guard a broadcast sent from the ROOT
    // Space's console addressed the attendees of EVERY event on the platform — a mass-email
    // hazard reachable from an ordinary operator screen. With the guard, a root-Space broadcast
    // now matches no events at all. That is the safe direction for a send surface: too few
    // recipients is a missing email, too many is one that cannot be recalled. If the platform
    // genuinely needs to broadcast to everyone, that wants to be its own deliberate, named
    // feature rather than a side effect of a default column value.
    .filter((e) => hostingSpaceId({ spaceId: e.space_id, hostSpaceId: e.host_space_id }, root) === spaceId)
  const segments = await Promise.all(
    rows.map(async (e) => {
      const ids = await listEventCrmMemberIds(e.id, { strict: true })
      return {
        key: `event:${e.id}`,
        label: `${e.title || 'Event'} RSVPs`,
        profileIds: [...ids],
      } satisfies BroadcastSegment
    }),
  )
  return segments.filter((s) => s.profileIds.length > 0)
}

/**
 * The composer's segment list for one Space: members always first (even when empty, so the
 * summary line can say so honestly), then paid tiers, then the Space's circles, then its
 * upcoming events' RSVPs. Caller gates space-manage first. A send passes `strict`, and `only`
 * (the keys it needs) so a list it does not use cannot hold it up.
 */
export async function loadSpaceBroadcastSegments(
  spaceId: string,
  options: AudienceReadOptions & { only?: readonly string[] } = {},
): Promise<BroadcastSegment[]> {
  const wants = (start: string) => !options.only || options.only.some((k) => k.startsWith(start))
  const part = (start: string, read: (id: string) => Promise<BroadcastSegment[]>) =>
    wants(start) ? orEmpty(read(spaceId), [], options) : []
  const [memberIds, tiers, circles, events] = await Promise.all([
    wants(MEMBERS_SEGMENT_KEY) ? listActiveSpaceMemberIds(spaceId, options) : [],
    part('tier:', readTierSegments),
    part('circle:', readCircleSegments),
    part('event:', readEventSegments),
  ])
  return [
    { key: MEMBERS_SEGMENT_KEY, label: 'All space members', profileIds: [...memberIds] },
    ...tiers,
    ...circles,
    ...events,
  ]
}

/**
 * SEND-TIME RESOLUTION: re-load the segments and union the selected keys server-side, so
 * the action never trusts a client-supplied id list (ADR-274). Unknown keys resolve to
 * nothing; no keys defaults to all members. A read that fails THROWS (AudienceReadError): the
 * caller must stop, because a short list looks exactly like a whole one.
 */
export async function resolveSpaceBroadcastAudience(
  spaceId: string,
  selectedKeys: readonly string[],
): Promise<string[]> {
  const keys = selectedKeys.length > 0 ? selectedKeys : [MEMBERS_SEGMENT_KEY]
  const journeyKeys = keys.filter((k) => JOURNEY_KEY_RE.test(k))
  const listedKeys = keys.filter((k) => !JOURNEY_KEY_RE.test(k))
  const [listed, journeys] = await Promise.all([
    listedKeys.length > 0 ? loadSpaceBroadcastSegments(spaceId, { strict: true, only: listedKeys }).then((s) => unionSegmentIds(s, listedKeys)) : [],
    Promise.all(journeyKeys.map((k) => readJourneyEnrolleeIds(spaceId, k))),
  ])
  return [...new Set([...listed, ...journeys.flat()])]
}

const JOURNEY_KEY_RE = /^journey:[A-Za-z0-9_-]{1,64}(?::(?:in_progress|finished))?$/

/** The profile ids enrolled in one Journey of THIS Space, for a `journey:<id>[:state]` key. The plan is
 *  re-read with `space_id = spaceId`, so a key naming another Space's Journey (or none) is nobody.
 *  A read that fails throws. */
async function readJourneyEnrolleeIds(spaceId: string, key: string): Promise<string[]> {
  const [, planId, state] = key.split(':') as [string, string, string | undefined]
  const { data: plan, error } = await db().from('journey_plans').select('id').eq('id', planId).eq('space_id', spaceId).maybeSingle()
  if (error) throw new AudienceReadError('Journey')
  if (!plan) return []
  const rows = (await readEveryRow('Journey list', () =>
    db().from('journey_enrollments').select('id, profile_id, completed_at').eq('plan_id', planId))) as { profile_id: string; completed_at: string | null }[]
  return [
    ...new Set(
      rows
        .filter((r) => (state === 'finished' ? !!r.completed_at : state === 'in_progress' ? !r.completed_at : true))
        .map((r) => r.profile_id),
    ),
  ]
}

/**
 * Which scope-spine coordinates a send should carry, derived from the SELECTED segments
 * (ADR-831: log where it happened). Exactly one circle selected and nothing wider →
 * scope_kind 'circle'; exactly one event and nothing wider → 'event'; anything else is a
 * space-wide send: scope NULL, carried by the conversation's space_id lane alone
 * ('space' is deliberately NOT a scope_kind — the spine treats the space as tenancy).
 */
export function scopeForSelection(
  selectedKeys: readonly string[],
): { kind: 'circle' | 'event'; id: string } | null {
  const keys = [...new Set(selectedKeys)]
  if (keys.length !== 1) return null
  const only = keys[0]!
  const m = /^(circle|event):(.+)$/.exec(only)
  if (!m) return null
  return { kind: m[1] as 'circle' | 'event', id: m[2]! }
}
