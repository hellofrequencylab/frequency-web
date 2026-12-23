// What the Chapters and Enrollment screens share: the gate the Program page itself applies, the
// Program they act on, and the notices they show. Kept beside the pages so all three screens
// resolve access the same way and word a refusal the same way.

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { mayRunProgram } from '@/lib/programs/program-access'
import { readSpacePrograms, type ProgramChannel } from '@/lib/channels/programs'
import { loadProgramChapters, type ProgramChaptersView } from '@/lib/programs/chapters'
import { EmptyState } from '@/components/ui/empty-state'
import { buttonClasses } from '@/components/ui/button'

export interface ProgramScreen {
  slug: string
  brandName: string
  /** May write. A staff previewer reads and cannot write, so every control is left off for them. */
  canWrite: boolean
  /** The Program tool is off for this Space, or the viewer's role does not include it. */
  locked: boolean
  program: ProgramChannel | null
  /** Null when there is no Program, the screen is locked, or the Chapters could not be read. */
  view: ProgramChaptersView | null
  /** The Chapters could not be read. The screen says so and offers another try. */
  failed: boolean
  /** The Program itself could not be read. This is NOT "no Program yet": the screen says the read
   *  failed and offers another try, and shows no control. */
  programUnread: boolean
}

/** Resolve the caller and the Space the way ../page.tsx does: 404 with no existence leak for
 *  anyone who neither manages the Space nor previews it as staff. */
export async function loadProgramScreen(slug: string): Promise<ProgramScreen> {
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null
  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) notFound()
  const { canManage, staffViewing } = await resolveSpaceManageAccess(space, viewerProfileId, caller?.webRole)
  if (!canManage && !staffViewing) notFound()

  const brandName = space.brandName ?? space.name
  // PATH A BOUNDARY: the seat and the `program` entitlement (lib/programs/program-access.ts).
  const allowed = staffViewing ? true : await mayRunProgram(space, viewerProfileId)
  const base = { slug, brandName, canWrite: canManage && !staffViewing && allowed, locked: !allowed, program: null, view: null, failed: false, programUnread: false }
  if (!allowed) return base

  const read = await readSpacePrograms(space.id)
  if (!read.ok) return { ...base, canWrite: false, programUnread: true }
  const program = read.programs[0] ?? null
  if (!program) return base
  try {
    return { ...base, program, view: await loadProgramChapters(program.id) }
  } catch {
    return { ...base, program, failed: true }
  }
}

export function programPath(slug: string, screen?: 'chapters' | 'enrollment'): string {
  return `/spaces/${slug}/settings/program${screen ? `/${screen}` : ''}`
}

// The result of the last action. A client component, because it also catches keyboard focus the
// action destroyed (./action-notice.tsx); re-exported here so the screens import one place.
export { ActionNotice } from './action-notice'

/** The Program could not be read. Shared by the Program page and the two screens beside it, so a
 *  failed read never passes for a Space with no Program. `retryHref` reloads the same screen. */
export function ProgramUnreadState({ retryHref }: { retryHref: string }) {
  return (
    <EmptyState
      variant="error"
      title="Could not load your Program"
      description="Nothing was changed. This is a problem on our side, not a missing Program. Try again in a moment."
      action={
        <Link href={retryHref} className={buttonClasses('secondary', 'sm')}>
          Try again
        </Link>
      }
    />
  )
}

/** The states a screen can be in before it has Chapters to show: locked, no Program yet, the read
 *  failed, or the settings are not switched on. Null when the screen should render its own body. */
export function ProgramScreenState({ screen, retry }: { screen: ProgramScreen; retry: 'chapters' | 'enrollment' }) {
  if (screen.locked) {
    return (
      <p className="rounded-card border border-border bg-surface p-6 text-body-sm text-muted">
        Program is turned off for this space, or your role does not include it. An admin can turn it on in the
        module settings.
      </p>
    )
  }
  if (screen.programUnread) return <ProgramUnreadState retryHref={programPath(screen.slug, retry)} />
  if (!screen.program) {
    return (
      <EmptyState
        title="No Program yet"
        description="Create your Program first. Its Chapters and enrollment are managed here once it exists."
        action={
          <Link href={programPath(screen.slug)} className={buttonClasses('secondary', 'sm')}>
            Go to Program
          </Link>
        }
      />
    )
  }
  if (screen.failed || !screen.view) {
    return (
      <EmptyState
        variant="error"
        title="Could not load your Chapters"
        description="Nothing was changed. Try again in a moment."
        action={
          <Link href={programPath(screen.slug, retry)} className={buttonClasses('secondary', 'sm')}>
            Try again
          </Link>
        }
      />
    )
  }
  return null
}

/** Shown above a list that can be read but not yet managed (the settings tables are not there). */
export function SettingsUnavailableNotice() {
  return (
    <p role="status" className="rounded-control border border-warning/40 bg-warning-bg/30 px-3 py-2 text-body-sm text-text">
      Chapter order, listing and enrollment are not switched on for this space yet, so this page is read only. Your
      Chapters are listed on your Channel as they always were.
    </p>
  )
}

export function ScreenLinks({ slug, current }: { slug: string; current: 'chapters' | 'enrollment' }) {
  const other = current === 'chapters' ? 'enrollment' : 'chapters'
  return (
    <nav aria-label="Program screens" className="flex flex-wrap gap-4 text-body-sm">
      <Link href={programPath(slug)} className="font-semibold text-primary-strong hover:underline">
        Program settings
      </Link>
      <Link href={programPath(slug, other)} className="font-semibold text-primary-strong hover:underline">
        {other === 'chapters' ? 'Chapters' : 'Enrollment'}
      </Link>
    </nav>
  )
}
