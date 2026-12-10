'use server'

// HYG-264: a person read a changed AI-search guidance page and accepts it as the new baseline, so the
// weekly watch can notice the NEXT change. Janitor only; the id must be one of the watched pages.

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/admin/guard'
import { createAdminClient } from '@/lib/supabase/admin'
import { GUIDANCE_SOURCES } from '@/lib/ai/discovery-guidance-watch'
import { markGuidanceReviewed } from '@/lib/ai/discovery-guidance-store'

export async function markGuidanceReviewedAction(formData: FormData): Promise<void> {
  await requireAdmin('janitor')
  const id = String(formData.get('id') ?? '')
  if (!GUIDANCE_SOURCES.some((source) => source.id === id)) return
  await markGuidanceReviewed(id)
  // The next morning's run would resolve it; close it now so the page reflects the click.
  const db = createAdminClient() as unknown as { from: (t: string) => { update: (row: Record<string, unknown>) => { eq: (c: string, v: string) => PromiseLike<unknown> } } }
  await db.from('site_watch_findings').update({ status: 'resolved', resolved_at: new Date().toISOString() }).eq('fingerprint', `guidance:review:${id}`)
  revalidatePath('/admin/site-watch')
}
