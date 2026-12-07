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

/** THE SPACE PAGE GUARD. Seed a new Space's page with its blocks (above) unless it already has a layout. Never
 *  throws. Returns whether the Space page now carries its blocks. */
export async function ensureSpacePageBlocks(spaceId: string): Promise<boolean> {
  if (!spaceId) return false
  const [{ getSpaceById, patchSpacePreferences }, { enabledFunctionKeys }, { sanitizeEntityLayout }, { isSpaceType }, { log }] = await Promise.all([
    import('./store'),
    import('./profile-modules'),
    import('@/lib/entity-blocks/layout'),
    import('./functions'),
    import('@/lib/log'),
  ])
  try {
    const space = await getSpaceById(spaceId)
    if (!space) return false
    const prefs = space.preferences && typeof space.preferences === 'object' ? (space.preferences as Record<string, unknown>) : {}
    if (hasPageBlocks(prefs)) return true
    // A layout the owner already has (flat order, a native document) is theirs: never written over.
    if (prefs.profileLayout || prefs.profileLayoutDraft) return true
    const type = isSpaceType(space.type) ? space.type : 'business'
    const layout = sanitizeEntityLayout({ rows: birthPageRows(type, enabledFunctionKeys({ type, entitlements: space.entitlements })) }, 'space')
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
