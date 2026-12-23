import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { savedEpisodes } from './saved'
import { cleanSavedIds, planSavedSync, SAVED_LIMIT } from './saved-sync'

// Airwaves saved episodes on the account (supabase/migrations/20270402090000_airwaves_saved_episodes.sql).
// SERVICE-ROLE only, like every Airwaves table: the caller passes the signed-in profile id it resolved
// itself, and every statement here is scoped to that id. A saved row is a pointer and grants nothing:
// playback is rechecked by lib/airwaves/saved.ts and by the media door.
//
// Every function FAILS SOFT to null: where the table is not there yet, or a read fails, the caller
// keeps working from the browser's own list and says so.

// eslint-disable-next-line no-restricted-syntax -- airwaves_saved_episodes is a proposed table, not in lib/database.types.ts yet (untyped seam, ADR-246)
const db = () => createAdminClient() as unknown as SupabaseClient

/** What Listen shows for a saved episode it can no longer play: the names it was saved under. */
interface SavedLabel {
  title: string | null
  show: string | null
}

export interface SavedSync {
  /** The account's saved episode ids, oldest save first. */
  ids: string[]
  labels: Record<string, SavedLabel>
  /** True when the account is at its limit and a save from this device could not be added. */
  full: boolean
}

type SavedRow = { recording_id: string; title: string | null; show_title: string | null }

async function listSaved(profileId: string): Promise<SavedRow[] | null> {
  try {
    const { data, error } = await db()
      .from('airwaves_saved_episodes')
      .select('recording_id, title, show_title')
      .eq('profile_id', profileId)
      .order('saved_at', { ascending: true })
      .order('recording_id', { ascending: true })
      .limit(SAVED_LIMIT)
    return error || !data ? null : (data as SavedRow[])
  } catch {
    return null
  }
}

/** Save ids for a profile. The names are read by the SERVER from episodes this profile can play right
 *  now; an id it cannot play is still kept as a bare pointer (it may come back). Returns how many the
 *  account refused because it is full, or null on a failure. */
async function saveIds(profileId: string, ids: string[]): Promise<number | null> {
  let refused = 0
  for (let at = 0; at < ids.length; at += 8) {
    const batch = ids.slice(at, at + 8)
    const playable = (await savedEpisodes(profileId, batch)) ?? []
    for (const id of batch) {
      const episode = playable.find((item) => item.id === id)
      try {
        const { data, error } = await db().rpc('airwaves_save_episode', {
          p_profile: profileId,
          p_recording: id,
          p_title: episode?.title ?? null,
          p_show_title: episode?.dateLabel || null,
        })
        if (error) return null
        if (data !== true) refused += 1
      } catch {
        return null
      }
    }
  }
  return refused
}

async function removeIds(profileId: string, ids: string[]): Promise<boolean> {
  if (!ids.length) return true
  try {
    const { error } = await db().from('airwaves_saved_episodes').delete().eq('profile_id', profileId).in('recording_id', ids)
    return !error
  } catch {
    return false
  }
}

/** The most new saves one sync sends up. More wait in the browser for the next sync. */
const SYNC_UPLOAD_BATCH = 40

/**
 * Bring one device and the account into agreement and return the account's list. `local` and `base`
 * come from the browser and are untrusted: they are narrowed to recording ids, they can only add or
 * remove pointers on the caller's OWN list, and they never decide what plays.
 */
export async function syncSavedForProfile(profileId: string, local: unknown, base: unknown): Promise<SavedSync | null> {
  const here = cleanSavedIds(local)
  const agreed = cleanSavedIds(base)
  if (!profileId || !here || !agreed) return null
  const before = await listSaved(profileId)
  if (!before) return null

  const plan = planSavedSync(here, agreed, before.map((row) => row.recording_id))
  let full = false
  if (plan.remove.length && !(await removeIds(profileId, plan.remove))) return null
  if (plan.upload.length) {
    const refused = await saveIds(profileId, plan.upload.slice(0, SYNC_UPLOAD_BATCH))
    if (refused == null) return null
    full = refused > 0
  }

  const rows = plan.remove.length || plan.upload.length ? await listSaved(profileId) : before
  if (!rows) return null
  return {
    ids: rows.map((row) => row.recording_id),
    labels: Object.fromEntries(rows.map((row) => [row.recording_id, { title: row.title, show: row.show_title }])),
    full,
  }
}

/** Save or remove one episode on the account. True when the account now matches the request, false
 *  when it is full, null on a failure or a malformed id. Saving twice keeps one row. */
export async function setSavedForProfile(profileId: string, id: unknown, saved: unknown): Promise<boolean | null> {
  const ids = cleanSavedIds([id], 1)
  if (!profileId || !ids?.length || typeof saved !== 'boolean') return null
  if (!saved) return (await removeIds(profileId, ids)) ? true : null
  const refused = await saveIds(profileId, ids)
  return refused == null ? null : refused === 0
}
