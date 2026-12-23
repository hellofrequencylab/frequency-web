import { Suspense } from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowRight, Award, BookOpen, Compass, GraduationCap } from 'lucide-react'
import { IndexTemplate } from '@/components/templates/index-template'
import { buttonClasses } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { getCallerProfile } from '@/lib/auth'
import { atLeastRole } from '@/lib/core/roles'
import { levelLabel, listCredentialsFor } from '@/lib/courses/credentials'
import { listCourses } from '@/lib/courses/library'
import { courseHref, groupByTrack, LIBRARY_HREF, LIBRARY_NAME } from '@/lib/courses/tracks'
import { libraryResume, libraryDestination } from '@/lib/journeys/library-resume'
import { getMemberJourneyProgress, type MemberJourneyProgress } from '@/lib/journeys/progress'
import { resolveIndexHero } from '@/lib/layout/index-hero'
import { getActiveTraining } from '@/lib/onboarding/training'
import { evaluateJourneyCompletion } from '@/lib/quest/completion'
import { getCrewContext } from '@/lib/quest/crew-context'
import { Programs } from './programs'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Academy', robots: { index: false } }

const panel = 'rounded-card border border-border bg-surface p-5 lift-1'
const action = 'inline-flex items-center gap-2 text-body-sm font-semibold text-primary-strong hover:underline'
const heading = 'text-card-title font-bold text-text'

