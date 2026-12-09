// A NEW SPACE'S OWN PAGE, BORN WITH ITS BLOCKS (LIVE-3126, owner 2026-12-07: "I just want the space populating the right
// blocks for this task", and no website unless one is launched on purpose).
//
// Until now nothing wrote a Space page layout at birth: /spaces/<slug> fell back to the same seven-row starter for every
// Space, whatever it was for and whatever tools it switched on. This seeds `preferences.profileLayout` once, right after
// the birth steps settle the tools, with the Space page blocks that fit it: every universal section, the tool sections
// its Focus switched on (Booking with availability, Memberships, Team), and Donate for a nonprofit. It never writes over
// a layout (or a draft) the Space already has, never touches the website, and logs an error when a Space is left
// without its page blocks, so a miss is never silent.

import type { RowDef } from '@/lib/entity-blocks/layout'
import type { SpaceFunctionKey } from './functions'
import type { SpaceType } from './types'

/** The Space page sections a new Space is born with, in page order (registry ids). `fn` names the tool a section
 *  needs switched on; `types` limits it to the Space types it is for. Link cards stays out on purpose: each card
 *  is a pick the owner makes, so it would be born empty. */
const BIRTH_SECTIONS: readonly { id: string; fn?: SpaceFunctionKey; types?: readonly SpaceType[] }[] = [
  { id: 'about' },
  { id: 'story' },
  { id: 'stats' },
  { id: 'offerings' },
  { id: 'booking', fn: 'availability' },
  { id: 'memberships', fn: 'memberships' },
  { id: 'events' },
  { id: 'practices' },
  { id: 'circles' },
  { id: 'donate', types: ['nonprofit'] },
  { id: 'team', fn: 'members' },
  { id: 'reviews' },
  { id: 'faq' },
  { id: 'contact' },
  { id: 'business' },
]

/** PURE: the rows a new Space's page is born with, one section per row, for its type and the tools it has on. */
export function birthPageRows(type: SpaceType, enabled: ReadonlySet<SpaceFunctionKey>): RowDef[] {
  return BIRTH_SECTIONS
    .filter((s) => (!s.fn || enabled.has(s.fn)) && (!s.types || s.types.includes(type)))
    .map((s, i) => ({ id: `r${i}`, columns: 1, cells: [[s.id]] }))
}

/** PURE: whether a stored Space page layout carries blocks (a saved or draft layout with at least one placed block). */
export function hasPageBlocks(preferences: unknown): boolean {
  const prefs = preferences && typeof preferences === 'object' && !Array.isArray(preferences) ? (preferences as Record<string, unknown>) : {}
  const placed = (node: unknown) => {
    const rows = node && typeof node === 'object' ? (node as { rows?: unknown }).rows : null
    return Array.isArray(rows) && rows.some((row) => Array.isArray((row as { cells?: unknown })?.cells) && ((row as { cells: unknown[] }).cells).some((stack) => Array.isArray(stack) ? stack.length > 0 : !!stack))
  }
  return placed(prefs.profileLayout) || placed(prefs.profileLayoutDraft)
}

/** PURE: whether a stored layout is still exactly the bare birth seed (one data section per row, untouched), so the
 *  standard page may replace it. Anything the owner arranged or wrote is never this. */
export function isBareBirthSeed(node: unknown): boolean {
  const rows = node && typeof node === 'object' && !Array.isArray(node) ? (node as { rows?: unknown; bench?: unknown }).rows : null
  if (!Array.isArray(rows) || !rows.length || (node as { bench?: unknown }).bench) return false
  const known = new Set(BIRTH_SECTIONS.map((s) => s.id))
  return rows.every((row) => {
    const cells = (row as { cells?: unknown })?.cells
    return Array.isArray(cells) && cells.length === 1 && Array.isArray(cells[0]) && cells[0].length === 1 && typeof cells[0][0] === 'string' && known.has(cells[0][0])
  })
}

/** THE SPACE PAGE GUARD. A new Space's page is born as the standard page (lib/spaces/standard-page.ts: the same
 *  blocks as the danieltyack Space page, with sample words) while the Space page renders from nodes; otherwise, the
 *  bare sections above. Never writes over a layout or draft the owner has; a page still holding only the bare birth
 *  seed is upgraded. Never throws. Returns whether the Space page now carries its blocks. */
export async function ensureSpacePageBlocks(spaceId: string): Promise<boolean> {
  if (!spaceId) return false
  const [{ getSpaceById, patchSpacePreferences }, { enabledFunctionKeys }, { sanitizeEntityLayout }, { sanitizeNodeLayout }, { isSpaceType }, { renderPathEnabled }, { standardPageDocument, withHostName, withOwnerWords }, { readTagline }, { log }] = await Promise.all([
    import('./store'),
    import('./profile-modules'),
    import('@/lib/entity-blocks/layout'),
    import('@/lib/entity-blocks/node-ops'),
    import('./functions'),
    import('@/lib/platform-flags'),
    import('./standard-page'),
    import('./tagline'),
    import('@/lib/log'),
  ])
  try {
    const space = await getSpaceById(spaceId)
    if (!space) return false
    const prefs = space.preferences && typeof space.preferences === 'object' ? (space.preferences as Record<string, unknown>) : {}
    const bare = isBareBirthSeed(prefs.profileLayout) && !prefs.profileLayoutDraft
    if (!bare) {
      if (hasPageBlocks(prefs)) return true
      // A layout the owner already has (flat order, a native document, a draft) is theirs: never written over.
      if (prefs.profileLayout || prefs.profileLayoutDraft) return true
    }
    const nodes = await renderPathEnabled('space_profile')
    if (bare && !nodes) return true
    const type = isSpaceType(space.type) ? space.type : 'business'
    const layout = nodes
      ? withHostName(withOwnerWords(sanitizeNodeLayout(standardPageDocument(space.brandName || space.name, space.slug), 'space'), space.brandName || space.name, await readTagline(space.id)), typeof prefs.hostName === 'string' ? prefs.hostName : null)
      : sanitizeEntityLayout({ rows: birthPageRows(type, enabledFunctionKeys({ type, entitlements: space.entitlements })) }, 'space')
    if (layout && (await patchSpacePreferences(spaceId, { profileLayout: layout }))) {
      const after = await getSpaceById(spaceId)
      if (hasPageBlocks(after?.preferences)) return true
    }
    log.error('space_launched_without_page_blocks', { spaceId })
    return false
  } catch (err) {
    log.error('space_launched_without_page_blocks', { spaceId, error: err instanceof Error ? err.message : 'unknown' })
    return false
  }
}
