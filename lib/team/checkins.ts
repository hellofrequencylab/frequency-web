import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { log } from '@/lib/log'
import { weekStartOf } from '@/lib/ops/check-in-core'
import { readCheckIn, type TeamCheckIn } from './team-rhythm'

// THE TEAM'S WEEKLY CHECK-IN, the read and write half (Birth Chart Resonance T2, LIVE-4402). The rules (the
// questions tuned to each person's Human Design authority, the safe reader, the Support this week lines) live in
// ./team-rhythm. team_checkins is service role only (migration 20270350200000), so every read and write goes
// through here, behind a check the caller already made:
//   - a write takes the CALLER'S OWN profile id from the session, after the /team action checked their Team tag;
//   - reading the whole week runs only on /admin/team and a teammate's admin page, behind requireAdmin('admin').
// Every read fails safe (nothing) with a log line, so a missing table never breaks a page.
//
// authz-delegated: callers are app/(main)/team/checkin-actions.ts (session + isOnTeam) and /admin/team pages
// (requireAdmin('admin')).

const db = () => createAdminClient()
type Row = { profile_id: string; week_start: string; energy: number; heavy: string; need: string }
const toCheckIn = (r: Row): TeamCheckIn => ({ profileId: r.profile_id, weekStart: r.week_start, energy: r.energy, heavy: r.heavy, need: r.need })

/** This week's Monday, home time zone. */
export const thisWeek = (now: Date = new Date()) => weekStartOf(now)

/** Save the caller's own check-in for this week (one per week; a second save replaces it). */
export async function saveMyCheckIn(profileId: string, raw: { energy?: unknown; heavy?: unknown; need?: unknown }, now: Date = new Date()): Promise<{ ok: true } | { ok: false; error: string }> {
  const answer = readCheckIn(raw)
  if (!answer) return { ok: false, error: 'Pick how your energy is this week.' }
  const { error } = await db()
    .from('team_checkins')
    .upsert({ profile_id: profileId, week_start: thisWeek(now), energy: answer.energy, heavy: answer.heavy, need: answer.need, updated_at: now.toISOString() }, { onConflict: 'profile_id,week_start' })
  if (error) {
    log.warn('team_checkin.save_failed', { db_error: error.message })
    return { ok: false, error: 'Your check-in did not save. Try again in a moment.' }
  }
  return { ok: true }
}

/** The caller's own check-in for this week, to fill the form back in. */
export async function readMyCheckIn(profileId: string, now: Date = new Date()): Promise<TeamCheckIn | null> {
  const { data, error } = await db().from('team_checkins').select('profile_id, week_start, energy, heavy, need').eq('profile_id', profileId).eq('week_start', thisWeek(now)).maybeSingle()
  if (error) log.warn('team_checkin.read_own_failed', { db_error: error.message })
  return data ? toCheckIn(data as Row) : null
}

/** Everyone's check-ins for this week. Admin pages only. */
export async function readWeekCheckIns(now: Date = new Date()): Promise<TeamCheckIn[]> {
  const { data, error } = await db().from('team_checkins').select('profile_id, week_start, energy, heavy, need').eq('week_start', thisWeek(now)).limit(500)
  if (error) {
    log.warn('team_checkin.read_week_failed', { db_error: error.message })
    return []
  }
  return ((data ?? []) as Row[]).map(toCheckIn)
}

/** One teammate's last few check-ins, newest first. Admin pages only. */
export async function readPersonCheckIns(profileId: string, limit = 6): Promise<TeamCheckIn[]> {
  const { data, error } = await db().from('team_checkins').select('profile_id, week_start, energy, heavy, need').eq('profile_id', profileId).order('week_start', { ascending: false }).limit(limit)
  if (error) {
    log.warn('team_checkin.read_person_failed', { db_error: error.message })
    return []
  }
  return ((data ?? []) as Row[]).map(toCheckIn)
}