async function CourseShelf({ journeys }: { journeys: MemberJourneyProgress[] }) {
  const courses = await listCourses().catch(() => null)
  const groups = groupByTrack(courses ?? [])
  return (
    <section id="courses" aria-labelledby="course-heading" className="scroll-mt-24 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="course-heading" className={heading}>{LIBRARY_NAME}</h2>
        <Link className={action} href={LIBRARY_HREF}>All courses <ArrowRight aria-hidden className="h-4 w-4" /></Link>
      </div>
      {groups.length === 0 && (
        <p className="text-body-sm text-muted">{courses ? 'No courses are listed right now.' : 'Courses could not load. Open the full library to try again.'}</p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {groups.map(({ track, courses: shelf }) => (
          <div key={track.key} className={panel}>
            <h3 className="font-semibold text-text">{track.label}</h3>
            <p className="mb-3 mt-1 text-body-sm text-muted">{track.lede}</p>
            {shelf.map((course) => {
              const enrolled = journeys.find((j) => j.slug === course.slug)
              // An unenrolled learner always enters through the canonical catalog / sales page.
              const target = enrolled ? libraryDestination(enrolled) : { href: courseHref(course.slug), label: 'View course' }
              return (
                <Link key={course.slug} href={target.href} className="group flex items-center justify-between gap-3 border-t border-border py-3 text-body-sm">
                  <span>
                    <span className="block font-semibold text-text group-hover:underline">{course.title}</span>
                    <span className="text-muted">{[
                      enrolled ? 'In your Library' : course.free ? 'Free' : 'Paid',
                      course.minutes ? `${course.minutes} min` : null,
                      course.certificate ? 'Certificate' : null,
                    ].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="shrink-0 font-semibold text-primary-strong">{target.label}</span>
                </Link>
              )
            })}
          </div>
        ))}
      </div>
    </section>
  )
}

async function Quest({ profileId, journeys, resume, check, space }: {
  profileId: string
  journeys: MemberJourneyProgress[]
  resume: MemberJourneyProgress | null
  check?: string
  space?: string
}) {
  const ctx = await getCrewContext().catch(() => null)
  const season = ctx?.profileId === profileId ? ctx.season : null
  // The submitted value is a hint, never permission to read an arbitrary plan's evidence.
  const selected = journeys.find((j) => j.slug === check) ?? resume ?? journeys[0]
  const proof = selected && season
    ? await evaluateJourneyCompletion(profileId, selected.planId, season.season_number).catch(() => null)
    : null
  return (
    <section id="quest" aria-labelledby="quest-heading" className={`${panel} scroll-mt-24 space-y-3`}>
      <h2 id="quest-heading" className={`flex items-center gap-2 ${heading}`}><Compass className="h-5 w-5" aria-hidden /> The Quest</h2>
      <p className="text-body-sm text-muted">
        Practice on different days to advance in The Quest. Approved creator Journeys can count too.
        Finishing lessons and meeting a season’s practice goal are tracked separately.
      </p>
      {season && ctx && (
        <p className="font-semibold text-text">{season.name} · {ctx.finishedCount} {ctx.finishedCount === 1 ? 'Journey' : 'Journeys'} finished</p>
      )}
      {season && selected && (
        <div className="space-y-3 rounded-card bg-primary-bg p-4">
          <form action="/academy#quest" method="get" className="flex flex-wrap items-center gap-2">
            {space && <input type="hidden" name="space" value={space} />}
            <label htmlFor="academy-journey" className="text-body-sm font-semibold">Journey</label>
            <Select id="academy-journey" name="journey" key={selected.planId} defaultValue={selected.slug}
              wrapperClassName="inline-block w-max min-w-0 max-w-full"
              options={journeys.map((j) => ({ value: j.slug, label: j.title }))} />
            <button type="submit" className={buttonClasses('secondary', 'sm')}>Check progress</button>
          </form>
          <p className="text-body-sm text-text" aria-live="polite">
            <strong>{selected.title}</strong>
            {' · '}
            {!proof || proof.evidenceAvailable === false ? 'Practice data is unavailable right now.'
              : !proof.rankedEligible ? 'This Journey is for personal practice.'
              : !proof.windowOk ? 'Practice window unavailable.'
              : proof.finished ? 'Quest goal reached.'
              : `${proof.unknownSupportLogs ? 'At least ' : ''}${proof.distinctDays} of ${proof.daysRequired} practice days${proof.expressionRequired ? proof.expressionDone ? ' · Expression complete' : ' · Expression Challenge remaining' : ''}`}
          </p>
        </div>
      )}
      <div className="flex flex-wrap gap-4">
        <Link href="/crew" className={action}>Open My Quest</Link>
        <Link href="/crew/challenges" className={action}>Challenges</Link>
        <Link href="/journeys" className={action}>Find a Journey</Link>
      </div>
    </section>
  )
}

export default async function AcademyPage({ searchParams }: {
  searchParams: Promise<{ space?: string; journey?: string }>
}) {
  const caller = await getCallerProfile()
  if (!caller) redirect('/sign-in?next=/academy')
  const [query, hero, library, training, credentials] = await Promise.all([
    searchParams,
    resolveIndexHero('/academy'),
    getMemberJourneyProgress(caller.id, { activeOnly: false }).catch(() => null),
    getActiveTraining(caller.id).catch(() => undefined),
    listCredentialsFor(caller.id).catch(() => null),
  ])
  const journeys = library ?? []
  const resume = libraryResume(journeys)
  const target = resume ? libraryDestination(resume) : null
  const next = training?.steps.find((step) => !training.completedSteps.includes(step.id))
  const space = typeof query.space === 'string' ? query.space : undefined
  return (
    <IndexTemplate
      {...hero}
      title="Academy"
      description="Pick up a Journey, train for your role or lead a Program with your Circle."
      action={<Link className={buttonClasses('secondary', 'sm')} href="/journeys/library">Your Library</Link>}
      toolbar={
        <nav aria-label="Academy sections" className="flex flex-wrap gap-x-5 gap-y-2">
          <a className={action} href="#training">Training</a>
          <a className={action} href="#courses">{LIBRARY_NAME}</a>
          <a className={action} href="#programs">Programs</a>
          <a className={action} href="#quest">The Quest</a>
        </nav>
      }
    >
      <div className="space-y-9">
        <div className="grid gap-4 md:grid-cols-2">
          <section aria-labelledby="learn-heading" className="flex flex-col items-start gap-3 rounded-card bg-primary-bg p-6">
            <span className="flex items-center gap-2 text-body-sm font-semibold text-primary-strong">
              <BookOpen className="h-5 w-5" aria-hidden /> {resume?.inCohort ? 'Circle Run' : 'Your Journeys'}
            </span>
            <h2 id="learn-heading" className={heading}>
              {resume?.title ?? (!library ? 'Your Library is unavailable' : journeys.length ? 'You’re all caught up' : 'Choose your first Journey')}
            </h2>
            {resume && target ? (
              <>
                <p className="flex-1 text-body-sm text-text">
                  {resume.stepsTotal ? `${resume.stepsDone ?? 0} of ${resume.stepsTotal} steps done. ` : ''}
                  {resume.opensAt ? 'Your next step opens later.' : resume.nextLesson?.title}
                </p>
                <Link href={target.href} className={buttonClasses('primary', 'md')}>{target.label} <ArrowRight className="h-4 w-4" aria-hidden /></Link>
              </>
            ) : (
              <Link href={library ? '/journeys' : '/journeys/library'} className={buttonClasses('primary', 'md')}>
                {library ? 'Find a Journey' : 'Try Your Library'}
              </Link>
            )}
          </section>
          <section id="training" aria-labelledby="training-heading" className={`${panel} flex scroll-mt-24 flex-col items-start gap-3`}>
            <span className="flex items-center gap-2 text-body-sm font-semibold text-primary-strong">
              <GraduationCap className="h-5 w-5" aria-hidden /> Role training
            </span>
            <h2 id="training-heading" className={heading}>{training?.title ?? 'Training'}</h2>
            <p className="flex-1 text-body-sm text-muted">
              {training ? `${training.completedSteps.length} of ${training.steps.length} steps done. ${next?.label ?? 'Ready to finish.'}`
                : training === null ? 'New training appears when you take on a new role.' : 'Open Training to check your assignments.'}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link href="/training" className={buttonClasses('secondary', 'sm')}>{training ? 'Continue training' : 'Open Training'}</Link>
              {atLeastRole(caller.community_role, 'host') && <Link href="/lead/training-library" className={action}>Leader guides</Link>}
            </div>
          </section>
        </div>
        {credentials && credentials.length > 0 && (
          <section aria-labelledby="earned-heading" className="space-y-2">
            <h2 id="earned-heading" className={heading}>Your credentials</h2>
            {credentials.map((badge) => (
              <Link key={badge.id} href={`/credentials/${badge.id}`} className="flex items-center gap-2 text-body-sm font-semibold text-primary-strong hover:underline">
                <Award className="h-4 w-4" aria-hidden /> {levelLabel(badge.level)} · {journeys.find((j) => j.planId === badge.planId)?.title ?? 'View credential'}
              </Link>
            ))}
          </section>
        )}
        <Suspense fallback={<p role="status">Loading courses…</p>}><CourseShelf journeys={journeys} /></Suspense>
        <Suspense fallback={<p role="status">Loading Programs…</p>}><Programs profileId={caller.id} spaceSlug={space} /></Suspense>
        <Suspense fallback={<p role="status">Loading The Quest…</p>}>
          <Quest profileId={caller.id} journeys={journeys} resume={resume} check={query.journey} space={space} />
        </Suspense>
      </div>
    </IndexTemplate>
  )
}
