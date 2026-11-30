import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { log } from '@/lib/log'
import { mainProfileNames, type ProfileNameRow } from './main-profile-name'
import type { PlanCommentRow } from './plan-comments'
import { subjectColumns, type PlanSubject } from './plan-subject'

// COMMENT IO (PROG-CAL7 Together, LIVE-542). Caller session, never the admin client: RLS on
// space_plan_comments (20270345009400) is the lock, and it admits exactly the host Space and an
// accepted guest through the 20270345007300 share helpers. A stranger's read comes back empty and
// a stranger's write is refused by Postgres, whatever the action above believed.
//
// Every failure is logged first (the 2026-09-21 lesson in plans-store.ts): a thread that renders
// empty over a refused read is an invisible regression.

const COMMENT_COLS = 'id, plan_id, entry_id, task_id, space_id, author_profile_id, body, created_at, removed_at'
const THREAD_LIMIT = 500

async function db() {
  return await createClient()
}

function commentIoFailed(op: string, error: unknown): void {
  const e = (error ?? null) as { message?: string; code?: string } | null
  log.error(`calendar.plan_comment.${op}_failed`, {
    db_error: e?.message ?? String(error ?? 'unknown'),
    db_code: e?.code ?? null,
  })
}

/** Every comment of a Plan the session may read, oldest first, taken-back ones included. */
export async function listPlanCommentRows(planId: string): Promise<PlanCommentRow[]> {
  try {
    const { data, error } = await (await db())
      .from('space_plan_comments')
      .select(COMMENT_COLS)
      .eq('plan_id', planId)
      .order('created_at', { ascending: true })
      .limit(THREAD_LIMIT)
    if (error || !data) {
      commentIoFailed('list', error)
      return []
    }
    return data as PlanCommentRow[]
  } catch (err) {
    commentIoFailed('list', err)
    return []
  }
}

/** Every comment under a standalone calendar entry the session may read, oldest first. */
export async function listEntryCommentRows(entryId: string): Promise<PlanCommentRow[]> {
  try {
    const { data, error } = await (await db())
      .from('space_plan_comments')
      .select(COMMENT_COLS)
      .eq('entry_id', entryId)
      .order('created_at', { ascending: true })
      .limit(THREAD_LIMIT)
    if (error || !data) {
      commentIoFailed('list', error)
      return []
    }
    return data as PlanCommentRow[]
  } catch (err) {
    commentIoFailed('list', err)
    return []
  }
}

/** Write one comment as the caller, from the Space they are working the Plan in. The insert
 *  policy proves all three (the Plan is reachable, the Space is theirs, the author is them). */
export async function insertPlanComment(
  comment: PlanSubject & {
    taskId: string | null
    spaceId: string
    authorProfileId: string
    body: string
  },
): Promise<{ id: string } | { error: string }> {
  const subject = subjectColumns(comment)
  if (!subject) {
    commentIoFailed('insert', { message: 'comment needs exactly one of plan and entry' })
    return { error: 'That comment could not be posted.' }
  }
  try {
    const { data, error } = await (await db())
      .from('space_plan_comments')
      .insert({
        ...subject,
        task_id: comment.taskId,
        space_id: comment.spaceId,
        author_profile_id: comment.authorProfileId,
        body: comment.body,
      })
      .select('id')
      .limit(1)
    if (error || !data?.[0]) {
      commentIoFailed('insert', error)
      return { error: 'That comment could not be posted.' }
    }
    return { id: (data[0] as { id: string }).id }
  } catch (err) {
    commentIoFailed('insert', err)
    return { error: 'That comment could not be posted.' }
  }
}

/** One `mentions` row per person tagged in a comment (LIVE-2524), written as the author on their own
 *  session, so the insert policy proves they write the Space they tagged from. The caller passes
 *  only people it has already proved can see the Plan. Best effort: a failed write is logged and
 *  costs the backlink, never the comment or the notice. */
export async function recordCommentMentions(input: {
  commentId: string
  spaceId: string
  authorProfileId: string
  profileIds: readonly string[]
}): Promise<number> {
  const ids = [...new Set(input.profileIds)].filter((id) => id !== input.authorProfileId)
  if (ids.length === 0) return 0
  try {
    const { error } = await (await db())
      .from('mentions')
      .insert(
        ids.map((id) => ({
          source_type: 'plan_comment',
          source_id: input.commentId,
          target_type: 'profile',
          target_id: id,
          space_id: input.spaceId,
          created_by: input.authorProfileId,
        })),
      )
    if (error) {
      commentIoFailed('mentions', error)
      return 0
    }
    return ids.length
  } catch (err) {
    commentIoFailed('mentions', err)
    return 0
  }
}

/** The author takes back their own comment. The function marks the caller's own unremoved row and
 *  nothing else, and says whether it did. */
export async function removePlanCommentRow(commentId: string): Promise<boolean> {
  try {
    const { data, error } = await (await db()).rpc('remove_plan_comment', { p_comment_id: commentId })
    if (error) {
      commentIoFailed('remove', error)
      return false
    }
    return data === true
  } catch (err) {
    commentIoFailed('remove', err)
    return false
  }
}

/** Display names for the authors the session may read. A profile across the wall is not readable
 *  (profiles RLS is regional), so a missing name is expected, not an error, and the words fall
 *  back to the Space. */
export async function resolveCommentAuthors(profileIds: readonly string[]): Promise<Map<string, string>> {
  const ids = [...new Set(profileIds.filter(Boolean))].slice(0, 200)
  const out = new Map<string, string>()
  if (ids.length === 0) return out
  try {
    // A second profile on the same sign-in prints the person's main name (lib/calendar/main-profile-name.ts).
    const client = await db()
    const COLS = 'id, display_name, auth_user_id, created_at'
    const { data } = await client.from('profiles').select(COLS).in('id', ids)
    const rows = (data ?? []) as ProfileNameRow[]
    const auths = [...new Set(rows.map((r) => r.auth_user_id).filter((a): a is string => !!a))]
    if (auths.length) {
      const { data: siblings } = await client.from('profiles').select(COLS).in('auth_user_id', auths)
      const have = new Set(rows.map((r) => r.id))
      for (const r of (siblings ?? []) as ProfileNameRow[]) if (!have.has(r.id)) rows.push(r)
    }
    return mainProfileNames(ids, rows)
  } catch (err) {
    commentIoFailed('authors', err)
    return out
  }
}

/** Names of the Spaces comments were written from. An active Space is readable by anyone. */
export async function resolveCommentSpaces(spaceIds: readonly string[]): Promise<Map<string, string>> {
  const ids = [...new Set(spaceIds.filter(Boolean))].slice(0, 50)
  const out = new Map<string, string>()
  if (ids.length === 0) return out
  try {
    const { data } = await (await db()).from('spaces').select('id, name').in('id', ids)
    for (const r of (data ?? []) as { id: string; name: string | null }[]) {
      if (r.name) out.set(r.id, r.name)
    }
    return out
  } catch (err) {
    commentIoFailed('spaces', err)
    return out
  }
}
