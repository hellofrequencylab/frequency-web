// The Practices, Journeys and upcoming events a member can share into a post (LIVE-682, the composer's
// Share kind; events LIVE-4893). An event is one the member said Going to and that has not started yet;
// event_rsvps is read on the same service reader, pinned to the caller's profileId like the Journeys.
// Practices read through the SESSION client, so RLS hands back only the caller's own rows. Journeys
// cannot: journey_enrollments is a deny-all table (RLS on, no policies), so the session read always
// came back empty and the composer never offered a Journey (LIVE-2356). The caller passes a
// service reader, and every read here is pinned to the caller's own profileId. The share is a link,
// and the target page keeps governing who can open it.

import { createClient } from '@/lib/supabase/server'
import { upcomingEventFloor } from '@/lib/events/upcoming-floor'

import type { Shareable } from './share-line'

export type { Shareable }

/** A client that can read journey_enrollments (the service client). Typed loosely on purpose. */
type EnrollmentReader = Pick<Awaited<ReturnType<typeof createClient>>, 'from'>

export async function listShareablesFor(profileId: string, enrollments: EnrollmentReader): Promise<Shareable[]> {
  const supabase = await createClient()
  const [{ data: practices }, { data: journeys }, { data: rsvps }] = await Promise.all([
    supabase
      .from('member_practices')
      .select('practice_id, practices(id, title)')
      .eq('profile_id', profileId)
      .eq('active', true)
      .order('created_at', { ascending: false })
      .limit(20),
    enrollments
      .from('journey_enrollments')
      .select('plan_id, journey_plans(slug, title)')
      .eq('profile_id', profileId)
      .order('started_at', { ascending: false })
      .limit(20),
    enrollments
      .from('event_rsvps')
      .select('event_id, approval_status, events!inner(slug, title, starts_at, status, is_cancelled, removed_at)')
      .eq('profile_id', profileId)
      .eq('status', 'going')
      .eq('events.status', 'published')
      .eq('events.is_cancelled', false)
      .is('events.removed_at', null)
      .gte('events.starts_at', upcomingEventFloor())
      .limit(20),
  ])
  const out: Shareable[] = []
  const seen = new Set<string>()
  for (const r of (practices ?? []) as unknown as Array<{ practices: { id: string; title: string | null } | null }>) {
    const p = r.practices
    if (!p?.title || seen.has(`p:${p.id}`)) continue
    seen.add(`p:${p.id}`)
    out.push({ kind: 'practice', label: p.title, href: `/practices/${p.id}` })
  }
  for (const r of (journeys ?? []) as unknown as Array<{ journey_plans: { slug: string; title: string | null } | null }>) {
    const j = r.journey_plans
    if (!j?.title || seen.has(`j:${j.slug}`)) continue
    seen.add(`j:${j.slug}`)
    out.push({ kind: 'journey', label: j.title, href: `/journeys/${j.slug}` })
  }
  type EventShare = { approval_status: string | null; events: { slug: string; title: string | null; starts_at: string } | null }
  const upcoming = ((rsvps ?? []) as unknown as EventShare[])
    // A request the host has not answered is not a seat, so it is not "I'm going" either.
    .filter((r) => r.approval_status !== 'pending' && r.events?.title && r.events.slug)
    .sort((a, b) => Date.parse(a.events!.starts_at) - Date.parse(b.events!.starts_at))
  for (const r of upcoming) {
    const e = r.events!
    if (seen.has(`e:${e.slug}`)) continue
    seen.add(`e:${e.slug}`)
    out.push({ kind: 'event', label: e.title!, href: `/events/${e.slug}` })
  }
  return out
}
