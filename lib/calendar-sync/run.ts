import 'server-only'
import { listEventsForSpace } from '@/lib/events/store'
import { adminEventCeilingDay } from '@/lib/calendar/month-window'
import { listCalendarBookings, listCalendarBookingsForSync } from '@/lib/calendar/bookings-store'
import { wallClockIn, type CalendarBooking } from '@/lib/calendar/bookings'
import { dayInZone, eventInstant, resolveZone } from '@/lib/time/zone'
import { SITE_URL } from '@/lib/site'
import { log } from '@/lib/log'
import { isSandboxSpace } from '@/lib/spaces/sandbox-guard'
import { applyGoogleCalendarOp, listGoogleCalendarWindow } from './google'
import { refreshCalendarTokens, type CalendarProvider } from './oauth'
import { busyBlocks, diffBusy, planPush, type LocalEvent, type SyncConflict } from './plan'
import {
  insertMirroredBlocks,
  listMirroredBlocks,
  openSyncTokens,
  readSyncConnection,
  recordSyncResult,
  removeMirroredBlocks,
  type SyncDb,
} from './store'

// ONE SYNC (LIVE-1179, ADR-1976). Run from the calendar settings ("Sync now", and after a conflict is
// answered) by a Space owner or admin, on their own session, and once right after connecting. No
// worker and no queue: the read, the plan (lib/calendar-sync/plan.ts) and the writes happen inside
// the one request. A run is bounded (MAX_WRITES), and whatever it did not reach waits for the next one.
//
// AND EVERY HOUR IN THE BACKGROUND (SCAN-1473, which amends ADR-1976's on-demand-only choice): the
// calendar-sync cron (lib/cron/calendar-sync.ts, behind CALENDAR_SYNC_CRON_ENABLED) runs this same
// function for each connected Space with `via.db` set to the service-role client, so edits reach
// Google and busy time shows without anyone pressing Sync now. It passes no answers: a conflict
// still waits for a person.
//
// The CALLER proves the actor may manage this Space before calling. This file trusts that gate the way
// the calendar's other server halves do; on a session, RLS on both tables is the second lock.

const EVENT_LIMIT = 200
const MAX_WRITES = 60

interface SyncOutcome {
  ok: boolean
  pushed: number
  busy: number
  conflicts: SyncConflict[]
  error?: string
}

function localEvents(rows: Awaited<ReturnType<typeof listEventsForSpace>>): LocalEvent[] {
  return rows
    .filter((r) => !r.is_cancelled && r.starts_at)
    .map((r) => ({
      id: r.id,
      title: r.title,
      startsAt: r.starts_at,
      endsAt: r.ends_at,
      timeZone: r.time_zone,
      // A hidden address stays hidden on the other calendar too: the venue name only.
      location: r.hide_address ? (r.venue_name ?? null) : (r.location ?? r.venue_name ?? null),
      url: `${SITE_URL}/events/${r.slug}`,
    }))
}

/** Booked sessions as the push reads them (BOOK-011): one copy each on the connected calendar, so the
 *  owner's own calendar shows who is coming in. Only confirmed sessions go out: a guest's hold that
 *  still waits on their click is not a date yet. The copy is marked free like every pushed copy, so it
 *  never comes back as busy time, and a session cancelled or moved here deletes or moves its copy by
 *  the same rule as an event (lib/calendar-sync/plan.ts). The title names the service and the person,
 *  which the owner already sees in their Bookings list; the booker's note and email are never sent. */
function localBookings(bookings: CalendarBooking[], bookingZone: string, slug: string | null): LocalEvent[] {
  return bookings.flatMap((b) => {
    if (b.awaiting) return []
    const startsAt = wallClockIn(b.startsAt, bookingZone)
    const endsAt = wallClockIn(b.endsAt, bookingZone)
    if (!startsAt || !endsAt) return []
    return [{
      id: b.id,
      title: `${b.serviceName?.trim() || 'Booking'}: ${b.who.trim() || 'A guest'}`,
      startsAt,
      endsAt,
      timeZone: bookingZone,
      // CAL-BOOK: the session's own meeting link (the host's Zoom), so the owner can join from their
      // calendar, and the time shows busy there like any meeting they took.
      location: b.meetingUrl ?? null,
      busy: true,
      url: slug ? `${SITE_URL}/spaces/${slug}/settings/offerings` : SITE_URL,
    }]
  })
}

