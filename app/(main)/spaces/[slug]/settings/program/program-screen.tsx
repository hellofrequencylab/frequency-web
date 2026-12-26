// What the Chapters screen shares with the Program page: the gate the Program page itself applies,
// the Program it reads, and the states it shows before there is a list. Kept beside the pages so
// both resolve access the same way and word a failed read the same way.
//
// Chapter is an automatic badge (ADR-2041): every published Circle running the Program is a
// Chapter, listed by itself. Nothing on this screen writes, so it carries no write permission.

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { mayRunProgram } from '@/lib/programs/program-access'
import { readChapters, readSpacePrograms, type ChapterSummary, type ProgramChannel } from '@/lib/channels/programs'
import { EmptyState } from '@/components/ui/empty-state'
import { buttonClasses } from '@/components/ui/button'

export interface ProgramScreen {
  slug: string
  brandName: string
  /** The Program tool is off for this Space, or the viewer's role does not include it. */
  locked: boolean
  program: ProgramChannel | null
  /** The Program's Chapters, the same list members see. Null when there is no Program, the
   *  screen is locked, or the Chapters could not be read. */
  chapters: ChapterSummary[] | null
  /** The Chapters could not be read. The screen says so and offers another try. */
  failed: boolean
  /** The Program itself could not be read. This is NOT "no Program yet": the screen says the read
   *  failed and offers another try. */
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
  const base = { slug, brandName, locked: !allowed, program: null, chapters: null, failed: false, programUnread: false }
  if (!allowed) return base

  const read = await readSpacePrograms(space.id)
  if (!read.ok) return { ...base, programUnread: true }
  const program = read.programs[0] ?? null
  if (!program) return base
  const chapters = await readChapters(program.id)
  return chapters.ok ? { ...base, program, chapters: chapters.chapters } : { ...base, program, failed: true }
}

export function programPath(slug: string, screen?: 'chapters'): string {
  return `/spaces/${slug}/settings/program${screen ? `/${screen}` : ''}`
}

/** The Program could not be read. Shared by the Program page and the Chapters screen, so a failed
 *  read never passes for a Space with no Program. `retryHref` reloads the same screen. */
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

/** The states the screen can be in before it has Chapters to show: locked, no Program yet, or a
 *  read that failed. Null when the screen should render its own body. */
export function ProgramScreenState({ screen }: { screen: ProgramScreen }) {
  if (screen.locked) {
    return (
      <p className="rounded-card border border-border bg-surface p-6 text-body-sm text-muted">
        Program is turned off for this space, or your role does not include it. An admin can turn it on in the
        module settings.
      </p>
    )
  }
  if (screen.programUnread) return <ProgramUnreadState retryHref={programPath(screen.slug, 'chapters')} />
  if (!screen.program) {
    return (
      <EmptyState
        title="No Program yet"
        description="Create your Program first. Its Chapters are listed here once it exists."
        action={
          <Link href={programPath(screen.slug)} className={buttonClasses('secondary', 'sm')}>
            Go to Program
          </Link>
        }
      />
    )
  }
  if (screen.failed || !screen.chapters) {
    return (
      <EmptyState
        variant="error"
        title="Could not load your Chapters"
        description="Nothing was changed. Try again in a moment."
        action={
          <Link href={programPath(screen.slug, 'chapters')} className={buttonClasses('secondary', 'sm')}>
            Try again
          </Link>
        }
      />
    )
  }
  return null
}

/** The way back to the Program's own settings. Enrollment retired (ADR-2041), so this is the one
 *  other screen. */
export function ScreenLinks({ slug }: { slug: string }) {
  return (
    <nav aria-label="Program screens" className="flex flex-wrap gap-4 text-body-sm">
      <Link href={programPath(slug)} className="font-semibold text-primary-strong hover:underline">
        Program settings
      </Link>
    </nav>
  )
}
