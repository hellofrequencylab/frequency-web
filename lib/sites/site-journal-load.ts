import 'server-only'
import { cache } from 'react'
import { getSpaceById } from '@/lib/spaces/store'
import { spaceFunctionDef, spaceFunctionEnabled, type SpaceFunctionKey } from '@/lib/spaces/functions'
import { getSpacePractices } from '@/lib/spaces/content-data'
import { createPublicClient } from '@/lib/supabase/public'
import { readFeedRpc } from '@/lib/feed/load-feed'
import { siteJournalFrom, type SiteJournalEntry, type SiteJournalWallRow } from './site-journal'

// The server half of lib/sites/site-journal.ts (LIVE-3883): a Space's journal entries for its website. The wall is
// read with the PUBLIC client, never the cookie one, so the site shows exactly what a stranger may read
// (space_wall_feed is gated in the database by private.can_read_space_wall; a members-only wall comes back empty and
// the journal has no posts). Journeys and Practices come through the reader the Space page already trusts, published
// rows only. Every read is FAIL-SAFE to empty, and the whole load is request-cached so the block and the reading page
// share one round.

/** How far back the wall is read for announcements: the feed's own cap. */
const WALL_READ = 100

async function readPublicAnnouncements(spaceId: string): Promise<SiteJournalWallRow[] | null> {
  try {
    const res = await createPublicClient().rpc('space_wall_feed', { _space_id: spaceId, _limit: WALL_READ })
    const loaded = readFeedRpc<SiteJournalWallRow>('space_wall_feed', res)
    return loaded.kind === 'ok' ? loaded.items : null
  } catch {
    return null
  }
}

export const loadSiteJournal = cache(async (spaceId: string): Promise<SiteJournalEntry[]> => {
  try {
    const space = await getSpaceById(spaceId)
    if (!space) return []
    const on = (fn: SpaceFunctionKey) => {
      const def = spaceFunctionDef(fn)
      return def ? spaceFunctionEnabled(space, def) : false
    }
    const switches = { journeys: on('journeys'), practices: on('practices') }
    const [wall, practices] = await Promise.all([
      readPublicAnnouncements(spaceId),
      switches.journeys || switches.practices ? getSpacePractices(spaceId).catch(() => null) : Promise.resolve(null),
    ])
    return siteJournalFrom({ wall, practices, switches })
  } catch {
    return []
  }
})

/** One entry by its site slug, or null when this Space has no such piece. */
export async function readSiteJournalEntry(spaceId: string, slug: string): Promise<SiteJournalEntry | null> {
  return (await loadSiteJournal(spaceId)).find((e) => e.slug === slug) ?? null
}
