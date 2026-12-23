// Chapter and enrollment management for a Program a Space runs (Path B, round 4, decision 9).
//
// The Space console's Chapters and Enrollment screens read and write through here. A Chapter is a
// Circle that carries the Program's Channel (lib/channels/programs.ts). What a manager can do:
//   start one   a private draft from the blueprint, hosted by the manager, already in the Program
//   add one     one of the Space's own live Circles becomes a Chapter
//   edit        the short line the Program says about a Chapter
//   reorder     the Program's own order, shown on its Channel
//   list, hide  whether the Program shows the Chapter (the Circle itself is untouched)
//   remove      the Circle stops being a Chapter and keeps its host, members and events
//   open, close whether the Program takes NEW Chapters; closing never hides one already listed
//
// Server-only (service-role client). AUTHZ IS THE CALLER'S JOB: chapter-actions.ts re-reads the
// caller's seat on every write. Every write here still proves two things itself, from the
// database and never from the form: the Space runs this Program, and the Circle is its Chapter.

import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { anyChannelFilter } from '@/lib/circles/channels'
import { secondaryCircleIds } from '@/lib/circles/channel-carriers'
import { addCircleToChannel, getCircleChannelIds, getProgram, removeCircleFromChannel, startChapter } from '@/lib/channels/programs'
import {
  CHAPTER_NOTE_MAX,
  ENROLLMENT_NOTE_MAX,
  chapterListingState,
  moveInOrder,
  orderChapters,
  pinListedChapters,
  readChapterListings,
  readProgramEnrollment,
  removeChapterListing,
  writeChapterListing,
  writeChapterOrder,
  writeProgramEnrollment,
  type ChapterListingState,
  type ProgramEnrollment,
} from './chapter-listings'

function db(): SupabaseClient {
  return createAdminClient()
}

export interface ManagedChapter {
  id: string
  name: string
  slug: string
  /** The Circle's own status: draft, forming or active. */
  status: string
  city: string | null
  memberCount: number
  memberCap: number
  hostName: string | null
  state: ChapterListingState
  note: string | null
}

export interface ProgramChaptersView {
  /** False when the listing tables are not there yet: the screens show a notice and no controls. */
  available: boolean
  enrollment: ProgramEnrollment
  chapters: ManagedChapter[]
}

interface Scope {
  spaceId: string
  channelId: string
  profileId: string
}

/** The Space must run this Program. Returned so callers can read its pause switch. */
async function requireOwnProgram(scope: Pick<Scope, 'spaceId' | 'channelId'>) {
  const program = await getProgram(scope.channelId)
  if (!program || program.ownerSpaceId !== scope.spaceId) throw new Error('That Program belongs to a different Space.')
  return program
}

/** The Circle must carry this Program's Channel right now. */
async function requireChapter(channelId: string, circleId: string): Promise<void> {
  const carried = await getCircleChannelIds(circleId)
  if (!carried || !carried.includes(channelId)) throw new Error('That Circle is not a Chapter of this Program.')
}

/** Every Chapter of the Program, drafts included, in the Program's order. Throws when the
 *  Circles cannot be read, so the page shows a failure and never an empty list it cannot trust. */
export async function loadProgramChapters(channelId: string): Promise<ProgramChaptersView> {
  const admin = db()
  const secondary = await secondaryCircleIds(admin, channelId)
  const { data, error } = await admin
    .from('circles')
    .select('id, name, slug, status, city, member_count, member_cap, host_id')
    .or(anyChannelFilter(channelId, secondary))
    .neq('status', 'archived')
    .order('member_count', { ascending: false })
  if (error) throw new Error(`program chapters: ${error.message}`)
  const rows = (data ?? []) as Record<string, unknown>[]

  const hostIds = [...new Set(rows.map((r) => r.host_id).filter((v): v is string => typeof v === 'string'))]
  const hosts = new Map<string, string>()
  if (hostIds.length > 0) {
    const { data: people } = await admin.from('profiles').select('id, display_name').in('id', hostIds)
    for (const p of (people ?? []) as { id: string; display_name: string | null }[]) {
      if (p.display_name?.trim()) hosts.set(p.id, p.display_name.trim())
    }
  }

  const [listings, enrollment] = await Promise.all([readChapterListings(channelId), readProgramEnrollment(channelId)])
  const rowOf = new Map(listings.rows.map((r) => [r.circleId, r]))
  const chapters: ManagedChapter[] = rows.map((r) => {
    const id = String(r.id)
    return {
      id,
      name: String(r.name),
      slug: String(r.slug),
      status: String(r.status),
      city: r.city == null ? null : String(r.city),
      memberCount: typeof r.member_count === 'number' ? r.member_count : 0,
      memberCap: typeof r.member_cap === 'number' ? r.member_cap : 0,
      hostName: typeof r.host_id === 'string' ? hosts.get(r.host_id) ?? null : null,
      state: chapterListingState(rowOf.get(id), enrollment.enrollment.isOpen),
      note: rowOf.get(id)?.note ?? null,
    }
  })
  return {
    available: listings.available && enrollment.available,
    enrollment: enrollment.enrollment,
    chapters: orderChapters(chapters, listings.rows),
  }
}

/** Start a Chapter as the Program's own team: a private draft the manager hosts, already in the
 *  Program and listed once its Circle goes live. Allowed while enrollment is closed. */
