import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'

// THE FIRST EVENT AFTER GO LIVE (LIVE-3512, owner 2026-12-11 "implement all of this"): 6 of the 10 Spaces made in the
// 14 days to 2026-12-11 had never put an event on the calendar, and nothing after Go live asked them to. The Spotlight's
// published screen now leads with one ask, "Put your first event on the calendar", while the Space the person owns has
// no event. Read with the admin client but only for a Space this profile owns, so it never says anything about anyone
// else's Space.

interface FirstEventAsk {
  /** The /events/new address that opens the event form for this Space and comes back to it. */
  href: string
  spaceName: string
}

/** The ask when this owner's Space (by slug) has no event yet; null once it has one, or when it is not theirs. */
export async function firstEventAsk(profileId: string, slug: string | null): Promise<FirstEventAsk | null> {
  if (!slug) return null
  const admin = createAdminClient()
  const { data: space } = await admin.from('spaces').select('id, slug, name, owner_profile_id').eq('slug', slug).maybeSingle()
  if (!space || space.owner_profile_id !== profileId) return null
  const { count, error } = await admin
    .from('events')
    .select('id', { count: 'exact', head: true })
    .or(`space_id.eq.${space.id},host_space_id.eq.${space.id}`)
    .is('removed_at', null)
  if (error || (count ?? 0) > 0) return null
  const back = `/spaces/${encodeURIComponent(space.slug as string)}`
  return {
    href: `/events/new?space=${encodeURIComponent(space.id as string)}&return=${encodeURIComponent(back)}`,
    spaceName: (space.name as string | null) ?? 'your Space',
  }
}
