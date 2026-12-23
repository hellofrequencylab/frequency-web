import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { marketplaceVisibility } from '@/lib/marketplace/visibility'
import { alertSeekersForRoom } from './housing-match-alerts'

/** Seekers who fit a room hear about it once. Held while an operator keeps Housing switched off, because the
 *  link would open nothing for them. Best-effort: the listing is already saved. */
export async function tellSeekersAboutRoom(profileId: string, room: { id: string; city: string | null }): Promise<void> {
  if (!(await marketplaceVisibility()).housing) return
  const supabase = await createClient()
  await alertSeekersForRoom(profileId, room, supabase as unknown as Parameters<typeof alertSeekersForRoom>[2])
}
