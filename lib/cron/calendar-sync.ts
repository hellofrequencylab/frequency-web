import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { envFlag } from '@/lib/env/string'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { calendarSyncReady } from '@/lib/calendar-sync/oauth'
import { runCalendarSync } from '@/lib/calendar-sync/run'
import { listConnectedSyncConnections, readSyncConnection, recordSyncResult, type SyncDb } from '@/lib/calendar-sync/store'
import { briefError, log } from '@/lib/log'

// THE HOURLY CALENDAR SYNC (SCAN-1473, amends ADR-1976). Owner ruling 2026-12-02: Google Calendar sync
// also runs on its own every hour, so edits reach Google and busy time shows without anyone pressing
// Sync now. The calendar-sync cron (app/api/cron/calendar-sync) calls this; it runs the SAME sync the
// settings button runs (lib/calendar-sync/run.ts), for every connected Space, through the service-role
// client because there is no session.
//
// Off unless CALENDAR_SYNC_CRON_ENABLED is on AND calendar sync itself is ready (CALENDAR_SYNC_ENABLED,
// the Google client and the seal key): with sync off nothing here reads a row.
//
// AUTHORITY, re-proved each run, because the service-role client skips RLS: the person who connected
// the calendar, else the Space owner, must still be an owner or admin of the Space with Events on (the
// same rule the settings actions and the OAuth callback check). Nobody qualifies, the Space is skipped
// and counted. That person is the actor on the busy blocks the run writes.
//
// BOUNDS: at most `limit` Spaces per run, the ones touched longest ago first (every run, good or
// failed, stamps its row), so a cut-off run resumes with the Spaces it did not reach and a Space that
// keeps failing never holds the head; each sync keeps its own MAX_WRITES. One Space failing (a throw, a
// revoked grant) never stops the others. The run passes NO answers: a conflict still waits for a person.

export const CALENDAR_SYNC_CRON_SPACES = 50

const NO_AUTHORITY = 'Nobody who manages this Space with Events on is left to sync it. Connect it again.'

interface CalendarSyncCronResult {
  skipped: string | null
  candidates: number
  synced: number
  failed: number
  reconnect: number
  noAuthority: number
  conflicts: number
  /** Spaces this run read but did not reach before the clock ran out. */
  remaining: number
}

const EMPTY: Omit<CalendarSyncCronResult, 'skipped'> = { candidates: 0, synced: 0, failed: 0, reconnect: 0, noAuthority: 0, conflicts: 0, remaining: 0 }

/** The person the run acts as: the connector, else the owner, whoever still manages the Space with Events on. */
async function actorFor(spaceId: string, connectedBy: string | null) {
  const space = await getSpaceById(spaceId)
  if (!space) return null
  for (const profileId of [...new Set([connectedBy, space.ownerProfileId].filter((id): id is string => !!id))]) {
    const caps = await getSpaceCapabilities(space, profileId)
    if (caps.isAdmin && spaceFunctionAccess(space, 'events', caps.role)) {
      return { space: { id: space.id, timeZone: space.timeZone ?? null, slug: space.slug }, actorId: profileId }
    }
  }
  return null
}

export async function runScheduledCalendarSync(
  opts: { limit?: number; exhausted?: () => boolean } = {},
): Promise<CalendarSyncCronResult> {
  if (!envFlag('CALENDAR_SYNC_CRON_ENABLED')) return { skipped: 'CALENDAR_SYNC_CRON_ENABLED is off', ...EMPTY }
  if (envFlag('PRACTITIONER_CALENDAR_FEEDS_ENABLED')) {
    try {
      const { refreshPersonalFeeds } = await import('@/lib/calendar-sync/practitioner-sync')
      await refreshPersonalFeeds(createAdminClient(), opts.exhausted, opts.limit)
    } catch { log.warn('calendar_sync.practitioner_unavailable', {}) }
  }
  if (!calendarSyncReady('google')) return { skipped: 'calendar sync is not ready (CALENDAR_SYNC_ENABLED, the Google client or the seal key)', ...EMPTY }

  const db = createAdminClient() as unknown as SyncDb
  const connections = await listConnectedSyncConnections(db, opts.limit ?? CALENDAR_SYNC_CRON_SPACES)
  const result: CalendarSyncCronResult = { skipped: null, ...EMPTY, candidates: connections.length }

  for (const [i, connection] of connections.entries()) {
    if (opts.exhausted?.()) {
      result.remaining = connections.length - i
      break
    }
    try {
      const who = await actorFor(connection.spaceId, connection.connectedBy)
      if (!who) {
        result.noAuthority++
        log.warn('cron.calendar_sync.no_authority', { space_id: connection.spaceId })
        // Said on the settings row, which also moves this Space to the back of the next run's list.
        await recordSyncResult(connection, { conflicts: connection.conflicts, label: null, error: NO_AUTHORITY }, db)
        continue
      }
      const outcome = await runCalendarSync(who.space, connection.provider, who.actorId, {}, { db })
      if (outcome.ok) {
        result.synced++
        result.conflicts += outcome.conflicts.length
      } else if (outcome.error === 'reconnect') {
        result.reconnect++
      } else {
        result.failed++
        log.warn('cron.calendar_sync.space_failed', { space_id: connection.spaceId, error: outcome.error ?? 'unknown' })
      }
    } catch (err) {
      result.failed++
      log.error('cron.calendar_sync.space_threw', { space_id: connection.spaceId, error: briefError(err) })
    }
  }
  return result
}

/** CAL-BOOK: push one Space's calendar right away, the same sync the hourly run makes, so a booking
 *  lands on (or leaves) the owner's Google Calendar in seconds instead of at the next :17. Called after a
 *  booking is confirmed, moved or cancelled. Same switches and the same authority check as the hourly
 *  run; a Space with no connected calendar reads one row and stops. Best-effort: never throws. */
export async function syncSpaceCalendarNow(spaceId: string): Promise<void> {
  try {
    if (!envFlag('CALENDAR_SYNC_CRON_ENABLED') || !calendarSyncReady('google')) return
    const db = createAdminClient() as unknown as SyncDb
    const connection = await readSyncConnection(spaceId, 'google', db)
    if (!connection || connection.state !== 'connected') return
    const who = await actorFor(spaceId, connection.connectedBy)
    if (!who) return
    await runCalendarSync(who.space, 'google', who.actorId, {}, { db })
  } catch (err) {
    log.warn('calendar_sync.now_failed', { space_id: spaceId, error: briefError(err) })
  }
}
