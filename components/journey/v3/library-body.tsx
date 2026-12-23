import Link from 'next/link'
import { FqIcon } from '@/components/frequency/icon'
import { MembersBody } from '@/components/frequency/members/shared/members-body'
import { phStyle } from '@/components/frequency/members/shared/avatar'
import { libraryResume } from '@/lib/journeys/library-resume'
import type { MemberJourneyProgress } from '@/lib/journeys/progress'
import { splitTitle } from '@/lib/journeys/lesson-markdown'
import { stepKindLine } from '@/lib/journeys/step-kind'
import { formatDateLong } from '@/lib/format-date'
import { HOME_TZ } from '@/lib/time/zone'
import { JourneyCover } from './journey-cover'
import { StepsDone } from './steps-done'
import { UpNext } from './up-next'
import { WhatsLeftLine } from './whats-left-line'

// THE LIBRARY, rebuilt (design parts LibraryDesktop / LibraryPhone / JourneyCard, 2026-12-15
// "Frequency Journeys"; behind JOURNEY_V3, lib/journeys/v3.ts). Its job: find your place in each
// Journey. The last one touched comes first as Up next, then one card per Journey, and the filters
// work. Each card says what's left from the shared count (lib/journeys/whats-left.ts), the same
// number Course and Focus show, under a plain "3 of 10 steps done" line and bar. No ring, no dock: a card opens its Journey's Course
// page, Continue opens Focus, and the app's own tab bar is the only bottom bar on a phone.

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'prog', label: 'In progress' },
  { key: 'new', label: 'Not started' },
  { key: 'done', label: 'Finished' },
] as const
export type LibraryFilter = (typeof FILTERS)[number]['key']
type State = Exclude<LibraryFilter, 'all'>

/** The old Library's filter words still open the right filter (links already shared). */
export function libraryFilterOf(raw: string | undefined): LibraryFilter {
  if (raw === 'active') return 'prog'
  return FILTERS.find((f) => f.key === raw)?.key ?? 'all'
}

// An ongoing Journey repeats each year, so it is never Finished: it stays In progress.
const stateOf = (j: MemberJourneyProgress): State => (j.complete && !j.ongoing ? 'done' : j.percent > 0 ? 'prog' : 'new')

const stepName = (title: string) => splitTitle(title).name

function shape(j: MemberJourneyProgress): string | null {
  if (j.phasesTotal <= 0) return null
  const word = j.unit === 'month' ? 'month' : 'week'
  return `${j.phasesTotal} ${word}${j.phasesTotal === 1 ? '' : 's'}`
}

function finishedLine(j: MemberJourneyProgress): string {
  if (!j.finishedAt) return 'Finished'
  return `Finished ${formatDateLong(j.finishedAt, HOME_TZ)}`
}

function Cover({ j }: { j: MemberJourneyProgress }) {
  if (j.coverImage) return <span className="ph" aria-hidden="true" style={{ ...phStyle(j.coverImage), backgroundPosition: j.coverFocus ?? undefined }} />
  return (
    <JourneyCover
      weeks={j.phasesTotal}
      at={j.whatsLeft.phaseIndex}
      steps={j.whatsLeft.steps.length}
      stepsDone={j.whatsLeft.steps.filter((s) => s.done).length}
    />
  )
}

function Left({ j }: { j: MemberJourneyProgress }) {
  return <WhatsLeftLine left={j.whatsLeft} unit={j.unit} single={j.phasesTotal <= 1} opensAt={j.opensAt ?? null} />
}

function JourneyCard({ j }: { j: MemberJourneyProgress }) {
  const state = stateOf(j)
  const line =
    state === 'done'
      ? finishedLine(j)
      : state === 'new'
        ? [shape(j), j.firstStepTitle ? `Starts with ${stepName(j.firstStepTitle)}` : null].filter(Boolean).join(' · ')
        : j.nextLesson
          ? `Up next: ${stepName(j.nextLesson.title)}`
          : j.ongoing && j.complete
            ? `Every ${j.unit} is done. It repeats each year.`
            : null
  return (
    <Link className="jy-card" href={`/journeys/${j.slug}/learn`}>
      <Cover j={j} />
      <span className="c">
        <span className="h3">{j.title}</span>
        {line ? <span className="t2">{line}</span> : null}
        <span className="ft">
          <StepsDone done={j.stepsDone ?? 0} total={j.stepsTotal ?? 0} />
          {state === 'done' ? (
            <span className="jy-did sm">
              <i>
                <FqIcon name="check" />
              </i>
              Finished
            </span>
          ) : state === 'new' ? (
            <span className="jy-left">Not started</span>
          ) : (
            <Left j={j} />
          )}
        </span>
      </span>
    </Link>
  )
}

