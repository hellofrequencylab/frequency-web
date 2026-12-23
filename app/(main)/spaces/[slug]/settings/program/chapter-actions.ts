'use server'

// Chapters and enrollment: the owner actions behind /settings/program/chapters and
// /settings/program/enrollment (Path B, round 4, decision 9).
//
// ADR-274 never-trust-client, the same shape as ./actions.ts: EVERY action re-resolves the caller
// and the Space by slug and re-reads the caller's seat and the Program tool before it writes, so
// a manager whose seat was removed, suspended or lowered between two clicks is refused on the
// second. A staff previewer is read-only (canManage only, never staffViewing). The Program and
// the Chapter are then proved from the database in lib/programs/chapters.ts: a channelId or
// circleId from another Space throws there, whatever the form posted.
//
// On any failure the manager comes back to the screen they were on with a short code it renders
// in plain words; nothing is half-saved silently.

import { redirect } from 'next/navigation'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { mayRunProgram } from '@/lib/programs/program-access'
import { listCirclesForSpace } from '@/lib/circles/store'
import {
  addProgramChapter,
  moveProgramChapter,
  removeProgramChapter,
  saveChapterNote,
  setChapterListed,
  setProgramEnrollment,
  startProgramChapter,
} from '@/lib/programs/chapters'
import { CHAPTER_NOTE_MAX, ENROLLMENT_NOTE_MAX } from '@/lib/programs/chapter-listings'
import { briefError, log } from '@/lib/log'

type Screen = 'chapters' | 'enrollment'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function screenPath(slug: string, screen: Screen): string {
  return `/spaces/${slug}/settings/program/${screen}`
}

/** Re-read on every call: who is asking, which Space, and whether they may run its Program NOW. */
async function requireChapterManager(slug: string, screen: Screen): Promise<{ spaceId: string; profileId: string }> {
  const denied = `${screenPath(slug, screen)}?error=denied`
  const caller = await getCallerProfile()
  const profileId = caller?.id ?? null
  if (!profileId) redirect(denied)
  const space = await getVisibleSpaceBySlug(slug, profileId)
  if (!space) redirect(denied)
  const { canManage } = await resolveSpaceManageAccess(space, profileId, caller?.webRole)
  // PATH A BOUNDARY: the seat and the `program` entitlement, read on this call (program-access.ts).
  if (!canManage || !(await mayRunProgram(space, profileId))) redirect(denied)
  return { spaceId: space.id, profileId }
}

function id(value: string, slug: string, screen: Screen): string {
  if (!UUID_RE.test(value)) redirect(`${screenPath(slug, screen)}?error=missing`)
  return value
}

/** Run one write and send the manager back. A refusal the data layer worded is logged, and the
 *  screen shows the plain "did not go through" line with a way to try again. */
async function run(slug: string, screen: Screen, action: string, write: () => Promise<void>, outcome: string | (() => string) = 'saved'): Promise<never> {
  try {
    await write()
  } catch (e) {
    log.warn('program.chapter_action_failed', { action, error: briefError(e) })
    redirect(`${screenPath(slug, screen)}?error=failed`)
  }
  redirect(`${screenPath(slug, screen)}?${typeof outcome === 'function' ? outcome() : outcome}=1`)
}

/** Start a Chapter: a private draft the manager hosts, already in the Program. Lands in the
 *  Circle's own editor, the same place "Start a Chapter" on the Channel page lands. */
export async function startChapterAsTeamAction(slug: string, channelId: string, _formData: FormData): Promise<void> {
  const who = await requireChapterManager(slug, 'chapters')
  let draftSlug: string
  try {
    draftSlug = (await startProgramChapter({ ...who, channelId: id(channelId, slug, 'chapters') })).slug
  } catch (e) {
    log.warn('program.chapter_action_failed', { action: 'start', error: briefError(e) })
    redirect(`${screenPath(slug, 'chapters')}?error=failed`)
  }
  redirect(`/circles/${draftSlug}/edit`)
}

