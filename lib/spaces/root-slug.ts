import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'

/** The Frequency root Space's handle (`type = 'root'`), whose calendar and Plans the platform console
 *  draws. Cached for the process. Null when it cannot be read, so a page can say so instead of guessing. */
let cache: string | null | undefined
export async function getRootSpaceSlug(): Promise<string | null> {
  if (cache !== undefined) return cache
  try {
    const { data } = (await createAdminClient().from('spaces').select('slug').eq('type', 'root').maybeSingle()) as {
      data: { slug?: string } | null
    }
    cache = data?.slug ?? null
  } catch {
    return null
  }
  return cache
}
