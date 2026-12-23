import { createAdminClient } from '@/lib/supabase/admin'
import { distanceKm } from '@/lib/distance'
import { pointFromGeog } from '@/lib/events/geo'
import { AudienceReadError, orEmpty, readEveryRow, readRowsForIds, type AudienceReadOptions } from '@/lib/audience/read-every-row'

// Event Dispatch audience resolver (ADR-255 / EVENTS-REWORK A2).
//
// The owner's rule: an Event Dispatch reaches the event's GUESTS + the hosting
// CIRCLE (these get a PUSH), plus the SURROUNDING AREA as a passive, resonance-
// gated FEED surface — "the feed of people close by who have resonance." So the
// PUSH fan-out (resolveEventDispatchAudience) is the union of:
//
//   1. Guests        — event_rsvps with status going/maybe/waitlist and muted=false
//                       (the per-event mute is honoured, ADR-255).
//   2. Hosting Circle — every active member of the event's Circle, when the event
//                       is Circle-scoped (scope_type='circle', scope_id=<circle>).
//
// The surrounding-area "bleed" is NOT pushed (pushing unsolicited to nearby
// strangers is spam). It surfaces in the FEED only, and only to nearby members who
// RESONATE with the host — viewerInEventDispatchArea (below) is the gate, called
// per feed render with the viewer's orbit. Each member's home radius decides "how
// local," and resonance decides "who," so proximity alone never surfaces an event.
//
// The push set is a fan-out audience (who gets a push), NOT a visibility grant: the
// downstream send-gate still applies each member's notification prefs, quiet hours
// and consent at drain time (lib/queue/handlers.ts → sendPushToProfile), and the
// feed read path re-checks event visibility so a private event never leaks.
//
// events.geog / event_rsvps.muted are in lib/database.types.ts now, so this runs on
// the typed admin client directly.


/**
 * Resolve the deduplicated PUSH recipient set for an Event Dispatch fan-out:
 * guests (non-muted) ∪ hosting-Circle members. The surrounding-area bleed is NOT
 * here — it is a resonance-gated FEED surface (viewerInEventDispatchArea), never a
 * push, so this resolver only covers the people directly tied to the event.
 *
 * Both lists are read whole, page by page (LIVE-4813): one request returns at most 1,000 rows, so a
 * larger Circle quietly lost everyone past that. `strict` is for a send, where a list that cannot be
 * read throws and the host is told; without it a failure on either source returns what the other
 * produced.
 */
export async function resolveEventDispatchAudience(
  eventId: string,
  options: AudienceReadOptions = {},
): Promise<string[]> {
  const admin = createAdminClient()
  const ids = async (what: string, query: () => unknown) =>
    idsOf(await orEmpty(readEveryRow(what, query), [], options), 'profile_id')

  // 1. Guests — going/maybe/waitlist, per-event mute honoured.
  const guests = await ids('guest list', () =>
    admin
      .from('event_rsvps')
      .select('id, profile_id')
      .eq('event_id', eventId)
      .eq('muted', false)
      .neq('approval_status', 'pending') // not let in yet: a host's message can carry the venue
      .in('status', ['going', 'maybe', 'waitlist']),
  )

  // 2. Hosting Circle — active members of the event's Circle (when Circle-scoped).
  const { data: event, error } = await admin.from('events').select('scope_type, scope_id').eq('id', eventId).maybeSingle()
  if (error && options.strict) throw new AudienceReadError('event')
  const circleId = event?.scope_type === 'circle' ? event.scope_id : null
  const members = circleId
    ? await ids('Circle', () => admin.from('memberships').select('id, profile_id').eq('circle_id', circleId).eq('status', 'active'))
    : []

  return [...new Set([...guests, ...members])]
}

/**
 * Does this viewer have a live, non-muted RSVP to the event? The "guest reach"
 * leg of the feed gate — a guest sees an Event Dispatch even outside their Circle
 * or radius. event_rsvps.muted is untyped, so this runs on the untyped handle.
 */
export async function viewerHasActiveRsvp(
  eventId: string,
  profileId: string,
): Promise<boolean> {
  const admin = createAdminClient()
  const { data } = await admin
    .from('event_rsvps')
    .select('id')
    .eq('event_id', eventId)
    .eq('profile_id', profileId)
    .eq('muted', false)
    .neq('approval_status', 'pending') // not let in yet: a host's message can carry the venue
    .in('status', ['going', 'maybe', 'waitlist'])
    .maybeSingle()
  return !!data
}

