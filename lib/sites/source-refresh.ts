import 'server-only'
import type { createAdminClient } from '@/lib/supabase/admin'
import { briefError, log } from '@/lib/log'
import { readWebsitePublished } from '@/lib/spaces/website'
import { refreshSite } from './site-cache'

// A PUBLISHED WEBSITE FOLLOWS ITS EVENTS AND PRODUCTS.
//
// A website draws Events and products live, inside a cached page. Page saves and booking setup already
// refresh that page beside the write. An Event is written from some forty places and a product from a
// dozen, and none of them did, so a cancelled Event or a withdrawn product stayed on the website, on the
// free address and the connected domain alike, until the cache lapsed AND somebody had already been
// served the old page. The five-minute website job calls this instead: whatever changed since shortly
// before its last run names the sites to refresh.
//
// The window overlaps the previous run, so a late or skipped tick loses nothing and a repeat is harmless.
// A row deleted outright leaves nothing to read here, so the two delete doors (an Event in
// app/(main)/events/admin-actions.ts, a product in lib/commerce/products.ts) call refreshSpaceWebsites.
const WINDOW_MS = 12 * 60_000
const PAGE = 500
const BATCH = 100
const MAX_ROWS = 5_000

type Admin = ReturnType<typeof createAdminClient>
interface SiteRow { id: string; slug: string | null; parent_id: string | null; preferences: unknown }

async function changedSpaceIds(admin: Admin, since: string): Promise<Set<string>> {
  const ids = new Set<string>()
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await admin.from('events').select('id, space_id, host_space_id').gte('updated_at', since).order('id').range(from, from + PAGE - 1)
    if (error || !data) throw new Error('Changed Events unavailable')
    for (const row of data) for (const id of [row.space_id, row.host_space_id]) if (id) ids.add(id)
    if (data.length < PAGE) break
  }
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await admin.from('commerce_products').select('id, owner_space_id, booking_space_id').gte('updated_at', since).order('id').range(from, from + PAGE - 1)
    if (error || !data) throw new Error('Changed products unavailable')
    for (const row of data) for (const id of [row.owner_space_id, row.booking_space_id]) if (id) ids.add(id)
    if (data.length < PAGE) break
  }
  return ids
}

async function siteRows(admin: Admin, ids: readonly string[]): Promise<SiteRow[]> {
  const rows: SiteRow[] = []
  for (let from = 0; from < ids.length; from += BATCH) {
    const { data, error } = await admin.from('spaces').select('id, slug, parent_id, preferences').in('id', ids.slice(from, from + BATCH))
    if (error || !data) throw new Error('Changed websites unavailable')
    rows.push(...(data as unknown as SiteRow[]))
  }
  return rows
}

async function refreshFor(admin: Admin, ids: ReadonlySet<string>): Promise<number> {
  if (!ids.size) return 0
  const own = await siteRows(admin, [...ids])
  const parents = [...new Set(own.flatMap((row) => (row.parent_id && !ids.has(row.parent_id) ? [row.parent_id] : [])))]
  const slugs = new Set([...own, ...await siteRows(admin, parents)].flatMap((row) => (row.slug && readWebsitePublished(row.preferences) ? [row.slug] : [])))
  for (const slug of slugs) refreshSite(slug)
  return slugs.size
}

/** Refresh the published websites of these Spaces, and their Network's. For a write that leaves no changed
 *  row behind, such as a delete. Never throws: the write already happened. */
export async function refreshSpaceWebsites(admin: Admin, spaceIds: readonly (string | null | undefined)[]): Promise<number> {
  try {
    return await refreshFor(admin, new Set(spaceIds.filter((id): id is string => !!id)))
  } catch (error) {
    log.error('sites.source_refresh_failed', { error: briefError(error) })
    return 0
  }
}

/** Refresh every published website whose Events or products just changed, and its Network's website, which
 *  shows its chapters' Events. Never throws: a failed read is logged and the next run covers the gap. */
export async function refreshChangedWebsites(admin: Admin, now: Date = new Date()): Promise<number> {
  try {
    return await refreshFor(admin, await changedSpaceIds(admin, new Date(now.getTime() - WINDOW_MS).toISOString()))
  } catch (error) {
    log.error('sites.source_refresh_failed', { error: briefError(error) })
    return 0
  }
}
