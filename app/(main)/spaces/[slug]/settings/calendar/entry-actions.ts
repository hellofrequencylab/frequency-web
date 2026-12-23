'use server'

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import {
  candidateWrites,
  STALE_ENTRY,
  entryToInput,
  MAX_CANDIDATE_DATES,
  occurrenceWrite,
  parseEntryInput,
  seriesLandsOn,
  type EntryInput,
} from '@/lib/calendar/entries'
import { asDayKey, seriesRule, withExceptionDate } from '@/lib/calendar/pencil-series'
import { parseDayNoteInput, type DayNoteInput } from '@/lib/calendar/day-notes'
import { deleteDayNote, insertDayNote, listDayNotes, updateDayNote } from '@/lib/calendar/day-notes-store'
import {
  countOptionGroup,
  deleteCalendarEntryRow,
  getCalendarEntryRow,
  insertCalendarEntries,
  keepPencilDateRow,
  listStaffCalendarItems,
  setEntryExceptionDates,
  splitCalendarSeriesRow,
  updateCalendarEntryRow,
} from '@/lib/calendar/entries-store'
import { patchSpacePreferences, writeSpaceTimeZone } from '@/lib/spaces/store'
import { isValidTimeZone } from '@/lib/time/zone'
import { adaptCalendar } from '@/lib/calendar/planner/adapters'
import { addDays, diffDays } from '@/lib/calendar/planner/days'
import type { PlannerItem } from '@/lib/calendar/planner/types'
import { listBookingCalendarItems } from '@/lib/calendar/bookings-store'
import { entryKind, entryStage } from '@/lib/calendar/registry'
import { recordPlanActivity } from '@/lib/calendar/plan-activity-store'
import { shortDateLabel } from '@/lib/calendar/short-date'
import { reanchorPlanTodos, transitionPlanStage } from './plan-actions'
import { log } from '@/lib/log'

// THE PRIVATE CALENDAR ACTIONS (ADR-1385). Create, edit and delete a Space's private entries, and read
// one month of them. Gated twice: here (the caller edits this Space and it has the Calendar function)
// for a plain error, and in the database (the RLS quad on space_calendar_entries) as the real lock,
// since every write runs on the caller's own session.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function resolveEditor(slug: string): Promise<{ spaceId: string; profileId: string } | null> {
  if (typeof slug !== 'string') return null
  const caller = await getCallerProfile()
  if (!caller?.id) return null
  const space = await getVisibleSpaceBySlug(slug, caller.id)
  if (!space) return null
  const caps = await getSpaceCapabilities(space, caller.id, { freshMembership: true })
  if (!caps.canEditProfile || !spaceFunctionAccess(space, 'events', caps.role)) return null
  return { spaceId: space.id, profileId: caller.id }
}

/** A typed date can be outside the displayed months. Return only the times the
 * caller may compare, never staff notes, guest details or private titles. */
export async function reviewCalendarDates(
  slug: string,
  entryId: string,
  from: string,
  through: string,
): Promise<ActionResult<PlannerItem[]>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  if (!UUID_RE.test(entryId)) return fail('That date no longer exists.')
  if (!from || !through || asDayKey(from) !== from || asDayKey(through) !== through || through < from || diffDays(from, through) > 366) {
    return fail('Choose a valid date range within one year.')
  }
  const current = await getCalendarEntryRow(editor.spaceId, entryId)
  if (!current || current.published_event_id) return fail('That date no longer exists.')
  const closing = current.kind === 'unavailable'
  // A meeting also competes with bookings and other meetings, not only with closed time (LIVE-4734).
  const meets = !closing && entryKind(current.kind)?.layer === 'private'
  const until = addDays(through, 1)
  try {
    const [staff, booked] = await Promise.all([
      listStaffCalendarItems(editor.spaceId, from, until, { editable: true, requireComplete: true }),
      closing || meets ? listBookingCalendarItems(editor.spaceId, from, until, current.time_zone) : [],
    ])
    const { items } = adaptCalendar({ ownSpaceId: editor.spaceId, events: [...staff, ...booked], plans: [], todos: [] })
    return ok(items
      .filter(row => row.entryId !== entryId && row.kind !== 'cancelled' && ((row.kind === 'unavailable') !== closing || (meets && row.kind === 'private')))
      .map(({ id, kind, date, end, startMin, durMin }) => ({
        id, kind, date, end, startMin, durMin, title: kind === 'unavailable' ? 'Unavailable' : 'Scheduled time',
      })))
  } catch {
    return fail('Could not check the new date. Your original time is unchanged. Try again.')
  }
}

