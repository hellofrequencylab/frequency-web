'use server'

// Airwaves saved episodes: the two server actions a browser calls. Each resolves the signed-in
// profile HERE and passes only that id on, so a browser can read and change its own list and no
// other. A signed-out visitor gets null and keeps the list in their browser.

import { getMyProfileId } from '@/lib/auth'
import { rateLimitOk } from '@/lib/rate-limit'
import { setSavedForProfile, syncSavedForProfile, type SavedSync } from './bookmarks'

/** Bring this browser's saved episodes and the account's into agreement. null when signed out, when
 *  the request is malformed or throttled, or when the account's list cannot be reached. */
export async function syncSavedEpisodes(local: string[], base: string[]): Promise<SavedSync | null> {
  const profile = await getMyProfileId()
  if (!profile || !(await rateLimitOk('listen-saved-sync', profile, 30, '1 m', { whenUnconfigured: 'allow' }))) return null
  return syncSavedForProfile(profile, local, base)
}

/** Save or remove one episode on the signed-in account. null when signed out or on a failure. */
export async function setEpisodeSaved(id: string, saved: boolean): Promise<boolean | null> {
  const profile = await getMyProfileId()
  if (!profile || !(await rateLimitOk('listen-saved-set', profile, 120, '1 m', { whenUnconfigured: 'allow' }))) return null
  return setSavedForProfile(profile, id, saved)
}
