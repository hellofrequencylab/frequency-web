import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { log } from '@/lib/log'
import { isJanitor, isStaff, type WebRole } from '@/lib/core/roles'

// NOTES ON A TEAMMATE (owner 2026-12-14 16:23Z: "Notes should be visible to role and above"). A note carries
// its writer's rank when it was written; anyone at that rank or above reads it, peers at the same rank included
// (everyone on the Team shares each teammate). Ranks: 1 teammate, 2 admin, 3 Janitor. The teammate a note is
// about never reads it unless their own rank is that high.
//
// team_notes is service role only (migration 20270349800000). authz-delegated: every caller runs
// requireAdmin('admin') first and passes the caller's own profile id and Janitor flag from the session,
// never from a form. Reads fail safe (no notes) with a log line.

const db = () => createAdminClient()

/** A viewer's rank for notes, from the session's staff axis. */
export function noteRank(webRole: WebRole | null | undefined): 1 | 2 | 3 {
  return isJanitor(webRole) ? 3 : isStaff(webRole) ? 2 : 1
}

type TeamNote = { id: string; body: string; createdAt: string; authorId: string; authorName: string; mine: boolean }

/** Notes about one teammate the viewer may read: every note written at their rank or below. */
export async function readTeamNotes(subjectId: string, viewerId: string, rank: number): Promise<TeamNote[]> {
  try {
    const { data, error } = await db()
      .from('team_notes')
      .select('id, body, created_at, author_profile_id')
      .eq('subject_id', subjectId)
      .lte('author_rank', rank)
      .order('created_at', { ascending: false })
      .limit(200)
    if (error) throw new Error(error.message)
    const rows = data ?? []
    const authorIds = [...new Set(rows.map((r) => r.author_profile_id))]
    const names = new Map<string, string>()
    if (authorIds.length) {
      const { data: people } = await db().from('profiles').select('id, display_name').in('id', authorIds)
      for (const p of people ?? []) names.set(String(p.id), String(p.display_name ?? 'Teammate'))
    }
    return rows.map((r) => ({
      id: r.id,
      body: r.body,
      createdAt: r.created_at,
      authorId: r.author_profile_id,
      authorName: r.author_profile_id === viewerId ? 'You' : names.get(r.author_profile_id) ?? 'Teammate',
      mine: r.author_profile_id === viewerId,
    }))
  } catch (e) {
    log.warn('team.notes_read_failed', { error: e instanceof Error ? e.message : String(e) })
    return []
  }
}

export async function addTeamNote(subjectId: string, authorId: string, rank: number, body: string): Promise<boolean> {
  const { error } = await db().from('team_notes').insert({ subject_id: subjectId, author_profile_id: authorId, author_rank: rank, body })
  if (error) log.warn('team.note_add_failed', { db_error: error.message })
  return !error
}

/** Delete a note: its writer may, and so may the Janitor. */
export async function deleteTeamNote(noteId: string, viewerId: string, janitor: boolean): Promise<boolean> {
  let q = db().from('team_notes').delete().eq('id', noteId)
  if (!janitor) q = q.eq('author_profile_id', viewerId)
  const { error } = await q
  if (error) log.warn('team.note_delete_failed', { db_error: error.message })
  return !error
}
