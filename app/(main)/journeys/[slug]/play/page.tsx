import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { FocusTemplate } from '@/components/templates'
import { getLoggedTodayPracticeIds, pillarsById } from '@/lib/journeys/learn'
import { loadJourneyLearnRoute } from '@/lib/journeys/learn-route'
import { getPartialMapToday, type PartialToday } from '@/lib/practices'
import { LearnPlayer } from '@/components/journey/v2/learn/learn-player'
import { PracticeDetail } from '@/components/journey/v2/learn/practice-detail'
import { LessonProse } from '@/components/journey/v2/learn/lesson-prose'
import { parseVideoEmbed } from '@/lib/video-embed'
import { JourneyDock } from '@/components/journey/nav/journey-dock'
import { upNext } from '@/components/journey/v2/learn/course-home'
import { phaseLockStates } from '@/lib/journeys/schedule'
import { withholdLockedLessons } from '@/lib/journeys/locked-content'
import { getCachedViewerProfile } from '@/lib/auth'
import { TEAM_ONBOARDING_CATEGORY } from '@/lib/team/onboarding/contract'
import { loadLessonTasks, loadTaskPerson } from '@/lib/team/onboarding/task-context'
import { TaskPanel } from '@/components/team/onboarding/task-panel'
import { TaskClarity } from '@/components/team/onboarding/task-clarity'
import { hasProof } from '@/lib/team/onboarding/proofs'
import { asWebRole } from '@/lib/core/roles'
import { journeyV3Enabled } from '@/lib/journeys/v3'
import { FocusPlayer } from '@/components/journey/v3/focus/focus-player'
import { TaskBeats } from '@/components/journey/v3/focus/task-beats'
import type { FocusPracticeMeta } from '@/components/journey/v3/focus/step-practice'
import { practiceZapValue } from '@/lib/zaps'
// The rebuilt Journey parts and the quiet shell on Journey views (JOURNEY_V3).
import '@/app/themes/active/members-journey'
import { offersCertified } from '@/lib/courses/tracks'

// THE FOCUS PLAYER (/journeys/<slug>/play) — one lesson at a time with nothing else on screen. The
// shell drops its header, rails and tab bar here (page-chrome's full-viewport list); the player's
// own bar carries the way back, the outline, the Journey week by week and Back/Next, the lesson's
// title is the page's h1, and the Journey dock sits on the bottom edge to get back to the course,
// the sales page or the Library. `?lesson=<id>` opens a step
// directly (the course home's rows, Continue, the rail's next-lesson nudge). Same door as the
// course home: lib/journeys/learn-route.ts.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: 'Focus', robots: { index: false } }

