import Link from 'next/link'
import { FqIcon } from '@/components/frequency/icon'
import { MembersBody, SerifTail } from '@/components/frequency/members/shared/members-body'
import { phStyle } from '@/components/frequency/members/shared/avatar'
import { upNext, playHref, type OngoingCycle } from '@/components/journey/v2/learn/course-home'
import type { PhaseLockState } from '@/lib/journeys/schedule'
import { focusFacts, splitTitle } from '@/lib/journeys/lesson-markdown'
import { stepKindLine } from '@/lib/journeys/step-kind'
import type { JourneyTree, Phase } from '@/lib/journeys/tree'
import { whatsLeft } from '@/lib/journeys/whats-left'
import { orderWaitingOn, type StepOrder } from '@/lib/journeys/step-order'
import { formatDateWeekday, formatDayOfMonth, formatWeekday } from '@/lib/format-date'
import { HOME_TZ } from '@/lib/time/zone'
import { JourneyCover } from './journey-cover'
import { JourneyTabs } from './journey-tabs'
import { UpNext } from './up-next'
import { WhatsLeftLine, opensDay } from './whats-left-line'
import { StepsDone } from './steps-done'

// THE COURSE PAGE, rebuilt (design parts CourseDesktop / CoursePhone / WeekPath / UpNext, 2026-12-15
// "Frequency Journeys"; behind JOURNEY_V3, lib/journeys/v3.ts). Its job: pick up where you were.
//
//   crumb      back to the Library (the one way back)
//   head       cover thumb on a phone, the eyebrow, the title, one line about the Run, Course | About
//   manager    one extra row for whoever runs it: Manage, price, QR
//   Up next    the next step, ONE filled Continue, what's left with the time. Caught up and finished
//              are finishes, so their button is an outline.
//   the path   every week on one thread, a circle each. The week you are in is larger and shows its
//              steps, its focus line in serif and its dated meetup. Done and coming weeks are one
//              line each. A week still to open says the day: "Opens Mon, Jan 11". No lock icons.
//   beside     Run, people, guide, more Journeys: beside the path when the column is wide, after it
//              when it is not.
//
// One count (lib/journeys/whats-left.ts), no percentage, no ring, no dock. The player still owns the
// step itself; every open row links into it. The loader is the page's own (lib/journeys/learn-route.ts).

type Unit = 'week' | 'month'
type DatedEvent = { slug: string; title: string; startsAt: string }
type PhaseEvents = Record<string, { meetup: DatedEvent | null; gathering: DatedEvent | null }>

const unitWord = (u: Unit) => (u === 'month' ? 'Month' : 'Week')

/** A week's own name without its label: "Week 1 · The Engine" and "The Engine" both read "The Engine". */
function phaseName(p: Phase, i: number, u: Unit): string | null {
  const label = `${unitWord(u)} ${i + 1}`
  const own = p.title?.trim()
  if (!own || own.toLowerCase() === label.toLowerCase()) return null
  if (own.toLowerCase().startsWith(label.toLowerCase())) return own.slice(label.length).replace(/^[\s·:,.-]+/, '').trim() || null
  return own
}

const weekday = (iso: string) => formatWeekday(iso, HOME_TZ)
const dayOfMonth = (iso: string) => formatDayOfMonth(iso, HOME_TZ)
const dayLine = (iso: string) => formatDateWeekday(iso, HOME_TZ)
const longWeekday = (iso: string) => formatWeekday(iso, HOME_TZ, true)

/** The soonest dated event still ahead, or null. */
function soonest(events: (DatedEvent | null)[]): DatedEvent | null {
  const now = Date.now()
  return (
    events
      .filter((e): e is DatedEvent => !!e && new Date(e.startsAt).getTime() >= now)
      .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime())[0] ?? null
  )
}

