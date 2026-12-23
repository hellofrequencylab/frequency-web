'use server'

// HYG-264: a person read a changed AI-search guidance page and accepts it as the new baseline, so the
// weekly watch can notice the NEXT change. Janitor only; the id must be one of the watched pages.

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/admin/guard'
import { GUIDANCE_SOURCES } from '@/lib/ai/discovery-guidance-watch'
import { markGuidanceReviewed } from '@/lib/ai/discovery-guidance-store'
import { resolveGuidanceFinding } from '@/lib/site-watch/run'
import { z } from 'zod'
import { parseInput } from '@/lib/validation'

const input = z.object({ id: z.enum(GUIDANCE_SOURCES.map((source) => source.id) as [string, ...string[]]) })

export async function markGuidanceReviewedAction(formData: FormData): Promise<void> {
  await requireAdmin('janitor')
  const { id } = parseInput(input, { id: formData.get('id') })
  await markGuidanceReviewed(id)
  // The next morning's run would resolve it; close it now so the page reflects the click.
  await resolveGuidanceFinding(id)
  revalidatePath('/admin/site-watch')
}
