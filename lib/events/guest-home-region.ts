import { LAUNCH_HOME_REGION_SLUG } from '@/lib/onboarding/home-region'

// A GUEST WHO JOINS GETS A HOME REGION (LIVE-3236).
//
// The Thursday "This week" email matches profiles.nexus_region_id to events.scope_region_id
// (lib/this-week-reads.ts). The beta join writes that region from the town a person types
// (LIVE-3226), but a guest who turns an RSVP into an account through /sign-in never sees that
// step, so they would join and then hear nothing. The seat they just claimed already says where
// they go out: when it is for an event in the launch region, that region becomes their home.
//
// NARROW ON PURPOSE. Only the launch region is ever written, because it is the only region with a
// weekly calendar behind it; a seat at an event scoped anywhere else writes nothing. A region the
// member already has is never replaced.
//
// SESSION CLIENT, like every other post-sign-in claim (lib/auth/post-sign-in.ts): a member may
// read their own claimed seats and set their own home region, so no elevated client is needed.
// Best-effort: it sits on the login path and never throws.

type Rows<T> = Promise<{ data: T[] | null }>
type One<T> = Promise<{ data: T | null }>

/** The chained reads and the one write this module makes, and nothing else (ADR-246). */
export type HomeRegionClient = {
  from: (table: string) => {
    select: (cols: string) => {
      eq: (col: string, val: unknown) => {
        maybeSingle: () => One<Record<string, unknown>>
        limit: (n: number) => Rows<Record<string, unknown>>
      }
      in: (col: string, vals: string[]) => Rows<Record<string, unknown>>
    }
    update: (values: Record<string, unknown>) => {
      eq: (col: string, val: unknown) => { is: (col: string, val: null) => Promise<unknown> }
    }
  }
}

/** The launch region's id when any of these events is scoped to it, else null. Pure. */
export function launchRegionFromSeats(
  events: readonly { scope_region_id: string | null }[],
  launchRegionId: string | null,
): string | null {
  if (!launchRegionId) return null
  return events.some((e) => e.scope_region_id === launchRegionId) ? launchRegionId : null
}

export async function setHomeRegionFromClaimedSeats(session: HomeRegionClient, profileId: string): Promise<void> {
  try {
    const { data: profile } = await session.from('profiles').select('nexus_region_id').eq('id', profileId).maybeSingle()
    if (!profile || profile.nexus_region_id) return

    const { data: seats } = await session.from('event_rsvps').select('event_id').eq('guest_claimed_by', profileId).limit(50)
    const eventIds = [...new Set((seats ?? []).map((s) => String(s.event_id)))]
    if (!eventIds.length) return

    const { data: region } = await session.from('nexus_regions').select('id').eq('slug', LAUNCH_HOME_REGION_SLUG).maybeSingle()
    const { data: events } = await session.from('events').select('scope_region_id').in('id', eventIds)
    const regionId = launchRegionFromSeats(
      (events ?? []) as { scope_region_id: string | null }[],
      region ? String(region.id) : null,
    )
    if (!regionId) return

    await session.from('profiles').update({ nexus_region_id: regionId }).eq('id', profileId).is('nexus_region_id', null)
  } catch (e) {
    console.error('[guest-home-region]', e instanceof Error ? e.message : String(e))
  }
}
