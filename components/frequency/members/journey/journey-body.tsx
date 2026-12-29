import Link from 'next/link'
import { FqIcon } from '@/components/frequency/icon'
import { MembersBody, SerifTail } from '@/components/frequency/members/shared/members-body'
import { MemberHead } from '@/components/frequency/members/shared/member-head'
import type { JourneyTree, Lesson } from '@/lib/journeys/tree'
import { phaseHeading, splitTitle } from '@/lib/journeys/lesson-markdown'
import type { JourneyFriend } from '@/lib/journeys/friends-on-journey'
import { OnThisJourneyPanel, MoreJourneysPanel, peopleLine, type MoreJourney } from './journey-side'
import { Breadcrumbs } from '@/components/layout/breadcrumbs'

// THE JOURNEY BODY under Frequency (design_handoff/frequency/templates/members/Journey.html). The
// page (app/(main)/journeys/[slug]/page.tsx) keeps every read, gate, redirect and control it had; it
// hands this body the data and the controls it already built, so the enrol box, the till, the admin
// doors, reviews and Q&A are the very same components, only placed on the reference's layout:
//
//   head          The Quest · Journey / the title / phases · lessons · enrolled
//   aura panel    the progress ring, Up next, the one primary action
//   columns       each phase as a lesson list (done, next, still to come)  |  enrol box, who is on it,
//                                                                            More Journeys
//
// Every number is read: progress is the member's own completed lessons, the head counts the tree,
// and "on this Journey" is the plan's adopt_count. Nothing is drawn from the reference's sample copy.

interface JourneyBodyPlan {
  slug: string
  title: string
  summary: string | null
  adoptCount: number
  /** The Journey's cover photo (journey_plans.cover_image), drawn as the kit's `.ph` band. */
  coverImage?: string | null
  /** The author's header choices (LIVE-2365): focal point, overlay style + hex color, and logo. */
  coverFocus?: string | null
  overlayStyle?: string | null
  overlayColor?: string | null
  logoImage?: string | null
}

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/

export type { MoreJourney }

function minutesLine(lesson: Lesson): string | null {
  return lesson.estMinutes && lesson.estMinutes > 0 ? `${lesson.estMinutes} min` : null
}

/** A run of minutes as a reader says it: "45 min", "about 3 hours". */
function timeLine(minutes: number): string | null {
  if (minutes <= 0) return null
  if (minutes < 90) return `${minutes} min`
  const hours = Math.round(minutes / 30) / 2
  return `about ${hours} ${hours === 1 ? 'hour' : 'hours'}`
}