function DateChip({ iso, calm = false }: { iso: string; calm?: boolean }) {
  return (
    <span className={calm ? 'jy-date calm' : 'jy-date'} aria-hidden="true">
      {weekday(iso)}
      <b>{dayOfMonth(iso)}</b>
    </span>
  )
}

export function CourseBody({
  slug,
  title,
  summary,
  eyebrow = 'The Quest · Journey',
  metaLine,
  tree,
  locks,
  unit,
  cycle,
  phaseFocusById,
  phaseEvents,
  kickoff,
  aboutHref,
  aboutStays,
  stepOrder = 'free',
  manage,
  side,
  details,
  leave,
  coverImage,
  coverFocus,
}: {
  slug: string
  title: string
  summary: string | null
  eyebrow?: string
  /** One line under the title: the Run's dates, or "On your own time · 4 weeks". */
  metaLine: string | null
  tree: JourneyTree
  locks: PhaseLockState[]
  unit: Unit
  cycle: OngoingCycle
  phaseFocusById: Record<string, string>
  phaseEvents: PhaseEvents
  kickoff: DatedEvent | null
  /** The About tab: this Journey's sales page. */
  aboutHref: string
  /** An enrolled member is sent from the About page back here; this keeps them on it. */
  aboutStays?: boolean
  /** 'in_order' when the host asks for each step in turn (lib/journeys/step-order.ts). */
  stepOrder?: StepOrder
  /** Manage, price, QR: only for whoever runs the Journey. */
  manage: React.ReactNode
  /** Run, people, guide, more Journeys. */
  side: React.ReactNode
  details: React.ReactNode
  leave: React.ReactNode
  coverImage?: string | null
  coverFocus?: string | null
}) {
  const lessons = tree.phases.flatMap((p) => p.modules.flatMap((m) => m.lessons))
  const empty = lessons.length === 0
  const next = upNext(tree, locks, cycle)
  const nextLock = locks.find((l) => l.locked) ?? null
  const nextLockIndex = locks.findIndex((l) => l.locked)
  const finished = tree.complete && !cycle
  const waiting = !next && !tree.complete && !!nextLock
  const started = tree.doneRequired > 0
  const word = unitWord(unit)
  // The week the member is in: the one holding the next step. Caught up or finished, none is current.
  const currentIndex = next ? next.phaseIndex : -1
  const left = whatsLeft(tree, next?.lesson.id)
  // Steps in order (host setting): a step that waits is shown, says what it opens after, and is not a link.
  const waitingOn = orderWaitingOn(tree, stepOrder)
  const titleOf = (id: string) => splitTitle(lessons.find((l) => l.id === id)?.title || '').name || 'the step before'
  const weeksDone = tree.phases.filter((p) => p.complete).length

  // The next dated meetup from now: the week's own first, then the kickoff.
  const nextMeet = soonest([kickoff, ...tree.phases.flatMap((p) => [phaseEvents[p.id]?.meetup ?? null, phaseEvents[p.id]?.gathering ?? null])])

  const focusLine = (p: Phase): string | null => {
    const body = phaseFocusById[p.id]
    if (!body) return null
    return focusFacts(body)[0]?.value ?? null
  }
  const nextTitle = next ? splitTitle(next.lesson.title || 'Next step') : null
  const cover = <JourneyCover weeks={tree.phases.length} at={Math.max(0, currentIndex)} steps={left.steps.length} stepsDone={left.steps.filter((s) => s.done).length} />

  return (
    <MembersBody>
      <div className="jy-root">
        <div className="jy-page">
          <Link className="jy-crumb" href="/journeys/library">
            <FqIcon name="chevron" /> Library
          </Link>

          <div className="jy-head">
            <div className="jy-title">
              {coverImage ? (
                <span className="ph jy-thumb" aria-hidden="true" style={{ ...phStyle(coverImage), backgroundPosition: coverFocus ?? undefined }} />
              ) : (
                <span className="jy-thumb" aria-hidden="true" />
              )}
              <div className="tt">
                <span className="k">{eyebrow}</span>
                <h1 className="h1">
                  <SerifTail text={title} />
                </h1>
                {metaLine ? <span className="t2 mt">{metaLine}</span> : null}
                <StepsDone done={tree.doneRequired} total={tree.totalRequired} />
              </div>
            </div>
            <JourneyTabs active="course" courseHref={`/journeys/${slug}/learn`} aboutHref={aboutStays ? `${aboutHref}?preview=1` : aboutHref} />
          </div>

          {manage ? (
            <section className="jy-note" aria-label="Manage this Journey">
              <span className="grow">You run this Journey.</span>
              <span className="jy-mng">{manage}</span>
            </section>
          ) : null}

          {empty ? (
            <UpNext
              slim
              kicker="Still being written"
              title="No steps yet"
              why="The path appears here as the guide writes it. You’re enrolled, so it shows up for you the day it lands."
              coverImage={coverImage}
              coverFocus={coverFocus}
              cover={cover}
            />
          ) : finished ? (
            <UpNext
              slim
              label="Finished"
              kicker="Finished"
              title="You made it through"
              why={`All ${tree.phases.length > 1 ? `${tree.phases.length} ${unit}s` : 'of it'}. ${tree.phases.length > 1 ? 'They’re' : 'It’s'} yours to come back to.`}
              cta={{ href: playHref(slug, lessons[0]?.id), label: 'Revisit a step', quiet: true }}
              coverImage={coverImage}
              coverFocus={coverFocus}
              cover={cover}
            />
          ) : waiting && nextLock ? (
            <UpNext
              slim
              label="You’re caught up"
              kicker="You’re caught up"
              title={nextMeet ? `See you ${longWeekday(nextMeet.startsAt)}` : nextLock.unlockAt ? `${word} ${nextLockIndex + 1} opens ${opensDay(nextLock.unlockAt.toISOString())}` : 'Nothing to do right now'}
              why={weeksDone > 0 ? `${word} ${weeksDone} is done. Let it settle.` : 'Nothing to do until then.'}
              cta={nextMeet ? { href: `/events/${nextMeet.slug}`, label: 'See the meetup', quiet: true } : null}
              left={
                nextLock.unlockAt ? (
                  <WhatsLeftLine left={{ ...left, phaseIndex: nextLockIndex }} unit={unit} opensAt={nextLock.unlockAt.toISOString()} />
                ) : null
              }
              coverImage={coverImage}
              coverFocus={coverFocus}
              cover={cover}
            />
          ) : next && nextTitle ? (
            <UpNext
              slim
              kicker={!started ? 'Start here' : cycle ? `This ${unit}` : 'Up next'}
              title={nextTitle.name}
              why={!started ? summary : focusLine(tree.phases[next.phaseIndex])}
              cta={{ href: playHref(slug, next.lesson.id), label: started ? 'Continue' : 'Start' }}
              sub={stepKindLine(next.lesson.type, next.lesson.estMinutes, nextTitle.kind)}
              left={<WhatsLeftLine left={left} unit={unit} single={tree.phases.length <= 1} />}
              coverImage={coverImage}
              coverFocus={coverFocus}
              cover={cover}
            />
          ) : (
            <UpNext
              slim
              kicker={`Every ${unit} is done`}
              title="This Journey repeats each year"
              why="Every step is done. Revisit any of them, any time."
              cta={{ href: playHref(slug, lessons[0]?.id), label: 'Revisit a step', quiet: true }}
              coverImage={coverImage}
              coverFocus={coverFocus}
              cover={cover}
            />
          )}

          <div className="jy-cols">
            <section className="jy-pathwrap" id="the-path">
              <h2 className="sr-only">The path</h2>
              <ol className="jy-path">
                {tree.phases.map((p, i) => {
                  const lock = locks[i] ?? { locked: false, unlockAt: null }
                  const isCurrent = i === currentIndex
                  const name = phaseName(p, i, unit)
                  const line = focusLine(p)
                  const steps = p.modules.flatMap((m) => m.lessons)
                  const ev = phaseEvents[p.id]
                  const meets = [ev?.meetup, ev?.gathering].filter((e): e is DatedEvent => !!e)
                  const toDo = steps.filter((l) => l.required && !l.done).length
                  const state = lock.locked
                    ? lock.unlockAt
                      ? `Opens ${opensDay(lock.unlockAt.toISOString())}`
                      : 'Opens soon'
                    : p.complete
                      ? 'Done'
                      : steps.length === 0
                        ? 'Still being written'
                        : [isCurrent ? `This ${unit}` : null, toDo > 0 ? `${toDo} left` : isCurrent ? null : 'Open'].filter(Boolean).join(' · ')
                  const heading = (
                    <>
                      <span className="wn">
                        {word} {i + 1}
                      </span>
                      {name}
                    </>
                  )
                  return (
                    <li key={p.id} className={isCurrent ? 'jy-wkrow cur' : 'jy-wkrow'}>
                      <span className={p.complete ? 'jy-node d' : isCurrent ? 'jy-node n' : 'jy-node'} aria-hidden="true">
                        {p.complete ? <FqIcon name="check" /> : i + 1}
                      </span>
                      <div className="c">
                        <div className="wh">
                          <h3 className={isCurrent ? 'h2' : 'h3'}>
                            {!isCurrent && !lock.locked && steps[0] && !waitingOn.has(steps[0].id) ? <Link href={playHref(slug, steps[0].id)}>{heading}</Link> : heading}
                          </h3>
                          <span className="t2">{state}</span>
                        </div>
                        {line ? <p className={isCurrent ? 'why' : 'ln'}>{line}</p> : null}
                        {isCurrent || (!lock.locked && !p.complete && steps.some((l) => !waitingOn.has(l.id))) ? (
                          <>
                            <ol className="jy-steps">
                              {steps.map((l) => {
                                const here = next?.lesson.id === l.id
                                const t = splitTitle(l.title || 'Step')
                                const after = waitingOn.get(l.id)
                                const sub = after
                                  ? `Opens after ${titleOf(after)}`
                                  : [stepKindLine(l.type, l.estMinutes, t.kind), l.required ? null : 'Optional'].filter(Boolean).join(' · ')
                                const row = (
                                  <>
                                    <span className={l.done ? 'jy-dot d' : here ? 'jy-dot n' : 'jy-dot'} aria-hidden="true">
                                      <FqIcon name="check" />
                                    </span>
                                    <span className="grow">
                                      <span className="sr-only">{l.done ? 'Done. ' : here ? 'You are here. ' : ''}</span>
                                      <span className="t1">{t.name}</span>
                                      {sub ? <span className="t2">{sub}</span> : null}
                                    </span>
                                  </>
                                )
                                return (
                                  <li key={l.id}>
                                    {after ? (
                                      <span className="wait">{row}</span>
                                    ) : (
                                      <Link href={playHref(slug, l.id)} aria-current={here ? 'step' : undefined}>
                                        {row}
                                      </Link>
                                    )}
                                  </li>
                                )
                              })}
                            </ol>
                            {meets.map((e) => (
                              <Link key={e.slug} className="jy-meet" href={`/events/${e.slug}`}>
                                <DateChip iso={e.startsAt} />
                                <span className="grow">
                                  <span className="t1">{e.title}</span>
                                  <span className="t2">{dayLine(e.startsAt)}</span>
                                </span>
                              </Link>
                            ))}
                          </>
                        ) : null}
                      </div>
                    </li>
                  )
                })}
              </ol>
            </section>
            <aside className="jy-after" aria-label="About this Journey">
              {side}
            </aside>
          </div>

          {details ? <div className="jy-details">{details}</div> : null}
          {leave ? <div>{leave}</div> : null}
        </div>
      </div>
    </MembersBody>
  )
}
