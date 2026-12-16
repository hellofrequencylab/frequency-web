import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { log } from '@/lib/log'
import { getMyOnboarding } from './progress'
import { TRACK_TODO_LABEL, trackTodoPatch } from './project-todos-core'

// TEAM ONBOARDING IN PROJECTS, the write half. After a teammate ticks or unticks a lesson in an onboarding
// Journey, their track to-dos in Projects are brought in line: the "3 of 10" count, and a tick when the track
// is done. The rules live in ./project-todos-core; a done to-do is never reopened.
//
// authz-delegated: the only caller is the Journey lesson action, which passes the signed-in caller's own id.
// Service role because the to-dos sit in the root Space's Projects, which the teammate may not write to.

/** Bring one person's track to-dos in line with their Journeys. Never throws: a lesson tick must not fail on it. */
export async function syncTrackTodos(profileId: string): Promise<void> {
  try {
    const mine = await getMyOnboarding(profileId)
    if (!mine.onTeam) return
    const db = createAdminClient()
    const { data, error } = await db
      .from('crm_tasks')
      .select('id, title, status, labels')
      .eq('assignee_profile_id', profileId)
      .contains('labels', [TRACK_TODO_LABEL])
    if (error) throw new Error(error.message)
    for (const row of data ?? []) {
      const patch = trackTodoPatch(
        { title: String(row.title ?? ''), status: String(row.status ?? ''), labels: Array.isArray(row.labels) ? row.labels.filter((l): l is string => typeof l === 'string') : [] },
        mine.progress.tracks,
      )
      if (!patch) continue
      const now = new Date().toISOString()
      const write = { ...patch, updated_at: now, ...(patch.status === 'done' ? { completed_at: now } : {}) }
      // The write only ever sets a title or 'done', so it can never reopen a ticked to-do.
      const { error: werr } = await db.from('crm_tasks').update(write).eq('id', row.id)
      if (werr) throw new Error(werr.message)
    }
  } catch (err) {
    log.error('team_onboarding.track_todos_sync_failed', { error: err instanceof Error ? err.message : String(err) })
  }
}
