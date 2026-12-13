import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { log } from '@/lib/log'
import { sanitizeAnswers, sanitizeCard, sanitizeEnergy, type Checkin, type CheckinAnswers, type PlayerCard } from './player-core'

// THE PLAYER SYSTEM, the read and write half (owner 2026-12-13). The pure model is ./player-core.
//
// team_player_cards and team_checkins are service role only (migration 20270349520000), so every read and
// write goes through here, behind a check the caller already made:
//   - writes take the CALLER'S OWN profile id, derived from the session by the action, never from the form;
//   - isOnTeam gates the /team page and its actions to people with a live `team` tag;
//   - reading many cards or check-ins happens only on /admin/team, which runs requireAdmin('admin') first.
// Every read fails safe (an empty card, no check-ins) with a log line.
//
// authz-delegated: callers are app/(main)/team (session + isOnTeam) and /admin/team (requireAdmin).

const db = () => createAdminClient()
const TEAM_TAG = 'team'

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
    log.warn('player.team_check_failed', { error: err instanceof Error ? err.message : String(err) })
    return false
  }
}

/** One person's card (empty when they have not written one). */
export async function readCard(profileId: string): Promise<{ card: PlayerCard; updatedAt: string | null }> {
  const { data, error } = await db().from('team_player_cards').select('card, updated_at').eq('profile_id', profileId).maybeSingle()
  if (error) log.warn('player.card_read_failed', { db_error: error.message })
  return { card: sanitizeCard(data?.card), updatedAt: data?.updated_at ?? null }
}

/** Many cards at once, keyed by profile id. Missing people are simply absent. */
export async function readCards(profileIds: readonly string[]): Promise<Map<string, PlayerCard>> {
  const out = new Map<string, PlayerCard>()
  if (profileIds.length === 0) return out
  const { data, error } = await db().from('team_player_cards').select('profile_id, card').in('profile_id', [...profileIds])
  if (error) {
    log.warn('player.cards_read_failed', { db_error: error.message })
    return out
  }
  for (const row of data ?? []) out.set(row.profile_id, sanitizeCard(row.card))
  return out
}

/** Save the caller's own card. `profileId` must come from the session. */
export async function saveCard(profileId: string, raw: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const card = sanitizeCard(raw)
  const { error } = await db()
    .from('team_player_cards')
    .upsert({ profile_id: profileId, card: card as unknown as never, updated_at: new Date().toISOString() }, { onConflict: 'profile_id' })
  if (error) {
    log.warn('player.card_save_failed', { db_error: error.message })
    return { ok: false, error: 'Your card did not save. Try again in a moment.' }
  }
  return { ok: true }
}

type CheckinRow = { profile_id: string; week_start: string; energy: number; answers: unknown }
const toCheckin = (r: CheckinRow): Checkin => ({ weekStart: r.week_start, energy: r.energy, answers: sanitizeAnswers(r.answers) })

/** The caller's recent check-ins, newest first (default eight weeks). */
export async function readMyCheckins(profileId: string, weeks = 8): Promise<Checkin[]> {
  const { data, error } = await db()
    .from('team_checkins')
    .select('profile_id, week_start, energy, answers')
    .eq('profile_id', profileId)
    .order('week_start', { ascending: false })
    .limit(weeks)
  if (error) log.warn('player.checkins_read_failed', { db_error: error.message })
  return ((data ?? []) as CheckinRow[]).map(toCheckin)
}

/** Check-ins for many people since a week, grouped by person, newest first. Lead view only. */
export async function readTeamCheckins(profileIds: readonly string[], sinceWeek: string): Promise<Map<string, Checkin[]>> {
  const out = new Map<string, Checkin[]>()
  if (profileIds.length === 0) return out
  const { data, error } = await db()
    .from('team_checkins')
    .select('profile_id, week_start, energy, answers')
    .in('profile_id', [...profileIds])
    .gte('week_start', sinceWeek)
    .order('week_start', { ascending: false })
    .limit(500)
  if (error) {
    log.warn('player.team_checkins_read_failed', { db_error: error.message })
    return out
  }
  for (const r of (data ?? []) as CheckinRow[]) out.set(r.profile_id, [...(out.get(r.profile_id) ?? []), toCheckin(r)])
  return out
}

/** Save (or replace) the caller's check-in for a week. `profileId` must come from the session. */
export async function saveCheckin(
  profileId: string,
  weekStart: string,
  energy: unknown,
  answers: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const e = sanitizeEnergy(energy)
  if (e == null) return { ok: false, error: 'Pick how your energy is, 1 to 5.' }
  const clean: CheckinAnswers = sanitizeAnswers(answers)
  const { error } = await db()
    .from('team_checkins')
    .upsert(
      { profile_id: profileId, week_start: weekStart, energy: e, answers: clean as unknown as never, updated_at: new Date().toISOString() },
      { onConflict: 'profile_id,week_start' },
    )
  if (error) {
    log.warn('player.checkin_save_failed', { db_error: error.message })
    return { ok: false, error: 'Your check-in did not save. Try again in a moment.' }
  }
  return { ok: true }
}
