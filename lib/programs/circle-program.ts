// Which house Program a Circle belongs to (lib/programs/house-programs.ts), read from the database.
//
// Two small reads through the CALLER'S client, under RLS (no service role): the Circle (its slug, its
// Space and the Starter it came from) and, only when it came from one, that Starter's slug. The public
// Circle page passes the anonymous public client; the member Circle page passes the viewer's session
// client. Both already let that reader see the Circle and active Starters. Fails safe to null: a page
// without the Program line is the page as it was.

import type { SupabaseClient } from '@supabase/supabase-js'
import { programForCircle, type CircleProgram } from './house-programs'

export async function loadCircleProgram(client: SupabaseClient, circleId: string): Promise<CircleProgram | null> {
  try {
    const { data } = await client
      .from('circles')
      .select('slug, origin_template_id, space:spaces!space_id ( slug )')
      .eq('id', circleId)
      .maybeSingle()
    const row = data as { slug: string | null; origin_template_id: string | null; space: { slug: string | null } | null } | null
    if (!row) return null
    let originStarterSlug: string | null = null
    if (row.origin_template_id) {
      const { data: t } = await client.from('circle_templates').select('slug').eq('id', row.origin_template_id).maybeSingle()
      originStarterSlug = (t as { slug: string | null } | null)?.slug ?? null
    }
    return programForCircle({ slug: row.slug, spaceSlug: row.space?.slug ?? null, originStarterSlug })
  } catch {
    return null
  }
}
