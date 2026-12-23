// How a Program lists its Chapters, and whether it is taking new ones (Path B, round 4).
//
// Storage only: the two tables of supabase/migrations/20270402110200_program_chapters_and_enrollment.sql.
// A Chapter is still a Circle. Nothing here writes a Circle; it records what the Space that runs
// the Program decided about listing it.
//
// NO ROW IS A VALID STATE, and so is NO TABLE. That migration is a proposal, so every read here
// is fail-soft: `available: false` means the tables are not there (or could not be read), and
// the callers then behave exactly as they did before this file existed. Writes are NOT fail-soft:
// a write that cannot land throws, so a manager is never told a choice was saved when it was not.
//
// Server-only (service-role client). AUTHZ IS THE CALLER'S JOB: the action layer proves the
// caller manages the Space, and that the Space runs the Program, before calling any write.
// This module imports nothing from lib/channels/programs.ts, which imports it.

import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'

function db(): SupabaseClient {
  return createAdminClient()
}

interface ChapterListing {
  circleId: string
  position: number
  published: boolean
  note: string | null
}

export interface ProgramEnrollment {
  isOpen: boolean
  note: string | null
}

/** listed = on the Program's list; hidden = a manager took it off; waiting = it arrived while
 *  enrollment was closed and nobody has decided yet. */
export type ChapterListingState = 'listed' | 'hidden' | 'waiting'

export const CHAPTER_NOTE_MAX = 160
export const ENROLLMENT_NOTE_MAX = 200
const OPEN: ProgramEnrollment = { isOpen: true, note: null }

/** PURE. The one rule for whether a Chapter is on the Program's list. */
export function chapterListingState(row: Pick<ChapterListing, 'published'> | undefined, enrollmentOpen: boolean): ChapterListingState {
  if (row) return row.published ? 'listed' : 'hidden'
  return enrollmentOpen ? 'listed' : 'waiting'
}

/** PURE. Chapters with a saved place come first, in that order; the rest keep the order they
 *  arrived in (the caller's own sort). Never mutates the input. */
export function orderChapters<T extends { id: string }>(chapters: readonly T[], rows: readonly ChapterListing[]): T[] {
  const place = new Map(rows.map((r) => [r.circleId, r.position]))
  const placed = chapters.filter((c) => place.has(c.id)).sort((a, b) => (place.get(a.id) as number) - (place.get(b.id) as number))
  return [...placed, ...chapters.filter((c) => !place.has(c.id))]
}