/** The sentence a standalone date's record keeps for one save: the first thing that changed. */
function standaloneChangeWords(
  before: { title: string; starts_at: string; stage: string | null },
  after: { title: string; starts_at: string; stage: string | null },
): string {
  if (before.title !== after.title) return `Renamed to "${after.title}".`
  if (before.starts_at.slice(0, 10) !== after.starts_at.slice(0, 10)) return `Moved to ${shortDateLabel(after.starts_at.slice(0, 10))}.`
  if (before.stage !== after.stage) return `Moved to ${entryStage(after.stage)?.label ?? 'a new stage'}.`
  return 'Saved changes.'
}

function revalidate(slug: string) {
  revalidatePath(`/spaces/${slug}/settings/calendar`)
  revalidatePath(`/spaces/${slug}/calendar`)
}

/** THE SPACE'S OWN TIME ZONE (LIVE-471). The zone every new Pencil and every Vera proposal is
 *  written in, and the words the console header prints beside the month. An empty string CLEARS it
 *  back to "never said", where the calendar falls back to the viewer's browser zone.
 *
 *  Gated exactly like every other write on this page (`resolveEditor`: the caller can edit this
 *  Space and it has the Calendar function), and the name is validated against the runtime tz
 *  database before it is stored, so a typo can never become the zone a team's dates are kept in. */
export async function setSpaceTimeZone(slug: string, zone: string): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  const next = typeof zone === 'string' ? zone.trim() : ''
  if (next && !isValidTimeZone(next)) {
    return fail('That is not a time zone we know. Try a name like America/New_York.')
  }
  const saved = await writeSpaceTimeZone(editor.spaceId, next || null)
  if (!saved) return fail('Could not save your time zone. Try again.')
  revalidate(slug)
  return ok()
}

/**
 * Turn this Space's sky markers on or off (LIVE-526).
 *
 * Saves through the calendar's OWN gated action rather than a second form, exactly as
 * `setSpaceTimeZone` above and as Day notes does: `resolveEditor` already requires
 * `canEditProfile` AND the `events` function, which is the same door the rest of this page uses.
 *
 * The write is SPARSE and key-scoped (SCAN-833): turning it off deletes the key rather than
 * writing false, so a Space that never wanted this keeps a clean blob.
 */
export async function setSpaceSkyMarkers(slug: string, enabled: boolean): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  // Key-scoped (SCAN-833): `skyMarkers: true` sets the key, `null` deletes it, and nothing else in
  // the blob is read or rewritten, so a concurrent editor autosave is never reverted.
  const saved = await patchSpacePreferences(editor.spaceId, { skyMarkers: enabled === true ? true : null })
  if (!saved) return fail('Could not save that. Try again.')
  revalidate(slug)
  return ok()
}