/**
 * The subset of `eventIds` this viewer holds a live, non-muted RSVP to. The batched
 * form of viewerHasActiveRsvp (LIVE-179, ADR-1242): the feed's lead-Dispatch pick used
 * to ask the single-event question once per candidate, serially, up to eight round
 * trips; now it asks once for every candidate the area gate missed. Same table, same
 * filters, keyed `.in('event_id', …)`. Empty for an empty id list without a read.
 */
export async function viewerActiveRsvpEventIds(
  eventIds: string[],
  profileId: string,
): Promise<Set<string>> {
  const ids = [...new Set(eventIds.filter(Boolean))]
  if (ids.length === 0) return new Set()
  const admin = createAdminClient()
  const { data } = await admin
    .from('event_rsvps')
    .select('event_id')
    .in('event_id', ids)
    .eq('profile_id', profileId)
    .eq('muted', false)
    .neq('approval_status', 'pending') // not let in yet: a host's message can carry the venue
    .in('status', ['going', 'maybe', 'waitlist'])
  return new Set(((data ?? []) as { event_id: string | null }[]).map((r) => r.event_id).filter((id): id is string => !!id))
}

/** The event fields the feed gate needs (read once on the admin client). */
export interface EventDispatchTarget {
  id: string
  slug: string | null
  visibility: string | null
  scope_type: string | null
  scope_id: string | null
  host_id: string | null
  geog: unknown
}

/** The viewer context the feed gate needs (resolved once per feed render). */
export interface DispatchViewerContext {
  profileId: string | null
  circleIds: string[]
  regionId: string | null
  /**
   * The viewer's DISPATCH reach on the three tiers above a Circle, for
   * `viewerInDispatchAudience` below. Derived: hubs from the viewer's circles,
   * nexuses from those hubs, spaces from their active `space_members` rows plus
   * the spaces they own (an owner holds no `space_members` row — ADR-858).
   *
   * These are REQUIRED rather than optional on purpose. A caller that forgets one
   * shows the viewer FEWER dispatches, never someone else's: an absent list is an
   * empty list, and an empty list matches nothing. Optional fields would have made
   * `undefined` mean "unknown", and the only safe reading of unknown here is none.
   */
  hubIds: string[]
  nexusIds: string[]
  spaceIds: string[]
  /** Journey plans the viewer is enrolled in: a Journey Dispatch reaches its enrollees (SCAN-1165). */
  journeyPlanIds: string[]
  /** Member home + "how local" radius, when set (the geo-bleed reach). */
  home: { lat: number; lng: number; radiusM: number } | null
  /**
   * Profile IDs the viewer resonates with (their orbit, lib/connections/resonance).
   * The surrounding-area bleed surfaces an event in this viewer's feed only when the
   * event's host is in this set — "the feed of people close by who have resonance."
   */
  resonantHostIds: Set<string>
}

/**
 * Can this viewer READ the event? Mirrors the events "visibility-aware read" RLS /
 * can_read_event() (migration 20260625010000) so the feed — which fetches event
 * dispatches on the admin client (RLS bypassed) — never surfaces an event the
 * viewer couldn't see. Private events + drafts are host-only: a private event
 * never bleeds into the surrounding area.
 */
function viewerCanReadEvent(
  event: EventDispatchTarget,
  viewer: DispatchViewerContext,
): boolean {
  const v = event.visibility ?? 'circle_only'
  if (v === 'public' || v === 'unlisted') return true
  if (viewer.profileId && event.host_id === viewer.profileId) return true
  if (v === 'circle_only') {
    if (event.scope_type === 'circle' && event.scope_id) {
      return viewer.circleIds.includes(event.scope_id)
    }
    if (event.scope_type === 'region' && event.scope_id) {
      return viewer.regionId != null && event.scope_id === viewer.regionId
    }
  }
  // private / draft / anything else → host-only (handled above).
  return false
}

/**
 * Should this Event Dispatch SURFACE in this viewer's feed? Leak-guarded: the
 * viewer must first be able to read the event, then be in its Dispatch audience —
 * the hosting Circle (for a Circle event) or the surrounding area (their home is
 * within their own feed radius of the event point). Public/unlisted events still
 * require the in-area / Circle reach so a public event across the country doesn't
 * blanket every member's feed; that's the "bleed into the surrounding area" rule.
 *
 * Guest membership (an explicit RSVP) is checked separately by the caller when it
 * already has the viewer's RSVP in hand; this predicate covers the Circle + geo
 * reach, which is what the feed reads without a per-viewer RSVP lookup.
 */