export function JourneyBody({
  plan,
  tree,
  tracked,
  inside,
  offerLabel,
  credits,
  actions,
  notice,
  enrol,
  details,
  more,
  friends = [],
  unit = 'week',
}: {
  plan: JourneyBodyPlan
  /** The lesson tree, with the viewer's completion when they are on it. */
  tree: JourneyTree
  /** Is completion tracked for this viewer (enrolled or the author)? A visitor sees no ticks. */
  tracked: boolean
  /** Enrolled or the author: the primary action continues the course rather than enrolling. */
  inside: boolean
  /** The price on a sellable Journey ("$40"), else null. */
  offerLabel: string | null
  /** Author and co-host credits, already linked. */
  credits: React.ReactNode
  /** Manage, price and share: the controls the DAWN header carried. */
  actions: React.ReactNode
  /** The author's preview notice, when previewing. */
  notice: React.ReactNode
  /** THE one enrol control (ADR-1401) and any sponsor rewards beneath it. */
  enrol: React.ReactNode
  /** Outcomes, instructor, reviews, FAQ, Q&A and the guarantee: the sales detail, unchanged. */
  details: React.ReactNode
  more: MoreJourney[]
  /** The viewer's friends on this Journey (faces in the side panel). */
  friends?: JourneyFriend[]
  /** What one phase is called on this Journey's cadence. */
  unit?: 'week' | 'month'
}) {
  const lessons = tree.phases.flatMap((p) => p.modules.flatMap((m) => m.lessons))
  const numberOf = new Map(lessons.map((l, i) => [l.id, i + 1]))
  const next = tracked ? lessons.find((l) => l.id === tree.currentLessonId) ?? null : lessons[0] ?? null
  const percent = tracked ? tree.percent : 0
  const learnHref = `/journeys/${plan.slug}/learn`
  const nextNumber = next ? numberOf.get(next.id) : undefined

  // A Journey with no lessons yet says so: never "0 phases · 0 lessons", never a Start that opens
  // an empty player.
  const empty = lessons.length === 0
  const totalMinutes = lessons.reduce((n, l) => n + (l.estMinutes ?? 0), 0)
  const nextTitle = splitTitle(next?.title || `Step ${nextNumber ?? 1}`)
  const currentIndex = tree.phases.findIndex((p) => !p.complete)
  const metaParts = empty
    ? ['No lessons yet']
    : [
        `${tree.phases.length} ${unit}${tree.phases.length === 1 ? '' : 's'}`,
        `${lessons.length} ${lessons.length === 1 ? 'step' : 'steps'}`,
        timeLine(totalMinutes),
      ].filter((x): x is string => !!x)
  if (tracked && next && nextNumber) metaParts.push(`Step ${nextNumber} next`)
  metaParts.push(peopleLine(plan.adoptCount))

  const primary = empty ? null : inside ? (
    <Link className="btn pa lg" href={learnHref}>
      <FqIcon name="lesson" />
      {tracked && tree.doneRequired > 0 ? 'Continue lesson' : 'Open the course'}
    </Link>
  ) : (
    <a className="btn pa lg" href="#enrol">
      {offerLabel ? `Get access · ${offerLabel}` : 'Start this Journey'}
    </a>
  )

  return (
    <MembersBody>
      {/* One back pattern on every entity page: the breadcrumb with the real name, like Events and Spaces (ADR-2047). */}
      <Breadcrumbs trail={[{ href: '/journeys', label: 'Journeys' }, { href: `/journeys/${plan.slug}`, label: plan.title }]} />
      {notice}
      <MemberHead
        kicker="The Quest · Journey"
        title={<SerifTail text={plan.title} />}
        meta={metaParts.join(' · ')}
        actions={<div className="mu-actions row wrap">{actions}</div>}
        actionsBelow
      />

      {/* The cover: the kit's photo block (`.ph`, as Event.html draws its header photo). The Journey template
          has none, so a Journey with a cover_image showed nothing at all. Decorative: the title says it. */}
      {plan.coverImage ? (
        <div
          className="ph mc-cover-art"
          aria-hidden
          data-overlay={plan.overlayStyle === 'shadow' || plan.overlayStyle === 'fade' ? plan.overlayStyle : undefined}
          style={{
            height: 'clamp(180px, 26vw, 300px)',
            borderRadius: 28,
            marginBottom: 20,
            backgroundImage: `url("${encodeURI(plan.coverImage)}")`,
            backgroundPosition: plan.coverFocus ?? undefined,
            // A strict hex only (the save path enforces it too); the CSS falls back to the token.
            ...(plan.overlayColor && HEX.test(plan.overlayColor) ? ({ '--mc-overlay': plan.overlayColor } as React.CSSProperties) : {}),
          }}
        >
          {plan.logoImage ? (
            // eslint-disable-next-line @next/next/no-img-element -- an author-supplied logo URL, decorative under aria-hidden
            <img className="mc-cover-logo" src={plan.logoImage} alt="" />
          ) : null}
        </div>
      ) : null}

      <section className="panel mc-hero">
        <div className="fq-aura" aria-hidden />
        {/* The ring is the member's own progress, so a visitor (nothing tracked) sees none. */}
        {tracked && (
          <div
            className="mc-ring"
            style={{ '--p': percent } as React.CSSProperties}
            role="img"
            aria-label={`${percent}% complete`}
          >
            <span>{percent}%</span>
          </div>
        )}
        <div className="stack grow mc-gap-10">
          <span className="k">
            {empty
              ? 'Still being written'
              : tree.complete && tracked
                ? 'Every step done'
                : [tracked ? 'Up next' : 'It starts with', next ? nextTitle.kind : null].filter(Boolean).join(' · ')}
          </span>
          <span className="h2">{next ? nextTitle.name : plan.title}</span>
          {plan.summary ? (
            <span className="why">{plan.summary}</span>
          ) : empty ? (
            <span className="why">The first lessons land here as the guide writes them.</span>
          ) : null}
          <div className="row wrap">
            {primary}
            {next && minutesLine(next) && <span className="t2">{minutesLine(next)}</span>}
          </div>
          {tracked && !empty && (
            <span className="mc-segs mc-hero-segs" role="img" aria-label={`${tree.doneRequired} of ${tree.totalRequired} steps done`}>
              {tree.phases.map((p, i) => (
                <span key={p.id} className={i === currentIndex ? 'mc-seg on' : 'mc-seg'}>
                  <i style={{ width: `${p.percent}%` }} />
                </span>
              ))}
            </span>
          )}
        </div>
      </section>

      <div className="ap-cols sec">
        <div>
          {tree.phases.length === 0 && (
            <div className="empty">
              <p className="why">No lessons yet. The path appears here as the author writes it.</p>
            </div>
          )}
          {/* Each week is one card, as on the course home: its number (a check once done), what it
              holds, and its steps by name with their kind and time beneath. */}
          <div className="mc-weeks" id="the-path">
            {tree.phases.map((phase, i) => {
              const phaseLessons = phase.modules.flatMap((m) => m.lessons)
              const minutes = phaseLessons.reduce((n, l) => n + (l.estMinutes ?? 0), 0)
              const done = tracked && phase.complete
              const isCurrent = tracked && !phase.complete && currentIndex === i
              return (
                <section key={phase.id} className={isCurrent ? 'panel mc-wk mc-wk-now' : 'panel mc-wk'}>
                  <div className="mc-wk-h">
                    <span className={done ? 'mc-node lg done' : isCurrent ? 'mc-node lg now' : 'mc-node lg'} aria-hidden>
                      {done ? <FqIcon name="check" /> : i + 1}
                    </span>
                    <span className="grow stack mc-gap-6">
                      <span className="h2">{phaseHeading(phase.title, i, unit)}</span>
                      <span className="t2">
                        {phaseLessons.length === 0
                          ? 'No lessons yet'
                          : [`${phaseLessons.length} step${phaseLessons.length === 1 ? '' : 's'}`, timeLine(minutes)].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    {tracked && phase.totalRequired > 0 && (
                      <span className="meta">{`${phase.doneRequired} of ${phase.totalRequired} done`}</span>
                    )}
                  </div>
                  <div className="list">
                    {phaseLessons.map((lesson) => {
                      const lessonDone = tracked && lesson.done
                      const isNext = !!next && lesson.id === next.id && tracked
                      const n = numberOf.get(lesson.id)
                      // The entry's own title, as its author wrote it: its kind (Overview, Lesson,
                      // Homework) moves under its name.
                      const t = splitTitle(lesson.title || `Step ${n}`)
                      const sub = [t.kind, minutesLine(lesson), lessonDone ? 'Done' : null, lesson.required ? null : 'Optional']
                        .filter(Boolean)
                        .join(' · ')
                      return (
                        <div key={lesson.id}>
                          <span className={lessonDone ? 'mc-node done' : isNext ? 'mc-node now' : 'mc-node'} aria-hidden>
                            {lessonDone ? <FqIcon name="check" /> : n}
                          </span>
                          <span className="grow">
                            <span className={lessonDone ? 't1 mc-block mc-faint' : 't1 mc-block'}>{t.name}</span>
                            {sub && <span className="t2">{sub}</span>}
                          </span>
                          {isNext && inside && (
                            <Link className="btn sm pa" href={learnHref}>
                              <FqIcon name="breath" />
                              Start
                            </Link>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </section>
              )
            })}
          </div>

          {details && <div className="sec mc-stack-dawn">{details}</div>}
        </div>

        <aside className="side">
          <div id="enrol" className="stack">
            {enrol}
          </div>
          <OnThisJourneyPanel friends={friends} adoptCount={plan.adoptCount}>
            {credits}
          </OnThisJourneyPanel>
          <MoreJourneysPanel more={more} />
        </aside>
      </div>
    </MembersBody>
  )
}
