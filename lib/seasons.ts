// Seasons: first-class season identity + lifecycle. The heavy lifting (mint
// trophies, convert zaps->gems, reset counters/streaks/challenges, advance to the
// next season) lives in the reset_season() RPC; this module reads the current
// season and exposes a typed way to end it. Server-only.
//
// The seasons table is new; until `supabase gen types` is re-run it is not in the
// generated Database types, so this module uses an untyped admin handle. Drop the
// cast after regen (see docs/START-HERE.md).

import { createAdminClient } from '@/lib/supabase/admin'
import type { SupabaseClient } from '@supabase/supabase-js'

export interface Season {
  id: string
  season_number: number
  name: string
  theme: string | null
  starts_at: string
  ends_at: string | null
  // 'scheduled' is the label the scheduler writes for a future season (promoteDueScheduledSeasons);
  // 'upcoming' is kept for legacy/manual rows. Both mean "on the calendar, not yet live".
  status: 'upcoming' | 'scheduled' | 'active' | 'ended'
}

function db(): SupabaseClient {
  return createAdminClient()
}

export async function getCurrentSeason(): Promise<Season | null> {
  const { data } = await db()
    .from('seasons')
    .select('id, season_number, name, theme, starts_at, ends_at, status')
    .eq('status', 'active')
    .maybeSingle()
  return (data as Season | null) ?? null
}

/**
 * The next season already on the calendar (status 'scheduled' or the legacy 'upcoming'), soonest
 * first, or null when none is scheduled yet. The scheduler (promoteDueScheduledSeasons) writes
 * 'scheduled', so querying 'upcoming' alone missed every real future season — match BOTH. Read-only
 * and best-effort: the season-complete "what's next" beat names it when it exists, and falls back to
 * a plain "the next Quest opens soon" line when it doesn't. No side effects.
 */
export async function getUpcomingSeason(): Promise<Season | null> {
  const { data } = await db()
    .from('seasons')
    .select('id, season_number, name, theme, starts_at, ends_at, status')
    .in('status', ['upcoming', 'scheduled'])
    .order('starts_at', { ascending: true })
    .limit(1)
    .maybeSingle()
  return (data as Season | null) ?? null
}

/**
 * End the current season now: mints trophies, converts zaps to gems (rank-based),
 * resets seasonal counters / streaks / challenges, and opens the next season.
 * Destructive and global; callers must gate to admin (janitor).
 */
export async function endSeasonNow(): Promise<void> {
  await db().rpc('reset_season')
}

/** Days a run already in flight on the closing season's Quest keeps to finish (Hunts rule, FH-044S). */
export const QUEST_ROLLOVER_GRACE_DAYS = 7

/** Summary of one auto-go-live sweep, returned to the cron for logging. */
interface SeasonGoLiveResult {
  /** Scheduled seasons whose go-live time has arrived (status='scheduled', starts_at<=now). */
  scheduledDue: number
  /** Whether the earliest due season was promoted to Live this run (0 or 1). */
  promoted: number
  /** The id of the promoted season, when one was promoted. */
  promotedId: string | null
  /** True when a season was due but skipped because another season is still Live. */
  skippedBecauseActive: boolean
  /** The id of the season this run closed through reset_season (the rollover), when it closed one. */
  closedId: string | null
  /** Quests moved to 'archived' because their season is no longer Live. */
  questsArchived: number
  /** Quests of the Live season moved from 'scheduled' to 'active'. */
  questsOpened: number
}

interface SeasonRow {
  id: string
  season_number: number
  starts_at: string
  ends_at: string | null
}

function addDaysIso(iso: string, days: number): string {
  const d = new Date(iso)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString()
}

/**
 * Auto-go-live for Scheduled seasons, with the rollover. Promotes the earliest season whose go-live
 * time has arrived (status 'scheduled', starts_at <= now) to Live (stored 'active').
 *
 * The schema allows one 'active' season. When one is still Live, the run closes it first through
 * reset_season() (trophies, Zaps to Gems, counters reset) ONLY when that close is plainly due: the
 * Live season's ends_at has passed AND the due season is the very next number. Any other Live
 * season blocks the promotion and the run reports the skip (an operator closes it by hand).
 * reset_season() inserts the next season number ON CONFLICT DO NOTHING, so the scheduled row we
 * then promote is the one that goes live.
 *
 * Every run also lines the Quests up with the Live season: a Quest of another season that is still
 * 'active' is archived, and the Live season's 'scheduled' Quest opens. When a Quest is archived, its
 * official Journeys keep a completion window to QUEST_ROLLOVER_GRACE_DAYS past the new season's
 * start, so a member mid-Journey can still finish. Each step is idempotent, so a run that dies
 * halfway is finished by the next tick.
 *
 * Promotes at most one season per call. Service-role only (the cron).
 */
