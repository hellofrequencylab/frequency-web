'use server'

import { z } from 'zod'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { getMyProfileId } from '@/lib/auth'
import { countHostedBookings } from '@/lib/spaces/booking'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { getSpaceById } from '@/lib/spaces/store'
import { createAdminClient } from '@/lib/supabase/admin'
import { parseInput } from '@/lib/validation'

const input = z.object({ spaceId: z.string().min(1).max(64), profileIds: z.array(z.string().min(1).max(64)).min(1).max(200) })

/** What people still hold in a Space. Null = that count could not be read, which is never zero. */
export interface TeamHandover {
  slug: string
  openTodos: number | null
  upcomingBookings: number | null
  /** The team's private calendar link is live. Anyone who saved it keeps reading it after they leave. */
  calendarLink: boolean | null
}

/** Counts only, for the owner or an Admin deciding to suspend or remove someone. Moves nothing. */
export async function getTeamHandover(spaceId: string, profileIds: string[]): Promise<ActionResult<TeamHandover>> {
  let asked: z.infer<typeof input>
  try {
    asked = parseInput(input, { spaceId, profileIds })
  } catch {
    return fail('Refresh the team and try again.')
  }
  const caller = await getMyProfileId()
  const space = caller ? await getSpaceById(asked.spaceId) : null
  if (!space || space.status !== 'active') return fail('Space not found.')
  const caps = await getSpaceCapabilities(space, caller, { freshMembership: true })
  if (!caps.canManageMembers) return fail('You do not have permission to manage members for this space.')

  const db = createAdminClient()
  const people = asked.profileIds
  const count = async (read: () => PromiseLike<{ count: number | null; error: unknown }>) => {
    try {
      const { count: n, error } = await read()
      return error ? null : n
    } catch {
      return null
    }
  }
  const [openTodos, upcomingBookings, links] = await Promise.all([
    count(() => db.from('crm_tasks').select('id', { count: 'exact', head: true })
      .eq('space_id', space.id).in('assignee_profile_id', people).in('status', ['open', 'doing', 'snoozed'])),
    countHostedBookings(space.id, people),
    count(() => db.from('space_calendar_private_feeds').select('id', { count: 'exact', head: true })
      .eq('space_id', space.id).is('revoked_at', null)),
  ])
  return ok({ slug: space.slug, openTodos, upcomingBookings, calendarLink: links === null ? null : links > 0 })
}
