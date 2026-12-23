// Chapters: the Space's own list of the Chapters running its Program (Path B, round 4).
// Start one, add one of the Space's Circles, say a line about each, put them in order, list or
// hide them, and remove one. Every control is a plain form posting to a server action that
// re-reads the manager's seat before it writes (../chapter-actions.ts), so the whole screen works
// from the keyboard and without script. Access, the locked state and the failure state come from
// ../program-screen.tsx, the same gate the Program page applies.

import Link from 'next/link'
import { ConsoleFocusTemplate } from '@/components/templates/console-templates'
import { SectionHeader } from '@/components/ui/section-header'
import { EmptyState } from '@/components/ui/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmSubmitButton } from '@/components/ui/confirm-submit-button'
import { Field, Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { listCirclesForSpace } from '@/lib/circles/store'
import { CHAPTER_NOTE_MAX } from '@/lib/programs/chapter-listings'
import type { ManagedChapter } from '@/lib/programs/chapters'
import { ActionNotice, ProgramScreenState, ScreenLinks, SettingsUnavailableNotice, loadProgramScreen, programPath } from '../program-screen'
import {
  addChapterAction,
  moveChapterAction,
  removeChapterAction,
  saveChapterNoteAction,
  setChapterListedAction,
  startChapterAsTeamAction,
} from '../chapter-actions'

export const metadata = { title: 'Chapters' }

const CIRCLE_STATUS: Record<string, string> = { draft: 'Draft', forming: 'Forming', active: 'Active' }
const LISTING: Record<ManagedChapter['state'], { label: string; tone: 'success' | 'neutral' | 'warning' }> = {
  listed: { label: 'Listed', tone: 'success' },
  hidden: { label: 'Hidden', tone: 'neutral' },
  waiting: { label: 'Waiting', tone: 'warning' },
}

/**
 * A move button at the end of the list. It is marked `aria-disabled` and NOT `disabled`: a real
 * `disabled` button drops out of the tab order, so a manager who moves a Chapter to the top by
 * keyboard would be left focused on a control that just went dead, and a screen reader user
 * tabbing through would never hear that the first Chapter cannot go up. This way it stays in
 * place, is announced as unavailable, and pressing it is answered with "already at that end"
 * (../chapter-actions.ts moveChapterAction), with nothing written.
 */
function atEdge(edge: boolean): { 'aria-disabled'?: true; className?: string } {
  return edge ? { 'aria-disabled': true, className: 'opacity-50 cursor-not-allowed' } : {}
}

export default async function ProgramChaptersPage({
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

  // Circles this Space could add: its own live ones that are not Chapters already.
  let addable: { id: string; name: string }[] = []
  if (manage && program) {
    const taken = new Set(view!.chapters.map((c) => c.id))
    addable = program.ownerSpaceId
      ? (await listCirclesForSpace(program.ownerSpaceId))
          .filter((c) => c.status !== 'draft' && c.status !== 'archived' && !taken.has(c.id))
          .map((c) => ({ id: c.id, name: c.name }))
      : []
  }

  return (
    <ConsoleFocusTemplate
      eyebrow={screen.brandName}
      title="Chapters"
      description="The Chapters running your Program, in the order your Channel shows them."
      back={{ href: programPath(slug), label: 'Program' }}
    >
      <div className="space-y-6">
        <ScreenLinks slug={slug} current="chapters" />
        <ActionNotice query={query} />
        <ProgramScreenState screen={screen} retry="chapters" />

        {program && view ? (
          <>
            {!view.available ? <SettingsUnavailableNotice /> : null}

            {manage ? (
              <section className="space-y-4 rounded-card border border-border bg-surface p-6" aria-labelledby="start-chapter">
                <SectionHeader id="start-chapter" title="Start a Chapter" />
                <p className="text-body-sm text-muted">
                  You get a private draft from your blueprint, already part of {program.name}. Shape it, then publish it
                  from the Circle when it is ready. It shows on your Channel once the Circle is live.
                </p>
                {program.isActive ? (
                  <form action={startChapterAsTeamAction.bind(null, slug, program.id)}>
                    <Button type="submit">Start a Chapter</Button>
                  </form>
                ) : (
                  <p className="text-body-sm text-muted">
                    Your Program is paused, so no new Chapters can start. Resume it in{' '}
                    <Link href={programPath(slug)} className="font-medium text-primary-strong hover:underline">
                      Program settings
                    </Link>
                    .
                  </p>
                )}
                {program.isActive && addable.length > 0 ? (
                  <form action={addChapterAction.bind(null, slug, program.id)} className="space-y-3 border-t border-border pt-4">
                    <Field label="Add one of your Circles" hint="A live Circle of this space becomes a Chapter. It keeps its host, members and events.">
                      <Select name="circleId" required defaultValue="">
                        <option value="" disabled>
                          Pick a Circle
                        </option>
                        {addable.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Button type="submit" variant="secondary">
                      Add as a Chapter
                    </Button>
                  </form>
                ) : null}
              </section>
            ) : null}

            {view.chapters.length === 0 ? (
              <EmptyState
                title="No Chapters yet"
                description="The first one starts when you, or a member, runs your blueprint."
              />
            ) : (
              <section className="space-y-3" aria-labelledby="chapter-list">
                <SectionHeader id="chapter-list" title="Your Chapters" count={view.chapters.length} />
                <ol className="space-y-3">
                  {view.chapters.map((chapter, index) => {
                    const listing = LISTING[chapter.state]
                    return (
                      <li key={chapter.id} className="space-y-4 rounded-card border border-border bg-surface p-5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <p className="flex flex-wrap items-center gap-2">
                              <span className="text-meta text-subtle">{index + 1}.</span>
                              <Link href={`/circles/${chapter.slug}`} className="font-medium text-text hover:underline">
                                {chapter.name}
                              </Link>
                              <Badge tone={listing.tone} size="sm">{listing.label}</Badge>
                              <Badge size="sm">{CIRCLE_STATUS[chapter.status] ?? chapter.status}</Badge>
                            </p>
                            <p className="text-body-sm text-muted">
                              {[
                                chapter.hostName ? `Hosted by ${chapter.hostName}` : null,
                                chapter.city,
                                chapter.memberCap > 0 ? `${chapter.memberCount} of ${chapter.memberCap} members` : `${chapter.memberCount} members`,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                            {!manage && chapter.note ? <p className="text-body-sm text-text">{chapter.note}</p> : null}
                          </div>
                          {manage ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <form action={moveChapterAction.bind(null, slug, program.id, chapter.id, 'up')}>
                                <Button type="submit" variant="ghost" size="sm" {...atEdge(index === 0)} aria-label={`Move ${chapter.name} up`}>
                                  Move up
                                </Button>
                              </form>
                              <form action={moveChapterAction.bind(null, slug, program.id, chapter.id, 'down')}>
                                <Button
                                  type="submit"
                                  variant="ghost"
                                  size="sm"
                                  {...atEdge(index === view.chapters.length - 1)}
                                  aria-label={`Move ${chapter.name} down`}
                                >
                                  Move down
                                </Button>
                              </form>
                              <form action={setChapterListedAction.bind(null, slug, program.id, chapter.id, chapter.state !== 'listed', 'chapters')}>
                                <Button
                                  type="submit"
                                  variant="secondary"
                                  size="sm"
                                  aria-label={chapter.state === 'listed' ? `Hide ${chapter.name} from your Program` : `List ${chapter.name} on your Program`}
                                >
                                  {chapter.state === 'listed' ? 'Hide' : 'List'}
                                </Button>
                              </form>
                            </div>
                          ) : null}
                        </div>
                        {chapter.status === 'draft' ? (
                          <p className="text-body-sm text-muted">
                            Still a private draft. It shows on your Channel once its Circle is published.{' '}
                            <Link href={`/circles/${chapter.slug}/edit`} className="font-medium text-primary-strong hover:underline">
                              Keep setting it up
                            </Link>
                          </p>
                        ) : null}
                        {manage ? (
                          <div className="flex flex-wrap items-end justify-between gap-3 border-t border-border pt-4">
                            <form action={saveChapterNoteAction.bind(null, slug, program.id, chapter.id)} className="flex min-w-0 flex-1 flex-wrap items-end gap-3">
                              <Field label={`A line about ${chapter.name}`} hint="Optional. One plain sentence, for your team." className="min-w-0 flex-1">
                                <Input name="note" maxLength={CHAPTER_NOTE_MAX} defaultValue={chapter.note ?? ''} />
                              </Field>
                              <Button type="submit" variant="secondary" size="sm">
                                Save line
                              </Button>
                            </form>
                            <form action={removeChapterAction.bind(null, slug, program.id, chapter.id)}>
                              <ConfirmSubmitButton
                                label="Remove"
                                confirm={`Remove ${chapter.name} from your Program? The Circle keeps its host, members and events. It just stops being a Chapter.`}
                              />
                            </form>
                          </div>
                        ) : null}
                      </li>
                    )
                  })}
                </ol>
                <p className="text-meta text-subtle">
                  Listed Chapters show on your Channel in this order. Hidden ones stay Circles and keep running. Waiting
                  ones arrived while enrollment was closed.
                </p>
              </section>
            )}
          </>
        ) : null}
      </div>
    </ConsoleFocusTemplate>
  )
}
