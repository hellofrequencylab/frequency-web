'use server'

import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import {
  SAVED_VIEWS_PER_PERSON,
  WORK_VIEW_SCREENS,
  cleanViewName,
  cleanViewQuery,
  viewQueryKey,
  type SavedView,
  type WorkViewScreen,
} from './saved-views'
import { deleteSavedView, insertSavedView, listSavedViews, setSavedViewShared } from './saved-views-store'

// SAVED VIEWS, the doors (owner 2026-12-15). The same two-part gate as the to-do and project actions: a
// person who can edit the Space, on a Space that has Projects switched on. The rows themselves are read
// and written on the caller's own session, so RLS holds the line a second time.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

async function resolveTeammate(slug: string): Promise<{ spaceId: string; profileId: string } | null> {
  if (typeof slug !== 'string') return null
  const caller = await getCallerProfile()
  if (!caller?.id) return null
  const space = await getVisibleSpaceBySlug(slug, caller.id)
  if (!space) return null
  const caps = await getSpaceCapabilities(space, caller.id)
  if (!caps.canEditProfile || !spaceFunctionAccess(space, 'events', caps.role)) return null
  return { spaceId: space.id, profileId: caller.id }
}

function screenOf(raw: unknown): WorkViewScreen | null {
  return (WORK_VIEW_SCREENS as readonly unknown[]).includes(raw) ? (raw as WorkViewScreen) : null
}

/** The views this person may open on a screen: their own, then the team's shared ones. */
export async function listWorkViews(slug: string, rawScreen: unknown): Promise<SavedView[]> {
  const who = await resolveTeammate(slug)
  const screen = screenOf(rawScreen)
  if (!who || !screen) return []
  return listSavedViews(who.spaceId, screen, who.profileId)
}

/** Save the open view under a name. A second view that opens the same thing, or wears the same name, is refused. */
export async function saveWorkView(slug: string, rawScreen: unknown, raw: unknown): Promise<ActionResult<{ id: string }>> {
  const who = await resolveTeammate(slug)
  if (!who) return fail('You do not have access to this Space.')
  const screen = screenOf(rawScreen)
  if (!screen) return fail('That view could not be saved.')
  const input = (raw && typeof raw === 'object' ? raw : {}) as { name?: unknown; query?: unknown; shared?: unknown }
  const name = cleanViewName(input.name)
  if (!name) return fail('Give the view a name.')
  const query = cleanViewQuery(input.query)
  const mine = (await listSavedViews(who.spaceId, screen, who.profileId)).filter((v) => v.mine)
  if (mine.length >= SAVED_VIEWS_PER_PERSON) return fail(`You have ${SAVED_VIEWS_PER_PERSON} saved views here. Remove one first.`)
  if (mine.some((v) => v.name.toLowerCase() === name.toLowerCase())) return fail('You already have a view with that name.')
  const same = mine.find((v) => viewQueryKey(v.query) === viewQueryKey(query))
  if (same) return fail(`This is already saved as "${same.name}".`)
  const id = await insertSavedView(who.spaceId, screen, who.profileId, { name, query, shared: input.shared === true })
  return id ? ok({ id }) : fail('That view could not be saved.')
}

/** Share one of your own views with the team, or take it back. */
export async function shareWorkView(slug: string, id: unknown, shared: unknown): Promise<ActionResult<void>> {
  const who = await resolveTeammate(slug)
  if (!who) return fail('You do not have access to this Space.')
  if (typeof id !== 'string' || !UUID_RE.test(id)) return fail('That view no longer exists.')
  return (await setSavedViewShared(who.spaceId, id, who.profileId, shared === true)) ? ok() : fail('That view could not be changed.')
}

/** Remove one of your own views. */
export async function removeWorkView(slug: string, id: unknown): Promise<ActionResult<void>> {
  const who = await resolveTeammate(slug)
  if (!who) return fail('You do not have access to this Space.')
  if (typeof id !== 'string' || !UUID_RE.test(id)) return fail('That view no longer exists.')
  return (await deleteSavedView(who.spaceId, id, who.profileId)) ? ok() : fail('That view could not be removed.')
}
