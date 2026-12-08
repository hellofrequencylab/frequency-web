import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'

// WHERE A RETIRED SPACE CIRCLE'S LINKS GO (ADR-1938, LIVE-2080).
//
// Every Space used to carry a built-in Circle. The cutover migration (20270346029500) archived them
// all, and 20270346029600 dropped the flag and kept each slug in public.retired_space_circles, so a
// link anyone saved, printed or shared still resolves: /circles/<slug> and /discover/circles/<slug|id> 308 to the Space's
// own page. Only a Space Circle is forwarded; any other archived Circle keeps its 404. The platform root
// lends no Space page, so its Circle (if one ever existed) is not forwarded either.
//
// 🔴 THE SPACE HOME, NEVER THE COMMUNITY TAB (SCAN-1558). These forwards first pointed at
// /spaces/<slug>/community, the wall that replaced the Circle. Two weeks later SCAN-1271 made an empty
// tab say noindex, and most walls are empty, so every old Circle URL Google had ranked (The Group SD,
// The Group Encinitas, Oceanside, La Jolla...) 308'd onto a page that asked to be dropped, and Google
// dropped them. A 308 carries ranking only to an indexable page, so it lands on the Space profile:
// indexable, in the sitemap, and one tap from the wall.
//
// 🔴 ANY ARCHIVED LISTED CIRCLE OF A SPACE FORWARDS TOO (SCAN-1561). The Space Circle cutover was not the
// only archive. The Group realign archived its sub-Circles (Woman Within, Sunday Dance Jam, Swami's Beach
// Gathering, Breath & Sound by the Sea, Coaches Club...) once their meetups moved onto the chapter Spaces,
// and those slugs were never written to retired_space_circles. Every one of them had been a public
// /discover/circles page in the sitemap, and every one turned into a bare 404, so Google dropped them and
// the links people shared went nowhere. An archived Circle that was LISTED (never unlisted, so its page and
// its Space were already public) and belongs to a real Space now 308s to that Space's profile, exactly
// like a retired Space Circle. Drafts, unlisted Circles and the platform root's Circles keep their 404.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The Space page a retired Space Circle's, or an archived listed Circle's, old URL now lives at; null otherwise. */
export const retiredSpaceCircleHome = cache(async (slugOrId: string): Promise<string | null> => {
  if (!slugOrId) return null
  try {
    const { data } = await createAdminClient()
      .from('retired_space_circles')
      .select('space:spaces!space_id ( slug, type )')
      .eq(UUID.test(slugOrId) ? 'circle_id' : 'slug', slugOrId)
      .maybeSingle()
    const space =
      (data as { space: SpaceRef | null } | null)?.space ?? (await archivedListedCircleSpace(slugOrId))
    if (!space?.slug || space.type === 'root') return null
    return `/spaces/${space.slug}`
  } catch {
    return null
  }
})

type SpaceRef = { slug: string | null; type: string | null }

/** The Space of an ARCHIVED, LISTED Circle (SCAN-1561), or null. Never a draft, unlisted or live Circle. */
async function archivedListedCircleSpace(slugOrId: string): Promise<SpaceRef | null> {
  const { data } = await createAdminClient()
    .from('circles')
    .select('space:spaces!space_id ( slug, type )')
    .eq(UUID.test(slugOrId) ? 'id' : 'slug', slugOrId)
    .eq('status', 'archived')
    .eq('unlisted', false)
    .maybeSingle()
  return (data as { space: SpaceRef | null } | null)?.space ?? null
}

/** The retired Space Circle ids a Space still owns (archived rows the owner's raw Circle list would
 *  otherwise show as one more room). Empty on any error: the row is archived either way. */
export const retiredSpaceCircleIds = cache(async (spaceId: string | null | undefined): Promise<Set<string>> => {
  if (!spaceId) return new Set()
  try {
    const { data } = await createAdminClient().from('retired_space_circles').select('circle_id').eq('space_id', spaceId)
    return new Set(((data ?? []) as { circle_id: string }[]).map((r) => r.circle_id))
  } catch {
    return new Set()
  }
})
