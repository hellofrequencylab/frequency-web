import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'

// A member's PUBLIC profile by handle (LIVE-716, GET /api/v1/profile/{handle}). Service role, the
// same read the web's /people/[handle] page makes: the profiles select policy only lets a member
// read people in their own region, and a public profile is public. So the column list IS the gate:
// public fields only, never phone, city, email, location or meta. An inactive profile is null.

const PUBLIC_COLUMNS =
  'id, handle, display_name, avatar_url, header_image_url, bio, website, community_role, membership_tier, created_at'

export interface PublicProfileRow {
  id: string
  handle: string | null
  display_name: string | null
  avatar_url: string | null
  header_image_url: string | null
  bio: string | null
  website: string | null
  community_role: string | null
  membership_tier: string | null
  created_at: string | null
}

export async function getPublicProfileByHandle(handle: string): Promise<PublicProfileRow | null> {
  const { data, error } = await createAdminClient()
    .from('profiles')
    .select(PUBLIC_COLUMNS)
    .eq('handle', handle)
    .eq('is_active', true)
    .maybeSingle()
  if (error) throw new Error('profile read failed')
  return (data as PublicProfileRow | null) ?? null
}

// ── OLD HANDLES (migration 20270403030100, profile_handle_history) ────────────────────────────────
//
// A member who changes their handle keeps the old one for HANDLE_RESERVATION_DAYS: nobody else can take
// it (the profiles triggers refuse the write), and a link, printed code or @mention that still says the
// old handle forwards to the same page under the new one. The routes that resolve a member by handle ask
// here ONLY when the handle finds nobody, so an ordinary page view never pays for it.
//
// When the days are up the forward stops, whether or not anyone has taken the handle since: an old
// address never starts pointing at a different person halfway through its life as a forward. A handle
// left behind by a deleted account forwards nowhere at all.

/** How long a handle stays with the member who gave it up. Mirrors RESERVED_DAYS in the migration. */
export const HANDLE_RESERVATION_DAYS = 365

/**
 * The handle a member has now, if `oldHandle` is one they gave up inside the reservation window.
 * Null when it is not an old handle, the window is over, the account is gone or inactive, or the read
 * failed (a failed read is a 404, never a guess).
 */
export async function currentHandleForOldHandle(oldHandle: string, now: number = Date.now()): Promise<string | null> {
  const asked = typeof oldHandle === 'string' ? oldHandle.trim() : ''
  if (!asked || asked.length > 80) return null
  try {
    const admin = createAdminClient()
    const moved = await admin
      .from('profile_handle_history')
      .select('profile_id, reserved_until')
      .eq('old_handle', asked)
      .maybeSingle()
    const row = moved.data as { profile_id: string | null; reserved_until: string } | null
    if (moved.error || !row?.profile_id) return null
    const until = Date.parse(row.reserved_until)
    if (!(until > now)) return null
    const holder = await admin.from('profiles').select('handle').eq('id', row.profile_id).eq('is_active', true).maybeSingle()
    const handle = (holder.data as { handle: string | null } | null)?.handle
    return !holder.error && handle && handle !== asked ? handle : null
  } catch {
    return null
  }
}

/** The same page under a member's current handle: `/spotlight/<old>` becomes `/spotlight/<new>`. Pure. */
export function movedHandlePath(base: '/people' | '/spotlight', handle: string, rest = ''): string {
  const tail = rest && rest !== '/' ? (rest.startsWith('/') ? rest : `/${rest}`) : ''
  return `${base}/${encodeURIComponent(handle)}${tail}`
}