export async function startProgramChapter(scope: Scope): Promise<{ circleId: string; slug: string }> {
  await requireOwnProgram(scope)
  const { rows } = await readChapterListings(scope.channelId)
  const draft = await startChapter({ channelId: scope.channelId, profileId: scope.profileId, asProgramTeam: true })
  await writeChapterListing({ channelId: scope.channelId, circleId: draft.circleId, published: true, endPosition: rows.length, profileId: scope.profileId })
  return draft
}

/** Make one of the Space's own live Circles a Chapter. The caller has already proved the Circle
 *  is this Space's and live; this proves the Program is this Space's and not paused. */
export async function addProgramChapter(scope: Scope & { circleId: string }): Promise<void> {
  const program = await requireOwnProgram(scope)
  if (!program.isActive) throw new Error('This Program is paused. Resume it before adding a Chapter.')
  const { rows } = await readChapterListings(scope.channelId)
  // Already a Chapter (a second press): leave its Channels alone and just make sure it is listed.
  const carried = await getCircleChannelIds(scope.circleId)
  if (!carried?.includes(scope.channelId)) await addCircleToChannel({ circleId: scope.circleId, channelId: scope.channelId })
  await writeChapterListing({ channelId: scope.channelId, circleId: scope.circleId, published: true, endPosition: rows.length, profileId: scope.profileId })
}

/** Save the short line the Program says about a Chapter. Empty clears it. */
export async function saveChapterNote(scope: Scope & { circleId: string; note: string }): Promise<void> {
  await requireOwnProgram(scope)
  await requireChapter(scope.channelId, scope.circleId)
  const note = scope.note.trim()
  if (note.length > CHAPTER_NOTE_MAX) throw new Error(`Keep the line to ${CHAPTER_NOTE_MAX} characters.`)
  const view = await loadProgramChapters(scope.channelId)
  const chapter = view.chapters.find((c) => c.id === scope.circleId)
  const { rows } = await readChapterListings(scope.channelId)
  await writeChapterListing({
    channelId: scope.channelId,
    circleId: scope.circleId,
    note: note || null,
    // A first row must not change whether the Chapter is listed.
    published: rows.some((r) => r.circleId === scope.circleId) ? undefined : chapter?.state === 'listed',
    endPosition: rows.length,
    profileId: scope.profileId,
  })
}

/** List a Chapter on the Program, or hide it. The Circle itself is not touched. */
export async function setChapterListed(scope: Scope & { circleId: string; listed: boolean }): Promise<void> {
  await requireOwnProgram(scope)
  await requireChapter(scope.channelId, scope.circleId)
  const { rows } = await readChapterListings(scope.channelId)
  await writeChapterListing({ channelId: scope.channelId, circleId: scope.circleId, published: scope.listed, endPosition: rows.length, profileId: scope.profileId })
}

/** Move a Chapter one place up or down the Program's list. Saves the whole order at once, so two
 *  managers moving at the same moment leave one complete order and never a half-swapped one. */
export async function moveProgramChapter(scope: Scope & { circleId: string; direction: 'up' | 'down' }): Promise<boolean> {
  await requireOwnProgram(scope)
  await requireChapter(scope.channelId, scope.circleId)
  const [view, listings] = await Promise.all([loadProgramChapters(scope.channelId), readChapterListings(scope.channelId)])
  const ids = view.chapters.map((c) => c.id)
  const next = moveInOrder(ids, scope.circleId, scope.direction)
  // Already first (or last): nothing to save, and the caller says so instead of "Order saved".
  // The screen leaves that button focusable so the keyboard does not lose its place (round 5).
  if (next.every((id, i) => id === ids[i])) return false
  await writeChapterOrder({
    channelId: scope.channelId,
    orderedCircleIds: next,
    existing: listings.rows,
    unlisted: new Set(view.chapters.filter((c) => c.state !== 'listed').map((c) => c.id)),
    profileId: scope.profileId,
  })
  return true
}

/** Take a Chapter out of the Program. It stays a Circle with its host, members and events. */
export async function removeProgramChapter(scope: Scope & { circleId: string }): Promise<void> {
  await requireOwnProgram(scope)
  await requireChapter(scope.channelId, scope.circleId)
  await removeCircleFromChannel({ circleId: scope.circleId, channelId: scope.channelId })
  await removeChapterListing(scope.channelId, scope.circleId)
}

/** Open or close the Program to NEW Chapters. Closing first pins every Chapter that is listed
 *  now, so none of them drops off the list, and one that arrives during the close waits. */
export async function setProgramEnrollment(scope: Scope & { isOpen: boolean; note: string }): Promise<void> {
  await requireOwnProgram(scope)
  const note = scope.note.trim()
  if (note.length > ENROLLMENT_NOTE_MAX) throw new Error(`Keep the line to ${ENROLLMENT_NOTE_MAX} characters.`)
  if (!scope.isOpen) {
    const [view, listings] = await Promise.all([loadProgramChapters(scope.channelId), readChapterListings(scope.channelId)])
    if (!listings.available) throw new Error('Enrollment settings are not available yet.')
    const has = new Set(listings.rows.map((r) => r.circleId))
    await pinListedChapters(scope.channelId, view.chapters.filter((c) => c.state === 'listed' && !has.has(c.id)).map((c) => c.id), listings.rows.length, scope.profileId)
  }
  await writeProgramEnrollment(scope.channelId, { isOpen: scope.isOpen, note: scope.isOpen ? null : note || null }, scope.profileId)
}