export function viewerInEventDispatchArea(
  event: EventDispatchTarget,
  viewer: DispatchViewerContext,
): boolean {
  if (!viewerCanReadEvent(event, viewer)) return false

  // The host always sees their own Dispatch.
  if (viewer.profileId && event.host_id === viewer.profileId) return true

  // Hosting-Circle member.
  if (event.scope_type === 'circle' && event.scope_id && viewer.circleIds.includes(event.scope_id)) {
    return true
  }

  // Surrounding-area bleed: a NEARBY member sees the Dispatch only when they also
  // RESONATE with the host (the host is in their orbit) — "the feed of people close
  // by who have resonance." Proximity alone never surfaces an event to a stranger.
  // Distance uses the member's OWN radius (their "how local" setting), so each
  // member controls how far events reach them; resonance decides who.
  const point = pointFromGeog(event.geog)
  if (point && viewer.home && event.host_id && viewer.resonantHostIds.has(event.host_id)) {
    const within = distanceKm(point.lat, point.lng, viewer.home.lat, viewer.home.lng)
    if (within <= viewer.home.radiusM / 1000) return true
  }

  return false
}

// ── THE DISPATCH AUDIENCE GATE (the one the feed card did not have) ──────────────────────────────
//
// 🔴 READ THIS BEFORE SIMPLIFYING IT AWAY. Until this predicate existed, the feed's lead-Dispatch
// card applied NO audience check at all. `dispatchCandidates` in components/feed/feed-list.tsx
// selected the newest published rows with only `status` + `hidden_at` filters, and `pickLeadDispatch`
// returned the first non-event row to WHOEVER was looking:
//
//     if (row.dispatch_type !== 'event') { return toDispatchItem(row, null) }
//
// So a Space Dispatch — `audience_scope: 'space'`, written for that Space's paying members by
// lib/spaces/dispatch.ts — would have rendered as the lead card in EVERY member's feed, labelled
// with the Space's name. The same held for a circle / hub / nexus Dispatch. It never fired only
// because `dispatches` has never held a row in production, which is luck, not a gate.
//
// The irony is that the file already knew the rule. The comment above `nearestPublicEvent`, three
// lines from the leak, says it outright: "The admin client bypasses RLS, so this banner must
// re-apply the public listing gate itself … Without these, a private / draft / circle-only /
// standalone event would surface in every member's feed." That reasoning was applied to the EVENT
// banner and to `dispatch_type === 'event'` rows, and never to the dispatch's own audience.
//
// lib/dispatches.ts:17 (`getRecentDispatchesForProfile`, the right-rail reader) has always filtered
// correctly, by fanning one query per reach tier. This is the SAME rule as a pure predicate, so the
// two surfaces cannot drift: the rail filters in SQL, the feed card filters in code over a bounded
// candidate window, and both answer the same question the same way. If you change the reach rule,
// change it in both places — `lib/events/dispatch-audience.test.ts` pins this half.
//
// FAIL-CLOSED on every axis: an unknown `audience_scope`, a scoped row with no `audience_id`, and a
// signed-out viewer all resolve to `false`.

/** The audience fields the gate reads off a candidate dispatch row. */
export interface DispatchAudienceTarget {
  audience_scope: string | null
  audience_id: string | null
  author_id?: string | null
}

/**
 * May this viewer see this Dispatch at all?
 *
 * The reach rule, mirroring `getRecentDispatchesForProfile`:
 *   • the AUTHOR always sees their own;
 *   • `global`  reaches everyone (staff / janitor announcements);
 *   • `circle`  reaches members of that circle;
 *   • `hub`     reaches members of a circle in that hub;
 *   • `nexus`   reaches members of a hub in that nexus;
 *   • `space`   reaches a Space's active members and its owner;
 *   • `journey` reaches a Journey's enrollees.
 *
 * This is the AUDIENCE question only. An Event Dispatch has a second, narrower gate on top of it
 * (`viewerInEventDispatchArea` — readability plus guest / hosting-Circle / resonant-area reach), and
 * the caller applies both: audience first, because it is pure and free, then the event gate.
 */
export function viewerInDispatchAudience(
  row: DispatchAudienceTarget,
  viewer: DispatchViewerContext,
): boolean {
  if (viewer.profileId && row.author_id && row.author_id === viewer.profileId) return true

  const scope = row.audience_scope ?? ''
  if (scope === 'global') return true

  // Every remaining scope is id-keyed, so a row without an id reaches nobody.
  const id = row.audience_id
  if (!id) return false

  switch (scope) {
    case 'circle': return viewer.circleIds.includes(id)
    case 'hub': return viewer.hubIds.includes(id)
    case 'nexus': return viewer.nexusIds.includes(id)
    case 'space': return viewer.spaceIds.includes(id)
    case 'journey': return viewer.journeyPlanIds.includes(id)
    default: return false
  }
}