export async function promoteDueScheduledSeasons(): Promise<SeasonGoLiveResult> {
  const client = db()
  const now = new Date().toISOString()

  const result: SeasonGoLiveResult = {
    scheduledDue: 0,
    promoted: 0,
    promotedId: null,
    skippedBecauseActive: false,
    closedId: null,
    questsArchived: 0,
    questsOpened: 0,
  }

  const readLive = async (): Promise<SeasonRow | null> => {
    const { data, error } = await client
      .from('seasons')
      .select('id, season_number, starts_at, ends_at')
      .eq('status', 'active')
      .maybeSingle()
    if (error) throw new Error(error.message)
    return (data as SeasonRow | null) ?? null
  }

  // Earliest-first so the season that should have gone live soonest wins.
  const { data: due, error: dueError } = await client
    .from('seasons')
    .select('id, season_number, starts_at, ends_at')
    .eq('status', 'scheduled')
    .lte('starts_at', now)
    .order('starts_at', { ascending: true })

  if (dueError) throw new Error(dueError.message)
  result.scheduledDue = due?.length ?? 0

  let live = await readLive()

  if (due && due.length > 0) {
    const earliest = due[0] as SeasonRow

    if (live) {
      const closeIsDue =
        live.ends_at != null && live.ends_at <= now && earliest.season_number === live.season_number + 1
      if (closeIsDue) {
        const { error: resetError } = await client.rpc('reset_season')
        if (resetError) throw new Error(resetError.message)
        result.closedId = live.id
        live = await readLive()
      }
    }

    if (live) {
      result.skippedBecauseActive = true
    } else {
      // Flip status only; starts_at is already the go-live time we matched on. Re-assert the
      // 'scheduled' precondition in the WHERE clause so a concurrent run can't double-promote.
      const { error: updateError } = await client
        .from('seasons')
        .update({ status: 'active' })
        .eq('id', earliest.id)
        .eq('status', 'scheduled')
      if (updateError) throw new Error(updateError.message)
      result.promoted = 1
      result.promotedId = earliest.id
      live = await readLive()
    }
  }

  if (live) {
    const synced = await syncQuestsToLiveSeason(client, live)
    result.questsArchived = synced.archived
    result.questsOpened = synced.opened
  }

  return result
}

/**
 * Line the Quests up with the Live season (see promoteDueScheduledSeasons). Evergreen Quests
 * (season null) are never touched. Exported for the test.
 */
export async function syncQuestsToLiveSeason(
  client: SupabaseClient,
  live: SeasonRow,
): Promise<{ archived: number; opened: number }> {
  const { data: stale, error: staleError } = await client
    .from('quests')
    .select('id, season')
    .eq('status', 'active')
    .not('season', 'is', null)
    .neq('season', live.season_number)
  if (staleError) throw new Error(staleError.message)
  const staleIds = ((stale ?? []) as { id: string }[]).map((q) => q.id)

  if (staleIds.length > 0) {
    // Grace first, so no tick ever sees an archived Quest whose runs were cut off.
    const graceEnd = addDaysIso(live.starts_at, QUEST_ROLLOVER_GRACE_DAYS)
    const { data: plans, error: plansError } = await client
      .from('journey_plans')
      .select('id, window_ends_at')
      .in('quest_id', staleIds)
      .eq('official', true)
    if (plansError) throw new Error(plansError.message)
    const toCap = ((plans ?? []) as { id: string; window_ends_at: string | null }[])
      .filter((p) => p.window_ends_at == null || p.window_ends_at > graceEnd)
      .map((p) => p.id)
    if (toCap.length > 0) {
      const { error: capError } = await client
        .from('journey_plans')
        .update({ window_ends_at: graceEnd })
        .in('id', toCap)
      if (capError) throw new Error(capError.message)
    }

    const { error: archiveError } = await client
      .from('quests')
      .update({ status: 'archived' })
      .in('id', staleIds)
      .eq('status', 'active')
    if (archiveError) throw new Error(archiveError.message)
  }

  const { data: opened, error: openError } = await client
    .from('quests')
    .update({ status: 'active' })
    .eq('season', live.season_number)
    .eq('status', 'scheduled')
    .select('id')
  if (openError) throw new Error(openError.message)

  return { archived: staleIds.length, opened: (opened ?? []).length }
}