const COUNT_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine']

export function LibraryBody({ journeys, filter }: { journeys: MemberJourneyProgress[]; filter: LibraryFilter }) {
  const countFor = (k: LibraryFilter) => (k === 'all' ? journeys.length : journeys.filter((j) => stateOf(j) === k).length)
  const shown = filter === 'all' ? journeys : journeys.filter((j) => stateOf(j) === filter)
  // The way back in: the newest Journey with a step to take now; else one waiting on its next week.
  const open = journeys.filter((j) => stateOf(j) !== 'done')
  const resume = libraryResume(journeys)
  const allDone = journeys.length > 0 && open.length === 0

  return (
    <MembersBody>
      <div className="jy-root">
        <div className="jy-page">
          <div className="jy-headrow">
            <h1 className="h1">
              Your <span className="serif">Library</span>
            </h1>
            <Link className="btn" href="/academy">Academy</Link>
            {journeys.length > 0 && !allDone ? (
              <Link className="btn" href="/journeys">
                <FqIcon name="search" /> Find a Journey
              </Link>
            ) : null}
          </div>

          {journeys.length === 0 ? (
            <section className="jy-empty">
              <JourneyCover weeks={4} />
              <h2 className="h2">Nothing here yet</h2>
              <p className="why">Pick one thing you’d like to get better at. We’ll keep your place.</p>
              <Link className="btn pa lg" href="/journeys">
                Find a Journey
              </Link>
            </section>
          ) : (
            <>
              {resume && filter === 'all' ? (
                <UpNext
                  label="Pick up where you were"
                  kicker={stateOf(resume) === 'new' ? 'Start here' : 'Pick up where you were'}
                  title={resume.title}
                  titleHref={`/journeys/${resume.slug}/learn`}
                  coverImage={resume.coverImage}
                  coverFocus={resume.coverFocus}
                  cover={<Cover j={resume} />}
                  why={
                    resume.opensAt
                      ? 'You’re caught up. Nothing to do until the next one opens.'
                      : resume.nextLesson
                        ? `Up next: ${stepName(resume.nextLesson.title)}`
                        : resume.ongoing && resume.complete
                          ? `Every ${resume.unit} is done. It repeats each year.`
                          : null
                  }
                  cta={
                    resume.opensAt || !resume.nextLesson
                      ? { href: `/journeys/${resume.slug}/learn`, label: 'Open the Course', quiet: true }
                      : { href: resume.nextLesson.href, label: stateOf(resume) === 'new' ? 'Start' : 'Continue' }
                  }
                  sub={
                    resume.opensAt || !resume.nextLesson
                      ? null
                      : stepKindLine(resume.nextLesson.type, resume.nextLesson.estMinutes, splitTitle(resume.nextLesson.title).kind)
                  }
                  left={<Left j={resume} />}
                />
              ) : null}

              {allDone && filter === 'all' ? (
                <section className="jy-note big">
                  <span className="grow">
                    <span className="h3">All finished</span>
                    <span>
                      {journeys.length === 1
                        ? 'One Journey, start to end. Come back to it any time.'
                        : `${COUNT_WORDS[journeys.length] ?? journeys.length} Journeys, start to end. Come back to any of them.`}
                    </span>
                  </span>
                  <Link className="btn pa" href="/journeys">
                    Find another
                  </Link>
                </section>
              ) : null}

              <nav className="chips jy-scrollx" aria-label="Filter">
                {FILTERS.map((f) => (
                  <Link
                    key={f.key}
                    className={filter === f.key ? 'chip on' : 'chip'}
                    href={f.key === 'all' ? '/journeys/library' : `/journeys/library?filter=${f.key}`}
                    aria-current={filter === f.key ? 'page' : undefined}
                  >
                    {f.label}
                    <span className="ct">{countFor(f.key)}</span>
                  </Link>
                ))}
              </nav>

              {shown.length === 0 ? (
                <p className="why">No Journeys here. Try another filter.</p>
              ) : (
                <section className="jy-grid" aria-label="Your Journeys">
                  {shown.map((j) => (
                    <JourneyCard key={j.planId} j={j} />
                  ))}
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </MembersBody>
  )
}