// ── OPENING A DISPATCH (LIVE-4640) ───────────────────────────────────────────────────────────────
//
// An event update is stored with audience_scope 'global' (its reach is the event, recorded in
// event_dispatches), and the detail page used to serve any published row by id. So a private
// event's update, and a Circle's or Space's Dispatch, opened for whoever held the link. These are
// the same rules as above, asked for a row by row read.

/** What the open gate reads off a Dispatch row. */
export interface OpenableDispatch extends DispatchAudienceTarget {
  id: string
  dispatch_type: string | null
}

const EVENT_TARGET = 'id, slug, visibility, scope_type, scope_id, host_id, geog'
const idsOf = (rows: unknown, key: string): string[] => [
  ...new Set(((rows ?? []) as Record<string, unknown>[]).map((r) => r[key]).filter((v): v is string => typeof v === 'string' && v.length > 0)),
]

/** The viewer's Dispatch reach. A failed read is an empty list, so it shows less, never more. */
async function readViewerReach(profileId: string): Promise<DispatchViewerContext> {
  const admin = createAdminClient()
  const [circles, profile, spaces, owned, journeys] = await Promise.all([
    admin.from('memberships').select('circle_id').eq('profile_id', profileId).eq('status', 'active'),
    admin.from('profiles').select('nexus_region_id').eq('id', profileId).maybeSingle(),
    admin.from('space_members').select('space_id').eq('profile_id', profileId).eq('status', 'active'),
    admin.from('spaces').select('id').eq('owner_profile_id', profileId),
    admin.from('journey_enrollments').select('plan_id').eq('profile_id', profileId),
  ])
  const circleIds = idsOf(circles.data, 'circle_id')
  const hubIds = circleIds.length ? idsOf((await admin.from('circles').select('hub_id').in('id', circleIds)).data, 'hub_id') : []
  const nexusIds = hubIds.length ? idsOf((await admin.from('hubs').select('nexus_id').in('id', hubIds)).data, 'nexus_id') : []
  return {
    profileId, circleIds, hubIds, nexusIds,
    spaceIds: [...new Set([...idsOf(spaces.data, 'space_id'), ...idsOf(owned.data, 'id')])],
    journeyPlanIds: idsOf(journeys.data, 'plan_id'),
    regionId: (profile.data as { nexus_region_id: string | null } | null)?.nexus_region_id ?? null,
    home: null,
    resonantHostIds: new Set(),
  }
}

/**
 * The ids of `rows` this viewer may open. An ordinary Dispatch follows its own audience. An event
 * update follows its event: whoever can read the event, holds a live RSVP, or runs it. An event
 * update whose event cannot be found opens for its author only.
 */
export async function openableDispatchIds(rows: OpenableDispatch[], profileId: string | null): Promise<Set<string>> {
  const open = new Set<string>()
  if (!rows.length) return open
  if (!profileId) return new Set(rows.filter((r) => r.dispatch_type !== 'event' && r.audience_scope === 'global').map((r) => r.id))
  const viewer = await readViewerReach(profileId)
  const updates: OpenableDispatch[] = []
  for (const row of rows) {
    if (row.author_id === profileId) open.add(row.id)
    else if (row.dispatch_type === 'event') updates.push(row)
    else if (viewerInDispatchAudience(row, viewer)) open.add(row.id)
  }
  if (!updates.length) return open

  const admin = createAdminClient()
  const { data } = await admin.from('event_dispatches').select(`dispatch_id, event:events!event_id ( ${EVENT_TARGET} )`).in('dispatch_id', updates.map((r) => r.id))
  const closed: { dispatchId: string; eventId: string }[] = []
  for (const link of (data ?? []) as unknown as { dispatch_id: string | null; event: EventDispatchTarget | EventDispatchTarget[] | null }[]) {
    const event = Array.isArray(link.event) ? link.event[0] : link.event
    if (!link.dispatch_id || !event) continue
    if (viewerCanReadEvent(event, viewer)) open.add(link.dispatch_id)
    else closed.push({ dispatchId: link.dispatch_id, eventId: event.id })
  }
  if (!closed.length) return open
  const eventIds = closed.map((c) => c.eventId)
  const [rsvps, cohosting] = await Promise.all([
    viewerActiveRsvpEventIds(eventIds, profileId),
    admin.from('event_cohosts').select('event_id').in('event_id', eventIds).eq('profile_id', profileId).eq('status', 'accepted'),
  ])
  const runs = new Set(idsOf(cohosting.data, 'event_id'))
  for (const c of closed) if (rsvps.has(c.eventId) || runs.has(c.eventId)) open.add(c.dispatchId)
  return open
}

