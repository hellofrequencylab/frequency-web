import 'server-only'
import { cache } from 'react'
import { getCallerProfile } from '@/lib/auth'
import { getSpaceById, getVisibleSpaceBySlug, loadRootSpaceId } from '@/lib/spaces/store'
import { resolveSpaceManageAccess, getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccessLive } from '@/lib/spaces/function-access'
import { listOperatedSpaces } from '@/lib/spaces/operated'
import type { Space } from '@/lib/spaces/types'
import { loadEmailHome } from '@/lib/spaces/email-home'
import { emailNeedsCount } from '@/lib/spaces/email-app-core'

// THE EMAIL APP (EMAIL-190, handoff canvas "Email system redesign"). Email is its own full-screen app at
// /spaces/<slug>/email: an icon rail, the Email nav (Home, Emails, Sequences, Audiences, Results, Settings) with
// the Space switcher at its foot, and on a phone five tabs along the bottom. This module is the one gate every
// page of the app reads: the switch, the Space, and who may see it. It grants nothing the old Email page did
// not: managers (owner, admin, editor) and staff previewing, 404 for everyone else, writes gated on
// canEditProfile exactly as before.

/** EMAIL-204: the Email app is the only email screen ("No old screens", owner 2026-12-28), so its rollout switch
 *  (EMAIL_APP_ENABLED) is retired. Kept as a function so every reader stays one place to look. */
export function emailAppEnabled(): boolean {
  return true
}

export interface EmailAppSpace {
  id: string
  slug: string
  name: string
  logoUrl: string | null
}

export interface EmailAppContext {
  space: Space
  name: string
  /** A staff member looking at a Space they do not run: everything reads, nothing writes. */
  readOnly: boolean
  staffViewing: boolean
  /** The Space's plan or role keeps email shut for this viewer. */
  locked: boolean
  /** The Spaces this person runs, for the switcher (never a grant: each page checks again). */
  spaces: EmailAppSpace[]
}

/** Resolve the app for one request. Null means 404 (no Space, or not allowed). Request-cached. */
export const resolveEmailApp = cache(async (slug: string): Promise<EmailAppContext | null> => {
  if (!emailAppEnabled()) return null
  const caller = await getCallerProfile()
  const viewer = caller?.id ?? null
  const space = await getVisibleSpaceBySlug(slug, viewer)
  if (!space) return null
  const { canManage, staffViewing } = await resolveSpaceManageAccess(space, viewer, caller?.webRole)
  if (!canManage && !staffViewing) return null
  const caps = await getSpaceCapabilities(space, viewer)
  const locked = !staffViewing && !(await spaceFunctionAccessLive(space, 'email', caps.role, space.plan))
  const name = space.brandName?.trim() || space.name
  const operated = await listOperatedSpaces(viewer).catch(() => [])
  const spaces: EmailAppSpace[] = [
    { id: space.id, slug: space.slug, name, logoUrl: space.brandLogoUrl ?? null },
    ...operated.filter((s) => s.slug !== space.slug).map((s) => ({ id: s.id, slug: s.slug, name: s.name, logoUrl: s.logoUrl })),
  ]
  return { space, name, readOnly: staffViewing || !caps.canEditProfile, staffViewing, locked, spaces }
})

/** Email Home's read, once per request: the page draws it and the nav's Home count reads it. */
export const emailHomeFor = cache((spaceId: string) => loadEmailHome(spaceId))

/** The Home count in the nav and on the phone header ("1 needs you"). Fails quiet to 0. */
export async function emailNeedsFor(spaceId: string): Promise<number> {
  try {
    return emailNeedsCount(await emailHomeFor(spaceId))
  } catch {
    return 0
  }
}

/** The request's clock, read once per request (the Home times and the 30-day window agree). */
export const emailNow = cache((): number => Date.now())

/** EMAIL-199: the app takes over the old Space email pages for this viewer (switch on, allowed, not plan-locked).
 *  A locked Space keeps the old page, which explains the plan, so the two never send each other in a loop. */
export async function emailAppTakesOver(slug: string): Promise<boolean> {
  const app = await resolveEmailApp(slug)
  return Boolean(app && !app.locked)
}

/** EMAIL-201: the root Space's address when the Email app can write Frequency's own emails for this viewer (switch
 *  on, a manager of the root Space, not read-only). Null keeps the admin email screens as they are. */
export async function rootEmailAppSlug(): Promise<string | null> {
  const rootId = await loadRootSpaceId().catch(() => null)
  const root = rootId ? await getSpaceById(rootId).catch(() => null) : null
  if (!root) return null
  const app = await resolveEmailApp(root.slug)
  return app && !app.locked && !app.readOnly ? root.slug : null
}
