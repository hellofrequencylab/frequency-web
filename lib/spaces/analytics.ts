// Entity-profile analytics — the first telemetry on a Space profile (/spaces/<slug>).
//
// Operators need to see how a profile PERFORMS (views, CTA clicks). Rather than stand up a
// new table, this rides the EXISTING semantic engagement ledger (lib/engagement/events.ts →
// `engagement_events`): the same SOURCE → LEDGER → RULES spine every other named business
// event uses (practice.verified, circle.joined, event.posted, …). We add two named event
// types in that taxonomy and tag each with the `space_id` so a later operator read can slice
// "how did THIS profile perform" the same way the engagement dashboard already slices props
// (engagement_prop_counts reads from the row's `context` jsonb — lib/analytics/dashboard.ts).
//
// WHY `context.space_id` and NOT a new column: `engagement_events.context` is the table's
// purpose-built per-source jsonb detail bag (node id, peer, location, …). A Space id drops in
// cleanly there and is immediately queryable via the existing prop-count RPC, so this needs
// NO migration — the codebase rule for "the jsonb bag fits" (mirrors node_capture stashing
// `nodeId` in context). The dotted event-type names join the existing `space.*` / `*.verb`
// namespace convention.
//
// FAIL-SAFE BY CONTRACT: every function here swallows its own errors and resolves void. A
// telemetry write must NEVER throw into, or block, a render. Callers fire-and-forget (`void`).
// Server-only: routes through recordEngagementEvent, which uses the service-role admin client.

import { cache } from 'react'
import type { ProfileCoachingEvidence } from '@/lib/ai/coaching-evidence'
import { recordEngagementEvent } from '@/lib/engagement/events'
import { createAdminClient } from '@/lib/supabase/admin'

/** The ledger event types this surface emits, in the existing dotted `space.*` taxonomy. */
const PROFILE_VIEW = 'space.profile_view'
const CTA_CLICK = 'space.cta_click'

// 2026-09-05 (scan2 L9-07): the two recorders above had no reader. The header says "a later operator
// read can slice ... the same way the engagement dashboard already slices props"; that read is
// getSpaceProfileStats below, rendered on the Space Home dashboard (components/spaces/dashboard).
// It counts rows for ONE space rather than calling engagement_prop_counts: that RPC returns the top
// N spaces by count, so a space outside the top N would read as zero, which is the wrong answer for
// "how did THIS profile perform". Same ledger, same admin client, same `context.spaceId` key.

/** The per-space profile read-out the Space Home dashboard shows. Counts are over the trailing
 *  window; a profile view is already one bucket per (viewer, day) at write time. */
interface SpaceProfileStats {
  windowDays: number
  profileViews: number
  ctaClicks: number
}

/** Count one event type for one space since `since`. Unknown on a read error (and the error is
 *  logged, never thrown into the dashboard). */
async function countSpaceEvents(eventType: string, spaceId: string, since: string, through: string): Promise<number | null> {
  const { count, error } = await createAdminClient()
    .from('engagement_events')
    .select('id', { count: 'exact', head: true })
    .eq('event_type', eventType)
    .eq('context->>spaceId', spaceId)
    .gte('created_at', since)
    .lt('created_at', through)
  if (error) {
    console.error(`[spaces/analytics] count ${eventType} failed:`, error.message)
    return null
  }
  return count
}

/**
 * Read how a Space profile performed over the trailing window: profile views (one per viewer per
 * day) and primary-button clicks. Server-only (admin client); the caller gates on manage access,
 * exactly as every other read on the Space Home dashboard does. Fail-safe: zeros, never a throw.
 *
 * NO PAGE CALLS THIS since 2026-11-16: its one caller, the old Space dashboard
 * (components/spaces/dashboard/space-dashboard.tsx), was deleted (SCAN-1240). It stays because its
 * tests are what pin the event-type, space and window binding of the shared count read below.
 */
export async function getSpaceProfileStats(spaceId: string, windowDays = 30): Promise<SpaceProfileStats> {
  const evidence = await getSpaceProfileEvidence(spaceId, windowDays)
  return { windowDays: evidence.windowDays, profileViews: evidence.profileViews ?? 0, ctaClicks: evidence.ctaClicks ?? 0 }
}

/** Status-aware evidence for coaching. Query failure is unknown, never a zero-performance claim.
 * Read through the existing Space manage gate. cache collapses the card + dashboard stats reads. */