// ── LISTING AN EVENT ON SOMEONE'S PROFILE (LIVE-4821) ────────────────────────────────────────────

/** What a list of someone else's events is judged by. */
export interface ListableEvent {
  id: string
  status: string | null
  removed_at: string | null
  visibility: string | null
  scope_type: string | null
  scope_id: string | null
  host_id: string | null
}

/**
 * The ids of `rows` that may be shown to this viewer in a list. The event page's own rule: public for
 * anyone, members only for the Circle, and private, draft or removed for the people who run it. An
 * unlisted event opens for whoever has the link, so a list names it only to its guests and hosts.
 * A read that fails shows less, never more.
 */
export async function listableEventIds(rows: ListableEvent[], profileId: string | null): Promise<Set<string>> {
  const live = (e: ListableEvent) => (e.status ?? 'published') === 'published' && !e.removed_at
  const open = new Set(rows.filter((e) => live(e) && e.visibility === 'public').map((e) => e.id))
  const rest = rows.filter((e) => !open.has(e.id))
  if (!profileId || !rest.length) return open

  const viewer = await readViewerReach(profileId)
  const ids = rest.map((e) => e.id)
  const admin = createAdminClient()
  const [guest, runs] = await Promise.all([
    orEmpty(readRowsForIds('RSVPs', ids, (part) => admin.from('event_rsvps').select('event_id').in('event_id', part).eq('profile_id', profileId).neq('approval_status', 'pending').in('status', ['going', 'maybe', 'waitlist'])), []),
    orEmpty(readRowsForIds('hosts', ids, (part) => admin.from('event_cohosts').select('event_id').in('event_id', part).eq('profile_id', profileId).eq('status', 'accepted')), []),
  ])
  const answered = new Set(idsOf(guest, 'event_id'))
  const cohosts = new Set(idsOf(runs, 'event_id'))
  for (const e of rest) {
    if (e.host_id === profileId || cohosts.has(e.id)) open.add(e.id)
    else if (!live(e)) continue
    else if (e.visibility === 'unlisted' ? answered.has(e.id) : viewerCanReadEvent({ ...e, slug: null, geog: null }, viewer)) open.add(e.id)
  }
  return open
}

/** May this viewer open one published Dispatch? The likes, comments and votes on it ask the same. */
export async function viewerMayOpenDispatch(dispatchId: string, profileId: string | null): Promise<boolean> {
  const { data, error } = await createAdminClient().from('dispatches').select('id, dispatch_type, audience_scope, audience_id, author_id')
    .eq('id', dispatchId).eq('status', 'published').is('hidden_at', null).maybeSingle()
  if (error || !data) return false
  return (await openableDispatchIds([data], profileId)).has(dispatchId)
}

/** The newest event updates meant for this member: events they answered, and their own Circles' events. */
export async function memberEventDispatchIds(profileId: string, circleIds: string[], limit = 20): Promise<string[]> {
  const admin = createAdminClient()
  const { data: rsvps } = await admin.from('event_rsvps').select('event_id').eq('profile_id', profileId).eq('muted', false)
    .neq('approval_status', 'pending') // not let in yet: a host's message can carry the venue
    .in('status', ['going', 'maybe', 'waitlist']).order('created_at', { ascending: false }).limit(150)
  const eventIds = idsOf(rsvps, 'event_id')
  const newest = (select: string) => admin.from('event_dispatches').select(select).not('dispatch_id', 'is', null).order('created_at', { ascending: false }).limit(limit)
  const [answered, circle] = await Promise.all([
    eventIds.length ? newest('dispatch_id').in('event_id', eventIds) : null,
    circleIds.length
      ? newest('dispatch_id, event:events!event_id!inner ( scope_type, scope_id, visibility )').eq('event.scope_type', 'circle')
          .in('event.scope_id', circleIds).in('event.visibility', ['public', 'unlisted', 'circle_only'])
      : null,
  ])
  return [...new Set([...idsOf(answered?.data, 'dispatch_id'), ...idsOf(circle?.data, 'dispatch_id')])]
}
