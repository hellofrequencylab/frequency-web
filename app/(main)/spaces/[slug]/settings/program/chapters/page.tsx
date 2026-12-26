// Chapters: the Chapters running the Space's Program, read only (ADR-2041, LIVE-4857).
// Chapter is an automatic badge: every published Circle carrying the Program's Channel is a
// Chapter, listed by itself, biggest first, the same list members see on the Channel. Nobody
// hides, reorders, approves or closes one; pausing the whole Program stays on the Program page.
// Access, the locked state and the failure states come from ../program-screen.tsx, the same gate
// the Program page applies.

import Link from 'next/link'
import { ConsoleFocusTemplate } from '@/components/templates/console-templates'
import { SectionHeader } from '@/components/ui/section-header'
import { EmptyState } from '@/components/ui/empty-state'
import { Badge } from '@/components/ui/badge'
import { ProgramScreenState, ScreenLinks, loadProgramScreen, programPath } from '../program-screen'

export const metadata = { title: 'Chapters' }

const CIRCLE_STATUS: Record<string, string> = { forming: 'Forming', active: 'Active' }

export default async function ProgramChaptersPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const screen = await loadProgramScreen(slug)
  const { program, chapters } = screen

  return (
    <ConsoleFocusTemplate
      eyebrow={screen.brandName}
      title="Chapters"
      description="Every published Circle running your Program is a Chapter. Members start one from your Program's page."
      back={{ href: programPath(slug), label: 'Program' }}
    >
      <div className="space-y-6">
        <ScreenLinks slug={slug} />
        <ProgramScreenState screen={screen} />

        {program && chapters ? (
          <>
            {!program.isActive ? (
              <p role="status" className="rounded-control border border-warning/40 bg-warning-bg/30 px-3 py-2 text-body-sm text-text">
                Your Program is paused, so no new Chapters can start. Resume it in{' '}
                <Link href={programPath(slug)} className="font-medium text-primary-strong hover:underline">
                  Program settings
                </Link>
                .
              </p>
            ) : null}

            {chapters.length === 0 ? (
              <EmptyState
                title="No Chapters yet"
                description="The first one is listed here as soon as a member publishes a Circle from your Program's page."
              />
            ) : (
              <section className="space-y-3" aria-labelledby="chapter-list">
                <SectionHeader id="chapter-list" title="Your Chapters" count={chapters.length} />
                <ul className="space-y-3">
                  {chapters.map((chapter) => (
                    <li key={chapter.id} className="space-y-1 rounded-card border border-border bg-surface p-5">
                      <p className="flex flex-wrap items-center gap-2">
                        <Link href={`/circles/${chapter.slug}`} className="font-medium text-text hover:underline">
                          {chapter.name}
                        </Link>
                        <Badge size="sm">{CIRCLE_STATUS[chapter.status] ?? chapter.status}</Badge>
                      </p>
                      <p className="text-body-sm text-muted">
                        {[
                          chapter.city,
                          chapter.memberCap > 0
                            ? `${chapter.memberCount} of ${chapter.memberCap} members`
                            : chapter.memberCount === 1
                              ? '1 member'
                              : `${chapter.memberCount} members`,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        ) : null}
      </div>
    </ConsoleFocusTemplate>
  )
}