export async function runCalendarSync(
  space: { id: string; timeZone: string | null; slug?: string | null },
  provider: CalendarProvider,
  actorId: string,
  answers: { force?: string[]; detach?: string[] } = {},
  via: { db?: SyncDb } = {},
): Promise<SyncOutcome> {
  // `db` set means the background run: no session, so every read and write rides that client.
  const db = via.db
  // LIVE-3782: a practice sandbox never syncs with a real calendar, on demand or in the background run.
  if (await isSandboxSpace(space.id)) return { ok: false, pushed: 0, busy: 0, conflicts: [], error: 'sandbox' }
  const connection = await readSyncConnection(space.id, provider, db)
  if (!connection || connection.state !== 'connected') return { ok: false, pushed: 0, busy: 0, conflicts: [], error: 'not_connected' }
  const stored = await openSyncTokens(connection, db)
  const outcome = stored ? await refreshCalendarTokens(stored) : ({ kind: 'refused' } as const)
  if (outcome.kind === 'retry') {
    // Google or the network hiccuped while refreshing: the grant may be fine, so say try again, not reconnect.
    await recordSyncResult(connection, { conflicts: connection.conflicts, label: null, error: 'The last sync did not finish. Try again in a moment.' }, db)
    return { ok: false, pushed: 0, busy: 0, conflicts: connection.conflicts, error: 'failed' }
  }
  const tokens = outcome.kind === 'ok' ? outcome.tokens : null
  if (!tokens) {
    await recordSyncResult(connection, { conflicts: connection.conflicts, label: null, error: 'Google stopped accepting this connection. Connect it again.' }, db)
    return { ok: false, pushed: 0, busy: 0, conflicts: connection.conflicts, error: 'reconnect' }
  }
  const refreshed = tokens !== stored ? tokens : undefined

  try {
    const now = new Date()
    const zone = resolveZone(space.timeZone)
    // THE WINDOW: from the start of the Space's today to the team calendar's own ceiling, the same
    // range the events reader uses, so the two sides are judged over exactly one stretch of time.
    const today = dayInZone(now, zone)
    const ceiling = adminEventCeilingDay(now)
    const fromMs = eventInstant(`${today}T00:00:00`, zone)?.getTime() ?? now.getTime()
    let toMs = eventInstant(`${ceiling}T00:00:00`, zone)?.getTime() ?? now.getTime()
    const rows = await listEventsForSpace(space.id, { limit: EVENT_LIMIT, fromDay: today, toDay: ceiling })
    // A full page means more events may exist past the last one read, so the window stops there and
    // no copy of an unread event is mistaken for a deleted one.
    if (rows.length === EVENT_LIMIT) {
      const last = eventInstant(rows[rows.length - 1].starts_at, rows[rows.length - 1].time_zone)
      if (last) toMs = last.getTime()
    }
    // BOOK-011: booked sessions ride the same push. The reader answers only a caller who may edit the Space;
    // the background run has no caller and uses the unchecked twin, having proved an owner or admin itself.
    const booked = db ? await listCalendarBookingsForSync(space.id) : await listCalendarBookings(space.id)
    const local = [...localEvents(rows), ...localBookings(booked.bookings, booked.timeZone, space.slug ?? null)].filter((e) => {
      const at = eventInstant(e.startsAt, e.timeZone)?.getTime()
      return at !== undefined && at >= fromMs && at < toMs
    })

    const remote = await listGoogleCalendarWindow({
      accessToken: tokens.accessToken,
      calendarId: connection.calendarId,
      timeMin: new Date(fromMs).toISOString(),
      timeMax: new Date(toMs).toISOString(),
    })
    const plan = planPush(local, remote.events, {
      force: new Set(answers.force ?? []),
      detach: new Set(answers.detach ?? []),
      window: { fromMs, toMs },
      spaceId: space.id,
    })
    let pushed = 0
    for (const op of plan.ops.slice(0, MAX_WRITES)) {
      const result = await applyGoogleCalendarOp({ accessToken: tokens.accessToken, calendarId: connection.calendarId, op })
      if (result.kind === 'done') pushed++
    }

    // PULL: busy time that is still running or still ahead, mirrored as Unavailable blocks. Judged by its END
    // (SCAN-1471): a trip from last week to Friday is busy today, and Google already returns it (timeMin is
    // matched against an event's end).
    const fromWall = `${today}T00:00:00Z`
    const wanted = busyBlocks(remote.events, zone).filter((b) => Date.parse(b.endsAt) > Date.parse(fromWall))
    const mirrored = await listMirroredBlocks(space.id, provider, fromWall, db)
    const stale = mirrored.filter((m) => m.connectionId !== connection.id)
    const diff = diffBusy(wanted, mirrored.filter((m) => m.connectionId === connection.id))
    await removeMirroredBlocks(space.id, [...diff.remove, ...stale.map((m) => m.id)], db)
    await insertMirroredBlocks(connection, diff.insert, zone, actorId, db)

    await recordSyncResult(connection, { conflicts: plan.conflicts, label: remote.label, error: null, tokens: refreshed }, db)
    return { ok: true, pushed, busy: wanted.length, conflicts: plan.conflicts }
  } catch (err) {
    log.warn('calendar_sync.run_failed', { provider, error: err instanceof Error ? err.message : String(err) })
    await recordSyncResult(connection, { conflicts: connection.conflicts, label: null, error: 'The last sync did not finish. Try again in a moment.', tokens: refreshed }, db)
    return { ok: false, pushed: 0, busy: 0, conflicts: connection.conflicts, error: 'failed' }
  }
}