/** Add one of this Space's own live Circles as a Chapter. The posted id is checked against the
 *  Space's Circles here; a draft, an archived Circle or another Space's Circle is refused. */
export async function addChapterAction(slug: string, channelId: string, formData: FormData): Promise<void> {
  const who = await requireChapterManager(slug, 'chapters')
  const circleId = String(formData.get('circleId') ?? '').trim()
  if (!circleId) redirect(`${screenPath(slug, 'chapters')}?error=missing`)
  const own = (await listCirclesForSpace(who.spaceId)).find((c) => c.id === circleId && c.status !== 'draft' && c.status !== 'archived')
  if (!own) redirect(`${screenPath(slug, 'chapters')}?error=circle`)
  await run(slug, 'chapters', 'add', () => addProgramChapter({ ...who, channelId: id(channelId, slug, 'chapters'), circleId: own.id }))
}

export async function saveChapterNoteAction(slug: string, channelId: string, circleId: string, formData: FormData): Promise<void> {
  const who = await requireChapterManager(slug, 'chapters')
  const note = String(formData.get('note') ?? '').trim()
  if (note.length > CHAPTER_NOTE_MAX) redirect(`${screenPath(slug, 'chapters')}?error=long`)
  await run(slug, 'chapters', 'note', () =>
    saveChapterNote({ ...who, channelId: id(channelId, slug, 'chapters'), circleId: id(circleId, slug, 'chapters'), note }),
  )
}

/** List or hide a Chapter. `screen` is where the button was pressed, so the manager lands back there. */
export async function setChapterListedAction(
  slug: string,
  channelId: string,
  circleId: string,
  listed: boolean,
  screen: Screen,
  _formData: FormData,
): Promise<void> {
  const back: Screen = screen === 'enrollment' ? 'enrollment' : 'chapters'
  const who = await requireChapterManager(slug, back)
  await run(slug, back, listed ? 'list' : 'hide', () =>
    setChapterListed({ ...who, channelId: id(channelId, slug, back), circleId: id(circleId, slug, back), listed: listed === true }),
  )
}

export async function moveChapterAction(
  slug: string,
  channelId: string,
  circleId: string,
  direction: 'up' | 'down',
  _formData: FormData,
): Promise<void> {
  const who = await requireChapterManager(slug, 'chapters')
  if (direction !== 'up' && direction !== 'down') redirect(`${screenPath(slug, 'chapters')}?error=missing`)
  // A move that changes nothing (already first, or already last) is reported as that, never as
  // "Order saved": the button for it stays reachable from the keyboard and reads as unavailable.
  let moved = false
  await run(
    slug,
    'chapters',
    'move',
    async () => {
      moved = await moveProgramChapter({ ...who, channelId: id(channelId, slug, 'chapters'), circleId: id(circleId, slug, 'chapters'), direction })
    },
    () => (moved ? 'moved' : 'edge'),
  )
}

export async function removeChapterAction(slug: string, channelId: string, circleId: string, _formData: FormData): Promise<void> {
  const who = await requireChapterManager(slug, 'chapters')
  await run(slug, 'chapters', 'remove', () =>
    removeProgramChapter({ ...who, channelId: id(channelId, slug, 'chapters'), circleId: id(circleId, slug, 'chapters') }),
    'removed',
  )
}

/** Open or close the Program to new Chapters. The optional line is what members read when it is closed. */
export async function setEnrollmentAction(slug: string, channelId: string, isOpen: boolean, formData: FormData): Promise<void> {
  const who = await requireChapterManager(slug, 'enrollment')
  const note = String(formData.get('note') ?? '').trim()
  if (note.length > ENROLLMENT_NOTE_MAX) redirect(`${screenPath(slug, 'enrollment')}?error=long`)
  await run(slug, 'enrollment', isOpen ? 'open' : 'close', () =>
    setProgramEnrollment({ ...who, channelId: id(channelId, slug, 'enrollment'), isOpen: isOpen === true, note }),
  )
}