export default async function JourneyPlayPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ lesson?: string }>
}) {
  const { slug } = await params
  const { lesson } = await searchParams
  const r = await loadJourneyLearnRoute(slug, 'play')
  const { plan, tree, extras, isAuthor } = r

  const [loggedToday, partialMap, caller] = await Promise.all([
    getLoggedTodayPracticeIds(r.profileId),
    // Banked-but-unfinished sits today, keyed by practice id: a timer step offers "Continue Practice".
    getPartialMapToday(r.profileId),
    getCachedViewerProfile(),
  ])
  // The rebuilt Focus view (JRN-037): staff always, members once JOURNEY_V3 is on (lib/journeys/v3.ts).
  const v3 = journeyV3Enabled(asWebRole(caller?.web_role))
  const partialByPractice: Record<string, PartialToday> = Object.fromEntries(partialMap)

  // Which weeks have opened (the drip), shared by the open-at pick and the lesson bodies below.
  const locks = phaseLockStates(tree.phases.length, r.anchorStart, r.dripIntervalDays)

  // With no ?lesson, an ONGOING Journey opens on this month's next step (the calendar's phase),
  // not the first gap in the backlog. A Journey that ends leaves the choice to the player.
  const openAt = r.cycle
    ? upNext(tree, locks, r.cycle)?.lesson.id ?? null
    : null

  // Pre-render the rich practice detail ONCE per practice step (server markdown, no client cost),
  // handed to the client player as a node map keyed by lesson id (the RSC interleaving pattern).
  const byId = pillarsById(extras.pillars)
  const detailById: Record<string, ReactNode> = {}
  const pillarByLesson: Record<string, string> = {}
  const practiceIdByLesson: Record<string, string> = {}
  const usesTimerByLesson: Record<string, boolean> = {}
  const practiceMetaByLesson: Record<string, FocusPracticeMeta> = {}
  for (const [itemId, practice] of extras.practiceByItem) {
    const pillar = practice.domain_id ? byId.get(practice.domain_id) ?? null : null
    detailById[itemId] = <PracticeDetail practice={practice} pillar={pillar} />
    if (pillar) pillarByLesson[itemId] = pillar.name
    practiceIdByLesson[itemId] = practice.id
    usesTimerByLesson[itemId] = practice.uses_timer
    practiceMetaByLesson[itemId] = {
      minutes: practice.duration_min ?? null,
      cadence: practice.cadence ?? null,
      zaps: practiceZapValue(practice),
      summary: practice.summary ?? null,
    }
  }

  // TEAM ONBOARDING: a lesson on an onboarding track is a task, and its card (Tour, Open my sandbox, Play,
  // Check) rides the same node map as the practice detail. Two reads, made only for those tracks. A week that
  // has not opened sends no card, like its body.
  const isTeamTrack = plan.category === TEAM_ONBOARDING_CATEGORY
  if (isTeamTrack) {
    const [tasks, person] = await Promise.all([loadLessonTasks(slug), loadTaskPerson(r.profileId, caller?.handle ?? null)])
    tree.phases.forEach((p, i) => {
      if (locks[i]?.locked) return
      for (const m of p.modules)
        for (const l of m.lessons) {
          const task = tasks[l.id]
          if (!task) continue
          // An Auto block none of whose sections can be seen yet is checked off with a tick, and says so.
          const shown = task.check === 'auto' && !task.sections.some((x) => hasProof(x.proof)) ? { ...task, check: 'self' as const } : task
          // The rebuilt view draws the task as the step's own beats, and asks "Was this clear?" in its StepBar.
          detailById[l.id] = v3 ? (
            <TaskBeats task={shown} handle={person.handle} sandboxSlug={person.sandboxSlug} />
          ) : (
            <TaskPanel task={shown} handle={person.handle} sandboxSlug={person.sandboxSlug} check={<TaskClarity slug={slug} itemId={l.id} />} />
          )
        }
    })
  }

  // Every OPEN lesson's body, rendered once on the server as a lesson (real lists, headings, pull
  // quotes: LessonProse), handed to the player as a node map like the practice detail above. A
  // week that has not opened sends nothing: its words stay on the server until its day.
  const bodyById: Record<string, ReactNode> = {}
  // A locked week's media, check answers and coaching stay on the server with its words.
  const lessonsById = withholdLockedLessons(tree, locks, r.lessonsById)
  tree.phases.forEach((p, i) => {
    if (locks[i]?.locked) return
    for (const m of p.modules)
      for (const l of m.lessons) {
        const content = lessonsById[l.id]
        if (content?.body && !parseVideoEmbed(content.body)) bodyById[l.id] = <LessonProse>{content.body}</LessonProse>
      }
  })

  if (v3) {
    return (
      <FocusPlayer
        slug={slug}
        title={plan.title}
        tree={tree}
        lessonsById={lessonsById}
        detailById={detailById}
        bodyById={bodyById}
        phaseFocusById={Object.fromEntries(extras.phaseFocus)}
        pillarByLesson={pillarByLesson}
        practiceIdByLesson={practiceIdByLesson}
        usesTimerByLesson={usesTimerByLesson}
        anchorLessonId={extras.anchorItemId}
        phaseEventsById={r.phaseEventsById}
        loggedPracticeIds={loggedToday}
        partialByPractice={partialByPractice}
        practiceMetaByLesson={practiceMetaByLesson}
        stepOrder={r.stepOrder}
        memberName={caller?.display_name ?? null}
        certificateEnabled={plan.certificate_enabled}
        certifyHref={offersCertified(plan.slug) ? `/courses/${plan.slug}/certify` : null}
        anchorStart={r.anchorStart}
        dripIntervalDays={r.dripIntervalDays}
        initialLessonId={lesson ?? openAt}
        isTeamTrack={isTeamTrack}
      />
    )
  }

  return (
    // JOURNEY_V3 off: the old takeover player. A takeover drops the shell's page gutters, so the page pads itself (safe areas included).
    <div className="px-4 pb-2 pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-6">
    <FocusTemplate
      width="wide"
    >
      <LearnPlayer
        slug={slug}
        title={plan.title}
        tree={tree}
        lessonsById={lessonsById}
        detailById={detailById}
        bodyById={bodyById}
        phaseFocusById={Object.fromEntries(extras.phaseFocus)}
        pillarByLesson={pillarByLesson}
        practiceIdByLesson={practiceIdByLesson}
        usesTimerByLesson={usesTimerByLesson}
        anchorLessonId={extras.anchorItemId}
        phaseEventsById={r.phaseEventsById}
        loggedPracticeIds={loggedToday}
        partialByPractice={partialByPractice}
        certificateEnabled={plan.certificate_enabled}
        anchorStart={r.anchorStart}
        dripIntervalDays={r.dripIntervalDays}
        initialLessonId={lesson ?? openAt}
      />
      <JourneyDock slug={slug} active="focus" percent={tree.percent} aboutHref={isAuthor ? `/journeys/${slug}` : undefined} focus />
    </FocusTemplate>
    </div>
  )
}