export const getSpaceProfileEvidence = cache(async (spaceId: string, windowDays = 30): Promise<ProfileCoachingEvidence> => {
  const days = Number.isFinite(windowDays) && windowDays > 0 ? Math.max(1, Math.floor(windowDays)) : 30
  // One clock reading keeps all sources on the same half-open window.
  const end = Date.now()
  const observedThrough = new Date(end).toISOString()
  const observedFrom = new Date(end - days * 86_400_000).toISOString()
  const empty = { windowDays: days, observedFrom, observedThrough, profileViews: null, ctaClicks: null }
  if (!spaceId) return empty
  try {
    const safeCount = async (type: string) => {
      try { return await countSpaceEvents(type, spaceId, observedFrom, observedThrough) }
      catch (error) { console.error('[spaces/analytics] evidence unavailable:', error); return null }
    }
    const [profileViews, ctaClicks] = await Promise.all([safeCount(PROFILE_VIEW), safeCount(CTA_CLICK)])
    return { ...empty, profileViews, ctaClicks }
  } catch (err) {
    console.error('[spaces/analytics] getSpaceProfileEvidence failed:', err)
    return empty
  }
})

/**
 * Record one profile-VIEW of a Space, deduped to once per (space, viewer, day).
 *
 * Fire-and-forget from the profile layout as a non-blocking side effect (`void recordSpaceProfileView(...)`):
 * it never throws and never awaits into the render path. The daily idempotency key keeps a
 * single member reloading a profile (or its tabs) from inflating the count to one bucket per
 * day; `viewerProfileId` is the actor when signed in, else null (anonymous views still count).
 */
export async function recordSpaceProfileView(
  spaceId: string,
  viewerProfileId: string | null = null,
): Promise<void> {
  if (!spaceId) return
  try {
    // One view bucket per (space, viewer, UTC day). An anonymous viewer collapses to a single
    // daily bucket per space — coarse but honest, and never forges a per-member count.
    const day = new Date().toISOString().slice(0, 10) // YYYY-MM-DD (UTC)
    await recordEngagementEvent({
      idempotencyKey: `space_view:${spaceId}:${viewerProfileId ?? 'anon'}:${day}`,
      source: 'web',
      eventType: PROFILE_VIEW,
      actorProfileId: viewerProfileId,
      context: { spaceId },
    })
  } catch (err) {
    // Telemetry is best-effort: a ledger hiccup must not surface on the profile.
    console.error('[spaces/analytics] recordSpaceProfileView failed:', err)
  }
}

/**
 * Record one primary-CTA click on a Space profile, tagged with `space_id`.
 *
 * Wired into the entity profile's primary CTA (Epic 1.11): the session-list CTA renders through the
 * EntityCtaLink client wrapper, which fires recordSpaceCtaClickAction (the thin 'use server' seam in
 * analytics-actions.ts) fire-and-forget on click, then navigates. Each click is its own row. Fail-safe
 * and fire-and-forget like the view: it never throws into, or blocks, the click path.
 */
export async function recordSpaceCtaClick(
  spaceId: string,
  viewerProfileId: string | null = null,
  clickNonce?: string,
): Promise<void> {
  if (!spaceId) return
  try {
    // CTA clicks are intent signals, not once-per-day milestones, so each click is its own row:
    // a per-request random key makes every recorded click distinct (no idempotency collapse).
    const nonce = clickNonce ?? globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`
    await recordEngagementEvent({
      // A proof nonce is global to that rendered CTA, not actor-scoped: retries from a changed
      // session still collapse to one event and one automation dispatch.
      idempotencyKey: clickNonce
        ? `space_cta:${spaceId}:proof:${nonce}`
        : `space_cta:${spaceId}:${viewerProfileId ?? 'anon'}:${nonce}`,
      source: 'web',
      eventType: CTA_CLICK,
      actorProfileId: viewerProfileId,
      context: { spaceId },
    })
  } catch (err) {
    console.error('[spaces/analytics] recordSpaceCtaClick failed:', err)
  }
}

/**
 * Fire the profile-VIEW exactly once for THIS request, then return immediately.
 *
 * The layout calls `void trackSpaceProfileViewOnce(...)` as a non-blocking side effect. Two
 * dedup layers stack: the Next.js layout itself does not re-render on tab navigation within a
 * profile (so switching tabs never re-fires from here), and `React.cache` collapses any repeat
 * call in the SAME request to one — so even a retry or a second reader can't double-fire. The
 * cached function returns void synchronously-fast (it kicks off the write but does not await it),
 * so the render is never blocked on the ledger round-trip. Keyed by (spaceId, viewerProfileId)
 * so distinct viewers in one request would each count (the request is per-viewer in practice).
 */
export const trackSpaceProfileViewOnce = cache((spaceId: string, viewerProfileId: string | null): void => {
  // Fire-and-forget: kick the recorder off without awaiting. The recorder is itself fail-safe.
  void recordSpaceProfileView(spaceId, viewerProfileId)
})