export async function saveCalendarEntry(
  slug: string,
  entryId: string | null,
  input: EntryInput,
): Promise<ActionResult<void | { revision: string }>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  if (entryId !== null && !UUID_RE.test(entryId)) return fail('That date no longer exists.')
  const parsed = parseEntryInput(input)
  if ('error' in parsed) return fail(parsed.error)
  const w = parsed.data
  // Candidate dates only exist while an event on its way is still a Pencil.
  const extra = w.stage === 'pencil' ? candidateWrites(w, input.candidateDates) : []
  if ('error' in extra) return fail(extra.error)

  let res: { data: unknown; revision?: string } | { error: string }
  /** Set when a Plan-linked date actually changed day, so its anchored to-dos follow it. */
  let movedPlanId: string | null = null
  /** What a standalone date's edit says in its own record (it has no Plan to speak through). */
  let entryNote: string | null = null
  if (!entryId) {
    res = await insertCalendarEntries(editor.spaceId, [w, ...extra], editor.profileId)
  } else {
    const current = await getCalendarEntryRow(editor.spaceId, entryId)
    if (!current) return fail('That date no longer exists.')
    if (!current.updated_at || current.updated_at !== input.revision || current.published_event_id) {
      revalidate(slug)
      return fail(STALE_ENTRY)
    }
    const inGroup = current.option_group ? await countOptionGroup(editor.spaceId, current.option_group) : 1
    // A date that is one of several must be settled before it moves on, or the other dates would be
    // left behind as stray Pencils of something that is already Planning.
    if (inGroup > 1 && w.kind !== current.kind) return fail('This is one of several possible dates. Keep one date before you change its type.')
    if (inGroup > 1 && w.stage !== 'pencil') return fail('This is one of several possible dates. Keep one date before you move it past Pencil.')
    if (inGroup + extra.length > MAX_CANDIDATE_DATES) return fail(`A Pencil can carry ${MAX_CANDIDATE_DATES} dates at most.`)
    if (current.plan_id && w.stage && w.stage !== current.stage) {
      const planStage = w.stage === 'planning' ? 'plan' : w.stage
      // The stage RPC updates every linked Pencil and advances each revision. Never
      // replay an old form over that change or quietly drop an unrelated edit.
      const stageOnly = parseEntryInput({ ...entryToInput(current), stage: w.stage })
      if ('error' in stageOnly || extra.length || JSON.stringify(stageOnly.data) !== JSON.stringify(w)) {
        return fail('Save your other changes before changing the project stage.')
      }
      return transitionPlanStage(slug, current.plan_id, planStage)
    }
    if (extra.length === 0) {
      res = await updateCalendarEntryRow(editor.spaceId, entryId, w, current.updated_at)
    } else {
      const group = current.option_group ?? crypto.randomUUID()
      res = await updateCalendarEntryRow(editor.spaceId, entryId, w, current.updated_at, group)
      if (!('error' in res)) res = await insertCalendarEntries(editor.spaceId, extra, editor.profileId, group)
    }
    // MOVE THE DATE, MOVE THE PREP LIST (ADR-1386 P5). The one mechanic that makes an attached
    // checklist worth more than a notes app: every to-do anchored "14 days before" stays 14 days
    // before when the date slips, and a to-do with a fixed date stays put.
    if (!('error' in res) && current.plan_id && current.starts_at.slice(0, 10) !== w.starts_at.slice(0, 10)) {
      movedPlanId = current.plan_id
    }
    if (!('error' in res) && !current.plan_id) entryNote = standaloneChangeWords(current, w)
  }
  if ('error' in res) {
    if (res.error === STALE_ENTRY) revalidate(slug)
    return fail(res.error)
  }
  if (entryId && entryNote) {
    await recordPlanActivity({
      entryId,
      actorProfileId: editor.profileId,
      actorSpaceId: editor.spaceId,
      kind: 'field',
      summary: entryNote,
    })
  }
  // THE PLAN'S RECORD (LIVE-543): a date added to a Plan, or a Plan's date moved to another day.
  if (!entryId && w.plan_id) {
    await recordPlanActivity({
      planId: w.plan_id,
      actorProfileId: editor.profileId,
      actorSpaceId: editor.spaceId,
      kind: 'date_added',
      summary: `Added "${w.title}" on ${shortDateLabel(w.starts_at.slice(0, 10))}.`,
    })
  }
  if (movedPlanId) {
    await recordPlanActivity({
      planId: movedPlanId,
      actorProfileId: editor.profileId,
      actorSpaceId: editor.spaceId,
      kind: 'date_moved',
      summary: `Moved "${w.title}" to ${shortDateLabel(w.starts_at.slice(0, 10))}.`,
    })
    // The DATE moved, and it moved successfully. A checklist that failed to follow it is a real
    // regression, but it is not a reason to tell the owner their date did not save — so it is
    // reported to the log, where a gate can see it, rather than swallowed or thrown at the form.
    const anchored = await reanchorPlanTodos(slug, movedPlanId)
    if ('error' in anchored) {
      log.error('calendar.plan.reanchor_failed', {
        plan_id: movedPlanId,
        entry_id: entryId,
        day_key: w.starts_at.slice(0, 10),
      })
    }
  }
  revalidate(slug)
  return res.revision ? ok({ revision: res.revision }) : ok()
}

export async function deleteCalendarEntry(slug: string, entryId: string): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  if (!UUID_RE.test(entryId)) return fail('That date no longer exists.')
  // A tombstone, not a destruction (LIVE-536): the row keeps `removed_at` + `removed_by` and every
  // reader filters it out, so a date deleted by mistake — including a whole repeating series, which
  // is ONE row — can be brought back.
  const res = await deleteCalendarEntryRow(editor.spaceId, entryId, editor.profileId)
  if ('error' in res) return fail(res.error)
  revalidate(slug)
  return ok()
}

/** SKIP ONE DATE OF A REPEATING PENCIL (PROG-CAL5). Appends the occurrence's day to the master's
 *  `exception_dates`, and that is the whole write: the rule is untouched, the cadence carries on
 *  around the gap, and the date comes back only when a person removes it in the drawer. Gated
 *  exactly like deleteCalendarEntry: the caller edits this Space, and the table's RLS is the lock. */
