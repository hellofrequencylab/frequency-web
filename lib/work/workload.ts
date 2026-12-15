import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { log } from '@/lib/log'
import { listTasks } from '@/lib/crm/tasks'
import { getSpaceTeam } from '@/lib/spaces/content-data'
import { dayKeyIn } from '@/lib/calendar/day-grid-nav'
import { buildWorkload, type WorkloadModel, type WorkloadPerson } from './workload-core'
import { isOpenTask } from '@/lib/crm/tasks-core'

// TEAM WORKLOAD, the read half (Phase 5 of the Projects, Calendar and Team plan). The pure model is
// lib/work/workload-core.ts, re-exported here so a server caller has one import.
//
// Reads the Space's own to-dos (the same crm_tasks rows Today and the calendar read, through the same
// store) and the Space's team (getSpaceTeam: the active editors, moderators and admins). Anyone outside
// the team who holds an open to-do here gets their name read from profiles, on the session. Fails safe to an empty
// model with a log line.
//
// authz-delegated: the caller proves the viewer may manage the Space (Today and Projects run
// resolveSpaceManageAccess before they render the strip).

export * from './workload-core'

async function readPeople(ids: readonly string[]): Promise<Record<string, WorkloadPerson>> {
  if (ids.length === 0) return {}
  try {
    // On the session: a name and avatar are what any signed-in member may read.
    const { data, error } = await (await createClient())
      .from('profiles')
      .select('id, display_name, handle, avatar_url')
      .in('id', [...ids].slice(0, 200))
    if (error) {
      log.warn('work.workload.people_failed', { db_error: error.message })
      return {}
    }
    return Object.fromEntries(
      (data ?? []).map((p) => [
        p.id,
        { id: p.id, name: p.display_name?.trim() || (p.handle ? `@${p.handle}` : 'Someone'), avatarUrl: p.avatar_url ?? null },
      ]),
    )
  } catch (err) {
    log.warn('work.workload.people_failed', { error: err instanceof Error ? err.message : String(err) })
    return {}
  }
}

/** The team's workload for one Space this week. */
export async function loadWorkload(space: { id: string; timeZone?: string | null }, now: Date = new Date()): Promise<WorkloadModel> {
  const [tasks, team] = await Promise.all([listTasks({ spaceId: space.id, limit: 500 }), getSpaceTeam(space.id)])
  const teamIds = new Set(team.map((m) => m.profileId))
  const outside = [
    ...new Set(tasks.flatMap((t) => (isOpenTask(t.status) && t.assigneeProfileId && !teamIds.has(t.assigneeProfileId) ? [t.assigneeProfileId] : []))),
  ]
  const people = await readPeople(outside)
  return buildWorkload({
    tasks,
    team: team.map((m) => ({ id: m.profileId, name: m.name, avatarUrl: m.avatarUrl })),
    people,
    today: dayKeyIn(space.timeZone, now),
  })
}
