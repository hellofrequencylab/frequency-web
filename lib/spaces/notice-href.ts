import 'server-only'
import { operatesSpace } from './operated'
import { getSpaceById } from './store'
import { spaceManageHref, type Space } from './types'
import { createClient } from '@/lib/supabase/server'
import { isSpaceNoticeScreen, type SpaceNoticeScreen } from '@/lib/notifications/href'

const SCREEN_PATH: Record<Exclude<SpaceNoticeScreen, 'network_event' | 'team_invite'>, (space: Space) => string> = {
  space_listings: ({ slug }) => `/spaces/${slug}/settings/cross-listing`,
  space_partners: ({ slug }) => `/spaces/${slug}/partners`,
  space_chapters: ({ slug }) => `/spaces/${slug}/settings/chapters`,
  space_collaborators: ({ slug }) => `/spaces/${slug}/settings/collaborators`,
  space_console: ({ type, slug }) => spaceManageHref(type, slug),
  space_approvals: ({ slug }) => `/spaces/${slug}/email/autopilot`,
  space_email_approvals: ({ slug }) => `/spaces/${slug}/email`,
}

/** The event a decision was about, for the person who hosts or posted it (they can always read their own). */
async function ownEventHref(id: string, profileId: string): Promise<string | null> {
  const { data } = await (await createClient()).from('events').select('slug, host_id, posted_by_profile_id').eq('id', id).maybeSingle()
  return data?.slug && (data.host_id === profileId || data.posted_by_profile_id === profileId) ? `/events/${data.slug}` : null
}

/** Where a Space notice opens for this person. The bell row carries only an id (notifications.reference_id
 *  is a uuid) and these screens are slug-addressed, so "Spaces you run" resolves it on arrival. Only
 *  someone who runs the Space is sent on; anyone else, or a miss, gets null and simply sees the hub. */
export async function spaceNoticeHrefForViewer(screen: unknown, id: unknown, profileId: string | null): Promise<string | null> {
  if (!profileId || !isSpaceNoticeScreen(screen) || typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return null
  if (screen === 'network_event') return ownEventHref(id, profileId)
  if (screen === 'team_invite') return (await import('./invites')).ownInviteHref(id, profileId)
  const [space, runs] = await Promise.all([getSpaceById(id), operatesSpace(profileId, id)])
  return space && runs ? SCREEN_PATH[screen](space) : null
}