export async function skipPencilDate(slug: string, entryId: string, dayKey: string): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  if (!UUID_RE.test(entryId)) return fail('That date no longer exists.')
  const day = asDayKey(dayKey)
  if (!day) return fail('Pick a valid date to skip.')
  const current = await getCalendarEntryRow(editor.spaceId, entryId)
  if (!current) return fail('That date no longer exists.')
  if (!seriesRule(current)) return fail('This date does not repeat, so there is nothing to skip. Delete it instead.')
  // A simultaneous split can add another skipped day after this read. Never erase it.
  if (!current.updated_at || current.published_event_id) return fail(STALE_ENTRY)
  const res = await setEntryExceptionDates(editor.spaceId, entryId, withExceptionDate(current.exception_dates, day), current.updated_at)
  if ('error' in res) {
    if (res.error === STALE_ENTRY) revalidate(slug)
    return fail(res.error)
  }
  revalidate(slug)
  return ok()
}

/**
 * ONE DATE OF A REPEATING ENTRY, CHANGED ON ITS OWN (LIVE-534). "This date only" in the save dialog.
 *
 * A repeating entry is one row, so the only way to change one date is to SPLIT the series: the master
 * gains the day in `exception_dates` and a new one-off row carries the edited values for that day.
 * That pair is written by ONE database function (public.split_calendar_series, through
 * splitCalendarSeriesRow) so it lands together or not at all; nothing here writes either half alone.
 *
 * What the override carries is decided in lib/calendar/entries.ts (`occurrenceWrite`): the form's
 * fields on the occurrence's own day, or on the day the person moved it to. The Plan link travels
 * with it (a Plan-linked series' date is still that Plan's date), and its stage is its own: a Plan is
 * NOT transitioned by one date changing stage, because the series is the Plan's date, not this one.
 * A date that is one of several candidate dates is refused, the way saveCalendarEntry refuses to move
 * it on: keep one date first.
 */
export async function saveCalendarEntryOccurrence(
  slug: string,
  entryId: string,
  dayKey: string,
  input: EntryInput,
): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  if (!UUID_RE.test(entryId)) return fail('That date no longer exists.')
  const day = asDayKey(dayKey)
  if (!day) return fail('Pick a valid date to change.')
  const parsed = parseEntryInput(input)
  if ('error' in parsed) return fail(parsed.error)
  const current = await getCalendarEntryRow(editor.spaceId, entryId)
  if (!current) return fail('That date no longer exists.')
  if (!current.updated_at || current.updated_at !== input.revision || current.published_event_id) {
    revalidate(slug)
    return fail(STALE_ENTRY)
  }
  if (!seriesRule(current)) return fail('This date does not repeat, so there is no series to take it out of. Save it instead.')
  if (current.option_group && (await countOptionGroup(editor.spaceId, current.option_group)) > 1) {
    return fail('This is one of several possible dates. Keep one date before you change one of its dates.')
  }
  if (!seriesLandsOn(current, day)) return fail('That day is not one of the dates this series lands on.')
  const res = await splitCalendarSeriesRow(editor.spaceId, entryId, day, occurrenceWrite(current, day, parsed.data), current.updated_at)
  if ('error' in res) {
    if (res.error === STALE_ENTRY) revalidate(slug)
    return fail(res.error)
  }
  revalidate(slug)
  return ok()
}

/** Keep one candidate date of a pencil and remove the others, atomically (ADR-1386, ADR-1388). */
export async function pickPencilDate(slug: string, entryId: string): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  if (!UUID_RE.test(entryId)) return fail('That date no longer exists.')
  const res = await keepPencilDateRow(editor.spaceId, entryId)
  if ('error' in res) return fail(res.error)
  revalidate(slug)
  return ok()
}

async function nextDayNoteSort(spaceId: string): Promise<number> {
  return (await listDayNotes(spaceId)).length
}

export async function saveDayNote(slug: string, id: string | null, input: DayNoteInput): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  if (id !== null && !UUID_RE.test(id)) return fail('That note no longer exists.')
  const parsed = parseDayNoteInput(input)
  if ('error' in parsed) return fail(parsed.error)
  const res = id
    ? await updateDayNote(editor.spaceId, id, parsed.data)
    : await insertDayNote(editor.spaceId, parsed.data, editor.profileId, await nextDayNoteSort(editor.spaceId))
  if ('error' in res) return fail(res.error)
  revalidate(slug)
  return ok()
}

export async function removeDayNote(slug: string, id: string): Promise<ActionResult<void>> {
  const editor = await resolveEditor(slug)
  if (!editor) return fail('You do not have access to this calendar.')
  if (!UUID_RE.test(id)) return fail('That note no longer exists.')
  const res = await deleteDayNote(editor.spaceId, id)
  if ('error' in res) return fail(res.error)
  revalidate(slug)
  return ok()
}
