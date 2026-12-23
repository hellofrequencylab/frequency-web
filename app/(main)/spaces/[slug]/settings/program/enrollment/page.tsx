// Enrollment: whether the Space's Program is taking new Chapters, and who is in it (Path B,
// round 4). Open or close it, decide on Chapters that arrived while it was closed, and see how
// many members each Chapter holds. Closing is not pausing: the Channel page stays up and every
// listed Chapter stays listed. Forms post to ../chapter-actions.ts, which re-reads the manager's
// seat on every write; access and the non-happy states come from ../program-screen.tsx.

import Link from 'next/link'
import { ConsoleFocusTemplate } from '@/components/templates/console-templates'
import { SectionHeader } from '@/components/ui/section-header'
import { EmptyState } from '@/components/ui/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'
import { ENROLLMENT_NOTE_MAX } from '@/lib/programs/chapter-listings'
import { ActionNotice, ProgramScreenState, ScreenLinks, SettingsUnavailableNotice, loadProgramScreen, programPath } from '../program-screen'
import { setChapterListedAction, setEnrollmentAction } from '../chapter-actions'

export const metadata = { title: 'Enrollment' }

export default async function ProgramEnrollmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams])
  const screen = await loadProgramScreen(slug)
  const { program, view } = screen
  const manage = screen.canWrite && !!view?.available
  const waiting = view?.chapters.filter((c) => c.state === 'waiting') ?? []
  const listed = view?.chapters.filter((c) => c.state === 'listed' && c.status !== 'draft') ?? []
  const members = listed.reduce((sum, c) => sum + c.memberCount, 0)

  return (
    <ConsoleFocusTemplate
      eyebrow={screen.brandName}
      title="Enrollment"
      description="Whether your Program is taking new Chapters, and who is in it."
      back={{ href: programPath(slug), label: 'Program' }}
    >
      <div className="space-y-6">
        <ScreenLinks slug={slug} current="enrollment" />
        <ActionNotice query={query} />
        <ProgramScreenState screen={screen} retry="enrollment" />

        {program && view ? (
          <>
            {!view.available ? <SettingsUnavailableNotice /> : null}

            <section className="space-y-4 rounded-card border border-border bg-surface p-6" aria-labelledby="enrollment-status">
              <SectionHeader
                id="enrollment-status"
                title="New Chapters"
                action={<Badge tone={view.enrollment.isOpen ? 'success' : 'warning'}>{view.enrollment.isOpen ? 'Open' : 'Closed'}</Badge>}
              />
              <p className="text-body-sm text-muted">
                {view.enrollment.isOpen
                  ? `Open: any member can start a Chapter of ${program.name} from your blueprint, and it is listed when its Circle goes live.`
                  : `Closed: members cannot start a new Chapter of ${program.name}. Your Channel stays up and every listed Chapter stays listed. Your own team can still start one.`}
              </p>
              {!program.isActive ? (
                <p className="text-body-sm text-muted">
                  Your Program is also paused, which hides the Channel page. Resume it in{' '}
                  <Link href={programPath(slug)} className="font-medium text-primary-strong hover:underline">
                    Program settings
                  </Link>
                  .
                </p>
              ) : null}
              {!view.enrollment.isOpen && view.enrollment.note ? (
                <p className="text-body-sm text-text">Members read: {view.enrollment.note}</p>
              ) : null}
              {manage ? (
                view.enrollment.isOpen ? (
                  <form action={setEnrollmentAction.bind(null, slug, program.id, false)} className="space-y-3">
                    <Field label="What members read when it is closed" hint="Optional. One plain sentence, such as when you will open again.">
                      <Input name="note" maxLength={ENROLLMENT_NOTE_MAX} placeholder="We open to new Chapters again in the spring." />
                    </Field>
                    <Button type="submit" variant="warningOutline">
                      Close enrollment
                    </Button>
                  </form>
                ) : (
                  <form action={setEnrollmentAction.bind(null, slug, program.id, true)}>
                    <Button type="submit" variant="successOutline">
                      Open enrollment
                    </Button>
                  </form>
                )
              ) : null}
            </section>

            <section className="space-y-3" aria-labelledby="enrollment-waiting">
              <SectionHeader id="enrollment-waiting" title="Waiting for you" count={waiting.length} />
              {waiting.length === 0 ? (
                <p className="text-body-sm text-muted">
                  Nothing is waiting. A Chapter lands here when it joins your Program while enrollment is closed.
                </p>
              ) : (
                <ul className="space-y-3">
                  {waiting.map((chapter) => (
                    <li key={chapter.id} className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface p-5">
                      <div className="min-w-0">
                        <Link href={`/circles/${chapter.slug}`} className="font-medium text-text hover:underline">
                          {chapter.name}
                        </Link>
                        <p className="text-body-sm text-muted">
                          {[chapter.hostName ? `Hosted by ${chapter.hostName}` : null, chapter.city].filter(Boolean).join(' · ') || 'A Circle that joined your Program'}
                        </p>
                      </div>
                      {manage ? (
                        <div className="flex flex-wrap gap-2">
                          <form action={setChapterListedAction.bind(null, slug, program.id, chapter.id, true, 'enrollment')}>
                            <Button type="submit" size="sm" aria-label={`List ${chapter.name} on your Program`}>
                              List it
                            </Button>
                          </form>
                          <form action={setChapterListedAction.bind(null, slug, program.id, chapter.id, false, 'enrollment')}>
                            <Button type="submit" variant="secondary" size="sm" aria-label={`Keep ${chapter.name} off your Program`}>
                              Keep it off
                            </Button>
                          </form>
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="space-y-3" aria-labelledby="enrollment-people">
              <SectionHeader id="enrollment-people" title="Who is in it" />
              {listed.length === 0 ? (
                <EmptyState
                  title="Nobody yet"
                  description="Members join your Program by joining one of its Chapters. Start one, or list one, in Chapters."
                  action={
                    <Link href={programPath(slug, 'chapters')} className="text-body-sm font-semibold text-primary-strong hover:underline">
                      Go to Chapters
                    </Link>
                  }
                />
              ) : (
                <>
                  <p className="text-body-sm text-text">
                    {members === 1 ? '1 member' : `${members} members`} across {listed.length === 1 ? '1 listed Chapter' : `${listed.length} listed Chapters`}.
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-body-sm">
                      <caption className="sr-only">Members in each listed Chapter</caption>
                      <thead>
                        <tr className="border-b border-border text-left text-muted">
                          <th scope="col" className="py-2 pr-4 font-medium">Chapter</th>
                          <th scope="col" className="py-2 pr-4 font-medium">Host</th>
                          <th scope="col" className="py-2 pr-4 font-medium">Members</th>
                        </tr>
                      </thead>
                      <tbody>
                        {listed.map((chapter) => (
                          <tr key={chapter.id} className="border-b border-border/60">
                            <th scope="row" className="py-3 pr-4 text-left font-medium">
                              <Link href={`/circles/${chapter.slug}`} className="hover:underline">
                                {chapter.name}
                              </Link>
                            </th>
                            <td className="py-3 pr-4">{chapter.hostName ?? 'Not shown'}</td>
                            <td className="py-3 pr-4">
                              {chapter.memberCap > 0 ? `${chapter.memberCount} of ${chapter.memberCap}` : chapter.memberCount}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-meta text-subtle">
                    Each Chapter is a Circle. Its Host decides who joins it, and its members are managed on the Circle.
                  </p>
                </>
              )}
            </section>
          </>
        ) : null}
      </div>
    </ConsoleFocusTemplate>
  )
}
