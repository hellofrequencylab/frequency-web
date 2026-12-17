// WHICH THEMES HAVE A PUBLIC PAGE (SCAN-1642). One list, read by the page route (/themes/[theme]), the theme
// kit component and the sitemap, so a theme that gets a page is advertised to search engines in the same change.
// Before, the sitemap carried a hand-written list and Craftsman, Co-Work and Celestial went live with pages that
// no sitemap named. PURE: no React, no CSS, no Supabase, so app/sitemap.ts can import it without pulling a page in.

import { SITE_THEMES, SITE_THEME_DEFS } from '@/lib/theme/site-style'
import { themeLibraryEntry, themeSlug } from '@/lib/themes/library'

/** Every theme with a kit page, in definition order. Nocturne (midnight), New World, Services, CyberWitch, Mindless
 *  and Honey (free-human) are left out: each has its own feature page under /themes. */
export const THEME_KIT_PAGE_IDS = SITE_THEME_DEFS.filter((d) => SITE_THEMES.some((t) => t.id === d.id))
  .map((t) => t.id)
  .filter((id) => id !== 'midnight' && id !== 'new-world' && id !== 'services' && id !== 'cyberwitch' && id !== 'mindless' && id !== 'free-human')

/** Kit pages with their own static route under app/(marketing)/themes/, which wins over the shared template. */
const OWN_ROUTE_IDS: ReadonlySet<string> = new Set(['designer', 'network-kit', 'temple-kit', 'new-world', 'services', 'cyberwitch', 'mindless'])

/** The kit pages the shared /themes/[theme] template renders, as URL slugs (its generateStaticParams). A theme with no
 *  library entry has no page there (the route 404s it), so it is left out here too and never reaches the sitemap. */
export function themeKitTemplateSlugs(): string[] {
  return THEME_KIT_PAGE_IDS.filter((id: string) => !OWN_ROUTE_IDS.has(id) && themeLibraryEntry(id) !== null).map((id) => themeSlug(id))
}
