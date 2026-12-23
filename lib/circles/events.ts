// Starter Circles — one-click event tie-ins. Generates the standing rhythm (the
// midweek Circle Meetup + the Weekend Gathering) as dated Events scoped to the
// Circle, mirroring lib/journeys/runs.ts setPhaseEvent. Single events for now;
// the Host can set them to recur in the event editor. Server-only (admin client;
// the action layer checks Host ownership).
//
// authz-delegated: generateCircleEvents is caller-trusted (ADR-274). Its only
// caller, generateCircleEventsAction (app/(main)/circles/remix-actions.ts),
// loads the circle and throws unless circle.host_id === the caller before
// invoking, so the Host-ownership gate lives at the call site.

import { dayInZone } from '@/lib/time/zone'
import { createAdminClient } from '@/lib/supabase/admin'
import { spaceIdForCircle } from '@/lib/circles/store'

/** A sensible default start for a generated event when the Host gives no date:
 *  N days out at a fixed hour (Meetup midweek evening, Gathering weekend late
 *  morning). The Host edits these in the event editor. */
function defaultDate(daysOut: number, hour: number): string {
  // An event start is its wall clock kept as UTC parts, so the day is the home zone's and the hour is
  // written as is. The server's own zone never enters it.
  const d = new Date(`${dayInZone()}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + daysOut)
  d.setUTCHours(hour, 0, 0, 0)
  return d.toISOString()
}

function eventSlug(kind: string, circleId: string): string {
  return `${kind}-${circleId.slice(0, 8)}-${Math.random().toString(36).slice(2, 6)}`
}

interface GenerateEventsInput {
  circleId: string
  hostId: string
  circleName: string
  /** ISO start for the first Meetup; defaults to ~7 days out, 6pm. */
  meetupAt?: string
  /** ISO start for the first Gathering; defaults to ~9 days out, 11am. */
  gatheringAt?: string
  meetupNote?: string
  gatheringNote?: string
}

interface GeneratedEvents {
  meetupId: string | null
  gatheringId: string | null
}

export async function generateCircleEvents(input: GenerateEventsInput): Promise<GeneratedEvents> {
  const admin = createAdminClient()
  // A circle's events belong to the circle's Space too (ADR-857) — derive once for both writes.
  // Null (personal circle / any miss) omits the stamp, and the insert default keeps root.
  const circleSpaceId = await spaceIdForCircle(input.circleId)

  const make = async (kind: 'meetup' | 'gathering', title: string, startsAt: string, description: string): Promise<string | null> => {
    const { data, error } = await admin
      .from('events')
      .insert({
        title,
        description,
        scope_id: input.circleId,
        scope_type: 'circle',
        starts_at: new Date(startsAt).toISOString(),
        host_id: input.hostId,
        slug: eventSlug(kind, input.circleId),
        ...(circleSpaceId ? { space_id: circleSpaceId } : {}),
        // space_id is trigger-defaulted and reads as required in the generated
        // types (ADR-246); cast past it like the other circle/event writes.
      } as never)
      .select('id')
      .maybeSingle()
    if (error || !data) return null
    return String((data as { id: string }).id)
  }

  const meetupId = await make(
    'meetup',
    `${input.circleName}: Circle Meetup`,
    input.meetupAt ?? defaultDate(7, 18),
    input.meetupNote || 'The standing midweek Circle Meetup. Get known, check in, do the thing.',
  )
  const gatheringId = await make(
    'gathering',
    `${input.circleName}: Weekend Gathering`,
    input.gatheringAt ?? defaultDate(9, 11),
    input.gatheringNote || 'The standing Weekend Gathering. The main event, in person.',
  )

  return { meetupId, gatheringId }
}
