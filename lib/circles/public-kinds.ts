// The shelf of each public Circle for /discover/circles (SCAN-1580). Kept out of lib/discover.ts so the
// shared discover read ladder keeps its own small import list.
import { createPublicClient } from '@/lib/supabase/public'
import { circleKind, type CircleKind } from '@/lib/circles/kind'

/** Which shelf each public Circle sits on (lib/circles/kind.ts), so /discover/circles can group them the
 *  same way /circles does: Community first, then House, then local Spaces (owner ruling 2026-12-09).
 *  `public_circles` carries no Space, so this is one anon read of the same listed rows. Null when the
 *  read fails: the page then falls back to one flat list rather than guessing a shelf. */
export async function getPublicCircleKinds(ids: string[]): Promise<Map<string, CircleKind> | null> {
  if (ids.length === 0) return new Map()
  const supabase = createPublicClient()
  const { data, error } = await supabase
    .from('circles')
    .select('id, slug, featured_at, hub_id, space:spaces!space_id ( slug, type )')
    .in('id', ids)
  if (error || !data) return null
  const kinds = new Map<string, CircleKind>()
  for (const row of data as unknown as {
    id: string
    slug: string
    featured_at: string | null
    hub_id: string | null
    space: { slug: string | null; type: string | null } | null
  }[]) {
    kinds.set(
      row.id,
      circleKind({ slug: row.slug, spaceType: row.space?.type, spaceSlug: row.space?.slug, featuredAt: row.featured_at, hubId: row.hub_id }),
    )
  }
  return kinds
}
