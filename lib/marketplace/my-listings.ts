import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'

// THE LISTER'S OWN LISTINGS on a board, live or not. The boards and the public pages show live rows
// only, so once a listing was closed its lister had no way back to it, and a home had no link to its
// edit page at all. Ownership is the filter: the caller passes the signed-in profile.

export interface MyListing {
  id: string
  title: string
  status: string
  takenDown: boolean
  editHref: string
}

/** Newest first. Null when the read failed, so the board can say so instead of claiming there are none. */
export async function listMyListings(profileId: string, board: 'classifieds' | 'housing'): Promise<MyListing[] | null> {
  const db = createAdminClient()
  const query =
    board === 'housing'
      ? db.from('listings').select('id, title, status, taken_down_at').eq('owner_profile_id', profileId).eq('vertical', 'housing')
      : db.from('market_listings').select('id, title, status, taken_down_at').eq('author_id', profileId)
  const { data, error } = await query.order('created_at', { ascending: false }).limit(50)
  if (error) return null
  return (data ?? []).map((r) => ({
    id: r.id,
    title: r.title,
    status: r.status,
    takenDown: !!r.taken_down_at,
    editHref: `/${board}/${r.id}/edit`,
  }))
}
