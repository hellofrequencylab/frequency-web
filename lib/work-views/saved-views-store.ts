import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { cleanViewQuery, type SavedView, type WorkViewScreen } from './saved-views'

// SAVED VIEWS, the IO half. Read and written on the caller's own session: RLS (20270350020000) returns a
// teammate their own views and the shared ones, and lets them make, change and remove only their own.

type Row = { id: string; name: string; config: unknown; shared: boolean; owner_profile_id: string }
type Q = PromiseLike<{ data: Row[] | null; error: { message: string } | null }> & {
  select: (c: string) => Q
  eq: (c: string, v: string) => Q
  order: (c: string, o: { ascending: boolean }) => Q
  limit: (n: number) => Q
}
type Untyped = {
  from: (t: 'space_work_views') => {
    select: (c: string) => Q
    insert: (r: Record<string, unknown>) => Q
    update: (r: Record<string, unknown>) => Q
    delete: () => Q
  }
}

const COLS = 'id, name, config, shared, owner_profile_id'

async function db(): Promise<Untyped> {
  return (await createClient()) as unknown as Untyped
}

/** The views this person may open on a screen: their own first, then the team's shared ones, oldest first. */
export async function listSavedViews(spaceId: string, screen: WorkViewScreen, profileId: string): Promise<SavedView[]> {
  try {
    const { data, error } = await (await db())
      .from('space_work_views')
      .select(COLS)
      .eq('space_id', spaceId)
      .eq('screen', screen)
      .order('created_at', { ascending: true })
      .limit(200)
    if (error || !data) return []
    const views = data.map((r) => ({ id: r.id, name: r.name, query: cleanViewQuery(r.config), shared: r.shared, mine: r.owner_profile_id === profileId }))
    return [...views.filter((v) => v.mine), ...views.filter((v) => !v.mine)]
  } catch {
    return []
  }
}

export async function insertSavedView(
  spaceId: string,
  screen: WorkViewScreen,
  profileId: string,
  view: { name: string; query: Record<string, string>; shared: boolean },
): Promise<string | null> {
  try {
    const { data, error } = await (await db())
      .from('space_work_views')
      .insert({ space_id: spaceId, screen, owner_profile_id: profileId, name: view.name, config: view.query, shared: view.shared })
      .select(COLS)
    return error || !data?.length ? null : data[0].id
  } catch {
    return null
  }
}

/** Share or unshare one of the caller's own views. RLS refuses anyone else's. */
export async function setSavedViewShared(spaceId: string, id: string, profileId: string, shared: boolean): Promise<boolean> {
  try {
    const { data, error } = await (await db())
      .from('space_work_views')
      .update({ shared, updated_at: new Date().toISOString() })
      .eq('space_id', spaceId)
      .eq('id', id)
      .eq('owner_profile_id', profileId)
      .select(COLS)
    return !error && !!data?.length
  } catch {
    return false
  }
}

/** Remove one of the caller's own views. RLS refuses anyone else's. */
export async function deleteSavedView(spaceId: string, id: string, profileId: string): Promise<boolean> {
  try {
    const { data, error } = await (await db())
      .from('space_work_views')
      .delete()
      .eq('space_id', spaceId)
      .eq('id', id)
      .eq('owner_profile_id', profileId)
      .select(COLS)
    return !error && !!data?.length
  } catch {
    return false
  }
}
