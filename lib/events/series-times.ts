// A NEW TIME, CARRIED TO THE LATER DATES OF A SERIES (LIVE-4643).
//
// "This event and all future dates" carried the title, the place and the price forward and left the time
// behind: a host who moved a weekly 6pm to 7pm changed one evening, and everyone coming to the next ones
// was still told six. A later date follows only where it still matches the time this date HAD, so one a
// host has set to its own hour keeps it. The day never moves here: that is the repeat rule's.
//
// The client is passed in, so this module opens no service-role door of its own.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/database.types'
import { queueDateChangeNotice } from '@/lib/events/date-change'

const DAY = 86_400_000

export interface EventTimes {
  starts_at: string | null
  ends_at: string | null
}

const span = (t: EventTimes) => (t.starts_at && t.ends_at ? Date.parse(t.ends_at) - Date.parse(t.starts_at) : null)
const clock = (iso: string) => ((Date.parse(iso) % DAY) + DAY) % DAY

/**
 * PURE. Where `date` should sit now, or null when it stays: it had its own time, or nothing changed.
 * Start and length are followed separately, because the settings form saves them one field at a time.
 */
export function followedTimes(date: EventTimes, before: EventTimes, after: EventTimes): EventTimes | null {
  if (!date.starts_at || !before.starts_at || !after.starts_at) return null
  if (clock(date.starts_at) !== clock(before.starts_at)) return null
  const start = Date.parse(date.starts_at) - clock(date.starts_at) + clock(after.starts_at)
  const length = span(date) === span(before) ? span(after) : span(date)
  if (start === Date.parse(date.starts_at) && length === span(date)) return null
  return { starts_at: new Date(start).toISOString(), ends_at: length === null ? null : new Date(start + length).toISOString() }
}

/** The date's times as they stand, read before the save. Null when they could not be read. */
export async function readEventTimes(admin: SupabaseClient<Database>, eventId: string): Promise<EventTimes | null> {
  const { data, error } = await admin.from('events').select('starts_at, ends_at').eq('id', eventId).maybeSingle()
  return error ? null : data
}

/**
 * Call after the edited date is saved, with its times as they were. Everyone holding a place on a date
 * whose start moved gets the same notice a single change sends. Returns how many dates moved. Throws when
 * the series could not be read or a date could not be written, so the save never claims it reached them.
 */
export async function carryTimesForward(
  admin: SupabaseClient<Database>,
  eventId: string,
  before: EventTimes | null,
): Promise<number> {
  if (!before) throw new Error('The old time could not be read.')
  if (!before.starts_at) return 0
  const { data: origin, error } = await admin.from('events').select('starts_at, ends_at, parent_event_id').eq('id', eventId).maybeSingle()
  if (error || !origin) throw new Error('The later dates could not be read.')
  if (!origin.starts_at || (clock(origin.starts_at) === clock(before.starts_at) && span(origin) === span(before))) return 0

  // "Later" is judged from wherever this date sat first, so moving it past the next one skips nobody.
  const from = [before.starts_at, origin.starts_at].map((t) => Date.parse(t)).sort((a, b) => a - b)[0]
  const { data: later, error: readErr } = await admin
    .from('events')
    .select('id, starts_at, ends_at, time_zone')
    .eq('parent_event_id', origin.parent_event_id ?? eventId)
    .neq('id', eventId)
    .eq('is_cancelled', false)
    .gt('starts_at', new Date(Math.max(from, Date.now())).toISOString())
    .order('starts_at', { ascending: true })
  if (readErr) throw new Error('The later dates could not be read.')

  let moved = 0
  let missed = 0
  for (const date of later ?? []) {
    const next = followedTimes(date, before, origin)
    if (!next) continue
    const { error: writeErr } = await admin.from('events').update({ starts_at: next.starts_at, ends_at: next.ends_at })
      .eq('id', date.id).eq('starts_at', date.starts_at!)
    if (writeErr) {
      missed++
      continue
    }
    moved++
    await queueDateChangeNotice(date.id, { starts_at: date.starts_at, time_zone: date.time_zone })
  }
  if (missed) throw new Error(`${missed} later ${missed === 1 ? 'date' : 'dates'} could not be moved.`)
  return moved
}
