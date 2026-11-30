import 'server-only'
import { createClient } from '@/lib/supabase/server'

/** The Frequency root Space's handle (`type = 'root'`), whose calendar and Plans the platform console
 *  draws. Read as the signed-in caller: the root Space is network-visible, so staff can always see it.
 *  Cached for the process once found. Null when it cannot be read, so a page can say so instead of guessing. */
let cache: string | undefined
export async function getRootSpaceSlug(): Promise<string | null> {
  if (cache) return cache
  try {
    const supabase = await createClient()
    const { data } = (await supabase.from('spaces').select('slug').eq('type', 'root').maybeSingle()) as {
      data: { slug?: string } | null
    }
    if (data?.slug) cache = data.slug
    return data?.slug ?? null
  } catch {
    return null
  }
}
