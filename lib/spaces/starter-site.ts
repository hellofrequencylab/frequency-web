// A new Space's first website (LIVE-1533, SYS-8). When the owner picked a look, the Space gets that theme's
// General kit as its published site, so one theme id reaches the website, email, Spotlight and Space page and a
// loading site exists the moment the Space does. Best-effort and logged, like the rest of a Space's birth: a
// failure never blocks the Space, and the owner can pick a kit from the editor. Never replaces a website the
// Space already has (the save is written against revision 0). The kit's blocks stay flagged `sample`, so the
// editor still shows what needs the owner's words.

import { isMegaThemeId, NEW_SPACE_THEME, type MegaThemeId } from '@/lib/theme/mega-theme'
import { nextWebsiteState, publishedWebsiteSnapshot, readWebsiteEditor } from '@/lib/sites/editor/state'

/** The kit id for a theme's niche-free General kit (`default-general`, `bold-general`, ...). PURE. */
export function generalKitId(theme: MegaThemeId): string {
  return `${theme === 'frequency' ? 'default' : theme}-general`
}

/** Attach the new site's free address (`<slug>.frequencylocal.com`) to the Vercel project (VLS-04). There is no
 *  wildcard domain, so a site published without this has no certificate. Best effort and logged: a miss never
 *  undoes the publish, and `starterSiteState` keeps saying 'finishing' until the address loads. */
async function attachStarterAddress(slug: string): Promise<void> {
  const [{ requestSiteAddress }, { addSiteSubdomain }, { log }] = await Promise.all([
    import('@/lib/sites/site-address'),
    import('@/lib/sites/vercel-domains'),
    import('@/lib/log'),
  ])
  const asked = await requestSiteAddress(slug, addSiteSubdomain)
  if (!asked.requested) log.warn('starter_site_address_not_requested', { slug, error: asked.error })
}

/** Publish the General kit of `theme` as a new Space's first website. Returns whether it landed. */
export async function publishStarterSite(spaceId: string, theme: string | null | undefined): Promise<boolean> {
  if (!spaceId || !isMegaThemeId(theme)) return false
  try {
    const [{ loadKit }, { applyKit }, { config }, { getSpaceById, saveStarterWebsiteState }, { refreshSite }] = await Promise.all([
      import('@/lib/sites/kits/registry'),
      import('@/lib/sites/kits/apply'),
      import('@/lib/page-editor/config'),
      import('@/lib/spaces/store'),
      import('@/lib/sites/site-cache'),
    ])
    const kit = await loadKit(generalKitId(theme))
    if (!kit) return false
    const applied = applyKit({ theme: kit.theme, pages: [] }, kit, 'replace', (type) => config.components[type]?.defaultProps)
    if (!applied.ok) { console.error(`[starter-site] ${kit.id}: ${applied.error}`); return false }
    const space = await getSpaceById(spaceId)
    // CyberWitch's wall and founder are shot in each neon: the site opens on the Space's own (ONE ACCENT, 2026-11-05).
    const cw = theme === 'cyberwitch' ? await import('@/lib/theme/cyberwitch') : null
    const neon = cw?.cyberwitchAccentId(space?.brandAccent) ?? null
    const cwSnapshot = cw && neon ? cw.withCyberWitchAccentPhotos(applied.snapshot, neon) : applied.snapshot
    // Mindless's paint photos are treated in each accent: a Pink Space opens on the pink hero.
    const ml = theme === 'mindless' ? await import('@/lib/theme/mindless') : null
    const paint = ml?.mindlessAccentId(space?.brandAccent) ?? null
    const snapshot = ml && paint ? ml.withMindlessAccentPhotos(cwSnapshot, paint) : cwSnapshot
    const state = nextWebsiteState({ v: 1, revision: 0, draft: snapshot, published: null, versions: [] }, snapshot, true, 'Frequency')
    const landed = await saveStarterWebsiteState(spaceId, state)
    if (landed) {
      if (space) {
        refreshSite(space.slug)
        await attachStarterAddress(space.slug)
      }
    }
    return landed
  } catch (err) {
    console.error('[starter-site] could not publish the starter website', err)
    return false
  }
}

/** PURE: whether a Space's stored preferences serve a FULL website: a published site in the look the Space wears, with
 *  at least one page and blocks on every page. The test the launch guard below holds every new Space to. */
export function hasFullBlocks(preferences: unknown): boolean {
  const site = publishedWebsiteSnapshot(preferences)
  return !!site && site.pages.length > 0 && site.pages.every((p) => Array.isArray(p.doc?.content) && p.doc.content.length > 0)
}

/** THE LAUNCH GUARD (LIVE-3126, owner 2026-12-07: "Don't ever launch a space without full blocks"). Every road that
 *  makes a Space ends here, picked look or not: the Space wears `theme` (the house default when none was picked) and
 *  its General kit is published with every page's blocks. A Space that already serves a full website is left alone,
 *  and an owner's own website is never replaced (publishStarterSite writes against revision 0). When the picked look
 *  has no starter kit this road may publish (a private theme) and nothing is saved yet, the Space opens in the house
 *  default instead of empty. Never throws; a Space that still ends without full blocks is logged as an error, so a
 *  miss is never silent. Returns whether the Space now serves its full blocks. */
export async function ensureFullBlocks(spaceId: string, theme: string | null | undefined): Promise<boolean> {
  if (!spaceId) return false
  const wanted: MegaThemeId = isMegaThemeId(theme) ? theme : NEW_SPACE_THEME
  const [{ getSpaceById }, { log }] = await Promise.all([import('@/lib/spaces/store'), import('@/lib/log')])
  const preferences = async () => (await getSpaceById(spaceId))?.preferences
  const full = async () => hasFullBlocks(await preferences())
  try {
    if (await full()) return true
    await publishStarterSite(spaceId, wanted)
    if (await full()) return true
    // The site landed but the look did not (a theme write that failed earlier): dress the Space once more.
    const { applyMegaTheme } = await import('@/lib/theme/apply-mega-theme')
    if (readWebsiteEditor(await preferences())) {
      await applyMegaTheme(spaceId, wanted).catch(() => null)
      if (await full()) return true
    } else if (wanted !== NEW_SPACE_THEME && !(await import('@/lib/sites/kits/registry').then((m) => m.loadKit(generalKitId(wanted))).catch(() => null))) {
      // Only a look with no General kit falls back; a picked look that has one is never swapped for the default.
      const dressed = await applyMegaTheme(spaceId, NEW_SPACE_THEME).catch(() => null)
      if (dressed?.ok && (await publishStarterSite(spaceId, NEW_SPACE_THEME)) && (await full())) {
        log.warn('space_blocks_fell_back_to_default', { spaceId, theme: wanted })
        return true
      }
    }
    log.error('space_launched_without_full_blocks', { spaceId, theme: wanted })
    return false
  } catch (err) {
    log.error('space_launched_without_full_blocks', { spaceId, theme: wanted, error: err instanceof Error ? err.message : 'unknown' })
    return false
  }
}
