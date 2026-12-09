// Which house Program a Circle belongs to (lib/programs/house-programs.ts), read from the database.
//
// Two small reads on the service-role client: the Circle (its slug, its Space and the Starter it came
// from) and, only when it came from one, that Starter's slug. Fails safe to null: a page without the
// Program line is the page as it was. Server-only.

import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'
import { programForCircle, type CircleProgram } from './house-programs'

export const loadCircleProgram = cache(async (circleId: string): Promise<CircleProgram | null> => {
  try {
    const admin = createAdminClient()
    const { data } = await admin
      .from('circles')
      .select('slug, origin_template_id, spaces:space_id(slug)')
      .eq('id', circleId)
      .maybeSingle()
    const row = data as { slug: string | null; origin_template_id: string | null; spaces: { slug: string | null } | null } | null
    if (!row) return null
    let originStarterSlug: string | null = null
    if (row.origin_template_id) {
      const { data: t } = await admin.from('circle_templates').select('slug').eq('id', row.origin_template_id).maybeSingle()
      originStarterSlug = (t as { slug: string | null } | null)?.slug ?? null
    }
    return programForCircle({ slug: row.slug, spaceSlug: row.spaces?.slug ?? null, originStarterSlug })
  } catch {
    return null
  }
})
