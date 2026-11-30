import 'server-only'
import { listOperatedSpaces } from '@/lib/spaces/operated'
import { getSpaceById, loadRootSpaceId } from '@/lib/spaces/store'
import type { NeedsYouSpace } from './needs-you-core'

// THE CONSOLE'S SPACES (LIVE-2534, then SCAN-1400). Which Spaces the Console's Today rolls up: the
// Frequency root Space, which listOperatedSpaces leaves out on purpose ("you can't run the platform")
// but which is where the Frequency team's own Plans live, then every Space the viewer owns or is an
// admin of. The Console Work page used to read this through its own rollup; Today reads it through the
// one needs-you model (lib/work/needs-you.ts), so this file is only the scope now.
//
// authz-delegated: only called behind the Console's staff gate (requireAdmin on /admin/today), so adding
// the root Space here never widens who sees it. listOperatedSpaces reads the signed-in viewer's own
// profile id, never a request value.

/** More than this and Today would be a report, not a to-do list. */
const MAX_SPACES = 25

export async function consoleSpaces(
  viewerId: string,
  includeRoot: boolean,
): Promise<{ spaces: (NeedsYouSpace & { timeZone?: string | null })[]; rootId: string | null }> {
  const [operated, rootId] = await Promise.all([listOperatedSpaces(viewerId), includeRoot ? loadRootSpaceId() : Promise.resolve(null)])
  const spaces: (NeedsYouSpace & { timeZone?: string | null })[] = []
  if (rootId) {
    const root = await getSpaceById(rootId)
    if (root) spaces.push({ id: root.id, slug: root.slug, name: root.brandName ?? root.name, timeZone: root.timeZone })
  }
  for (const s of operated) if (!spaces.some((x) => x.id === s.id)) spaces.push({ id: s.id, slug: s.slug, name: s.name })
  return { spaces: spaces.slice(0, MAX_SPACES), rootId }
}