/** PURE. Move one id one step up or down. The same list comes back when it cannot move. */
export function moveInOrder(ids: readonly string[], id: string, direction: 'up' | 'down'): string[] {
  const i = ids.indexOf(id)
  const j = direction === 'up' ? i - 1 : i + 1
  if (i < 0 || j < 0 || j >= ids.length) return [...ids]
  const next = [...ids]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

export async function readChapterListings(channelId: string): Promise<{ available: boolean; rows: ChapterListing[] }> {
  try {
    const { data, error } = await db()
      .from('program_chapter_listings')
      .select('circle_id, position, published, note')
      .eq('channel_id', channelId)
      .order('position')
    if (error) return { available: false, rows: [] }
    return {
      available: true,
      rows: ((data ?? []) as { circle_id: string; position: number; published: boolean; note: string | null }[]).map((r) => ({
        circleId: r.circle_id,
        position: r.position,
        published: r.published !== false,
        note: r.note ?? null,
      })),
    }
  } catch {
    return { available: false, rows: [] }
  }
}

export async function readProgramEnrollment(channelId: string): Promise<{ available: boolean; enrollment: ProgramEnrollment }> {
  try {
    const { data, error } = await db().from('program_enrollment').select('is_open, note').eq('channel_id', channelId).maybeSingle()
    if (error) return { available: false, enrollment: OPEN }
    const row = data as { is_open: boolean; note: string | null } | null
    return { available: true, enrollment: row ? { isOpen: row.is_open !== false, note: row.note ?? null } : OPEN }
  } catch {
    return { available: false, enrollment: OPEN }
  }
}

const stamp = (profileId: string) => ({ updated_by: profileId, updated_at: new Date().toISOString() })

/** Save the whole order in one go. A Chapter with no row yet gets one that keeps the listing
 *  state it has now (`unlisted` names the ones that are waiting), so putting Chapters in order
 *  never lists one by accident. Rows that exist keep their own published flag and note. */
export async function writeChapterOrder(input: {
  channelId: string
  orderedCircleIds: readonly string[]
  existing: readonly ChapterListing[]
  unlisted: ReadonlySet<string>
  profileId: string
}): Promise<void> {
  const has = new Set(input.existing.map((r) => r.circleId))
  const at = (id: string) => input.orderedCircleIds.indexOf(id)
  // Rows go to the database sorted by id, whatever order they describe. Two managers saving two
  // different orders at the same moment then take their row locks in the same sequence, so one
  // waits for the other instead of deadlocking (seen on real Postgres: 40P01 without the sort,
  // test/local-db/programs_chapters.py).
  const known = input.orderedCircleIds.filter((id) => has.has(id)).sort()
  const fresh = input.orderedCircleIds.filter((id) => !has.has(id)).sort()
  if (known.length > 0) {
    const { error } = await db()
      .from('program_chapter_listings')
      .upsert(known.map((id) => ({ channel_id: input.channelId, circle_id: id, position: at(id), ...stamp(input.profileId) })), { onConflict: 'channel_id,circle_id' })
    if (error) throw new Error(error.message)
  }
  if (fresh.length > 0) {
    const { error } = await db()
      .from('program_chapter_listings')
      .upsert(
        fresh.map((id) => ({ channel_id: input.channelId, circle_id: id, position: at(id), published: !input.unlisted.has(id), ...stamp(input.profileId) })),
        { onConflict: 'channel_id,circle_id', ignoreDuplicates: true },
      )
    if (error) throw new Error(error.message)
  }
}

/** List or hide one Chapter, and optionally set its note. A new row goes to the end of the list. */
export async function writeChapterListing(input: {
  channelId: string
  circleId: string
  published?: boolean
  note?: string | null
  endPosition: number
  profileId: string
}): Promise<void> {
  const patch: Record<string, unknown> = { ...stamp(input.profileId) }
  if (input.published !== undefined) patch.published = input.published
  if (input.note !== undefined) patch.note = input.note
  const { data, error } = await db()
    .from('program_chapter_listings')
    .update(patch)
    .eq('channel_id', input.channelId)
    .eq('circle_id', input.circleId)
    .select('circle_id')
  if (error) throw new Error(error.message)
  if (Array.isArray(data) && data.length > 0) return
  const { error: insertError } = await db()
    .from('program_chapter_listings')
    .upsert(
      { channel_id: input.channelId, circle_id: input.circleId, position: input.endPosition, published: input.published ?? true, note: input.note ?? null, ...stamp(input.profileId) },
      { onConflict: 'channel_id,circle_id' },
    )
  if (insertError) throw new Error(insertError.message)
}

/** Forget what the Program said about a Chapter (used when it leaves the Program). */
export async function removeChapterListing(channelId: string, circleId: string): Promise<void> {
  const { error } = await db().from('program_chapter_listings').delete().eq('channel_id', channelId).eq('circle_id', circleId)
  if (error) throw new Error(error.message)
}

/** Keep these Chapters listed whatever happens to enrollment next: each one with no row yet gets
 *  a listed row. Rows that exist are left alone. Run BEFORE closing enrollment, so a Chapter that
 *  arrives in between waits for a decision and is never listed by the close itself. */
export async function pinListedChapters(channelId: string, circleIds: readonly string[], startPosition: number, profileId: string): Promise<void> {
  if (circleIds.length === 0) return
  const { error } = await db()
    .from('program_chapter_listings')
    .upsert(
      // Sorted by id for the same reason as writeChapterOrder: one lock order for every writer.
      circleIds
        .map((id, i) => ({ channel_id: channelId, circle_id: id, position: startPosition + i, published: true, ...stamp(profileId) }))
        .sort((x, y) => (x.circle_id < y.circle_id ? -1 : 1)),
      { onConflict: 'channel_id,circle_id', ignoreDuplicates: true },
    )
  if (error) throw new Error(error.message)
}

export async function writeProgramEnrollment(channelId: string, enrollment: ProgramEnrollment, profileId: string): Promise<void> {
  const { error } = await db()
    .from('program_enrollment')
    .upsert({ channel_id: channelId, is_open: enrollment.isOpen, note: enrollment.note, ...stamp(profileId) }, { onConflict: 'channel_id' })
  if (error) throw new Error(error.message)
}
