import 'server-only'
import { getCallerProfile } from '@/lib/auth'
import { chartResonanceMembersOn } from '@/lib/resonance/chart-flag'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { getCurrentTeamAccess } from '@/lib/spaces/team-access'
import { isConsoleSpaceType } from '@/lib/spaces/types'

export async function reportSpace(slug: string) {
  if (!chartResonanceMembersOn() || typeof slug !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/i.test(slug)) return null
  const caller = await getCallerProfile()
  if (!caller) return null
  const space = await getVisibleSpaceBySlug(slug, caller.id)
  if (!space || space.slug !== slug || !isConsoleSpaceType(space.type)) return null
  const access = await getCurrentTeamAccess(space.id)
  if (!access?.canManageMembers || access.actor !== caller.id || access.space.slug !== slug ||
    !isConsoleSpaceType(access.space.type)) return null
  return { name: access.space.name, slug: access.space.slug }
}
