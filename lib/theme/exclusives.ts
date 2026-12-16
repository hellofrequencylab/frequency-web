import 'server-only'
import { createPublicClient } from '@/lib/supabase/public'
import type { SoldThemes } from '@/lib/theme/site-style'

// EXCLUSIVE THEME LICENCES (LIVE-4200, owner 2026-12-16: "someone can purchase it as an exclusive theme for themselves.
// This is a buy once and it's taken out of the library"). Design: docs/THEME-EXCLUSIVES.md.
//
// The table public.theme_exclusives (migration 20270350100000) records each hold, sale and refund. This module is the one
// reader of which themes are sold: public.sold_site_themes() returns theme id and owning Space id, nothing else, so the
// anon client may call it from any page or save.

/** Every sold theme, as theme id to the owning Space id, or null when the read did not deliver. A caller that saves a theme
 *  treats null as "cannot check" and refuses, so an outage never lets a second Space take a sold theme. */
async function loadSoldThemes(): Promise<Map<string, string | null> | null> {
  try {
    const { data, error } = await createPublicClient().rpc('sold_site_themes')
    if (error || !Array.isArray(data)) {
      // Fail closed, loudly: every save refuses while this is false, and the log says why.
      console.error('[theme-exclusives] sold_site_themes read failed', error?.message ?? 'no rows array')
      return null
    }
    return new Map(data.map((row) => [row.theme_id, row.space_id]))
  } catch (err) {
    console.error('[theme-exclusives] sold_site_themes read threw', err instanceof Error ? err.message : String(err))
    return null
  }
}

/** The `sold` argument of mayWearTheme for one saving Space, or null when the sold list could not be read. */
export async function soldThemesFor(spaceId: string): Promise<SoldThemes | null> {
  const themes = await loadSoldThemes()
  return themes ? { themes, spaceId } : null
}
