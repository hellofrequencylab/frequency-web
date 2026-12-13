import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { log } from '@/lib/log'
import { TEAM_TAG } from './team-core'
import { sanitizeAnswers, type TeamProfileAnswers } from './profile-core'

// THE TEAM PROFILE, the read and write half (owner 2026-12-13). The pure model is ./profile-core.
//
// team_profiles is service role only (migration 20270349520000), so every read and write goes through here,
// behind a check the caller already made:
//   - writes take the CALLER'S OWN profile id, derived from the session by the action, never from the form;
//   - isOnTeam gates the /team page and its action to people with a live `team` tag;
//   - reading many profiles happens only on /admin/team, which runs requireAdmin('admin') first.
// Every read fails safe (empty answers) with a log line.
//
// authz-delegated: callers are app/(main)/team (session + isOnTeam) and /admin/team (requireAdmin).

const db = () => createAdminClient()

/** True when this profile holds a live `team` tag (lib/traits/registry.ts). */
export async function isOnTeam(profileId: string): Promise<boolean> {
  try {
    const { data, error } = await db()
      .from('member_tags')
      .select('profile_id')
      .eq('tag_key', TEAM_TAG)
      .eq('profile_id', profileId)
      .is('expires_at', null)
      .limit(1)
    if (error) throw new Error(error.message)
    return (data ?? []).length > 0
  } catch (err) {
    log.warn('team_profile.team_check_failed', { error: err instanceof Error ? err.message : String(err) })
    return false
  }
}

/** One person's answers (empty when they have not answered yet). */
export async function readProfileAnswers(profileId: string): Promise<{ answers: TeamProfileAnswers; updatedAt: string | null }> {
  const { data, error } = await db().from('team_profiles').select('answers, updated_at').eq('profile_id', profileId).maybeSingle()
  if (error) log.warn('team_profile.read_failed', { db_error: error.message })
  return { answers: sanitizeAnswers(data?.answers), updatedAt: data?.updated_at ?? null }
}

/** Many people's answers at once, keyed by profile id. People who have not answered are absent. */
export async function readTeamAnswers(profileIds: readonly string[]): Promise<Map<string, TeamProfileAnswers>> {
  const out = new Map<string, TeamProfileAnswers>()
  if (profileIds.length === 0) return out
  const { data, error } = await db().from('team_profiles').select('profile_id, answers').in('profile_id', [...profileIds])
  if (error) {
    log.warn('team_profile.read_many_failed', { db_error: error.message })
    return out
  }
  for (const row of data ?? []) out.set(row.profile_id, sanitizeAnswers(row.answers))
  return out
}

/** Save the caller's own answers. `profileId` must come from the session. */
export async function saveProfileAnswers(profileId: string, raw: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const answers = sanitizeAnswers(raw)
  const { error } = await db()
    .from('team_profiles')
    .upsert({ profile_id: profileId, answers: answers as unknown as never, updated_at: new Date().toISOString() }, { onConflict: 'profile_id' })
  if (error) {
    log.warn('team_profile.save_failed', { db_error: error.message })
    return { ok: false, error: 'Your profile did not save. Try again in a moment.' }
  }
  return { ok: true }
}
