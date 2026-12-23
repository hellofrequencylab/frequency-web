import Link from 'next/link'
import { Eye, SlidersHorizontal, Tag } from 'lucide-react'
import { JourneyAuthorActions } from '@/components/journey/v2/learn/journey-author-actions'
import { OpenAdminBarButton } from '@/components/admin/open-admin-bar-button'
import { getJourneyOffer, seatLine } from '@/lib/journeys/paid'
import { HostSchedule } from '@/components/journey/v2/learn/host-schedule'
import { getPlanAuthor, countActiveAdopters } from '@/lib/journey-plans'
import { listJourneyGuides } from '@/lib/journeys/guides'
import { getSpaceById, loadRootSpaceId } from '@/lib/spaces/store'
import { getLinkedEvent, pillarsById } from '@/lib/journeys/learn'
import { loadJourneyLearnRoute } from '@/lib/journeys/learn-route'
import { phaseLockStates, phaseUnlockAt } from '@/lib/journeys/schedule'
import { MeetingBlock } from '@/components/journey/v2/learn/journey-overview'
import { upNext, playHref } from '@/components/journey/v2/learn/course-home'
import { LeaveJourneyButton } from '@/components/journey/v2/learn/leave-journey-button'
import { CohortMeter } from '@/components/journey/v2/cohort-meter'
import { JourneyDock } from '@/components/journey/nav/journey-dock'
import { ShareImageProvider } from '@/modules/qr'
import { QrShareDropdown } from '@/modules/qr'
import { JourneyCourseBody } from '@/components/frequency/members/journey/journey-course-body'
import { OnThisJourneyPanel, MoreJourneysPanel, GuidePanel } from '@/components/frequency/members/journey/journey-side'
import { listFriendsOnJourney } from '@/lib/journeys/friends-on-journey'
import { listPublicLibraryJourneys } from '@/lib/journey-plans'
import { HOUSE_SPACE_SLUG, courseHref, isCourse } from '@/lib/courses/tracks'
import { getCachedViewerProfile } from '@/lib/auth'
import { asWebRole } from '@/lib/core/roles'
import { journeyV3Enabled } from '@/lib/journeys/v3'
import { CourseBody } from '@/components/journey/v3/course-body'
// The rebuilt Journey parts and the quiet shell on Journey views (JOURNEY_V3).
import '@/app/themes/active/members-journey'

export const metadata = { title: 'Journey' }

// THE COURSE HOME — where an enrolled member lands (ADR-252 J1b, split from the player). One of the
// four Journey views the dock links: About (the sales page, /journeys/<slug>), Course (here), Focus
// (the player, /journeys/<slug>/play) and Library (/journeys/library). This page answers how far
// am I, what do I do now, and what is the whole shape; the lesson itself opens in the player.
// The door, the drip anchor and the Run reads live in lib/journeys/learn-route.ts, shared with the
// player so the two routes cannot drift.
export const dynamic = 'force-dynamic'

export default async function JourneyLearnPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const r = await loadJourneyLearnRoute(slug, 'learn')
  const { plan, tree, extras, entry, isAuthor, cohort, kickoff, anchorStart, dripIntervalDays, unit, cycle, runId, isRunHost, phaseEventsById } = r
  const canManageJourney = entry.canManage
  // The sales page: a course's own page (/courses/...) when it has one, since /journeys/<slug> sends an
  // enrolled manager who is not the author straight back here (owner 2026-11-18). Otherwise the Journey's
  // own page, which an author always reaches, priced.
  const coursePage = courseHref(slug)
  const salesHref = coursePage.startsWith('/courses/') ? coursePage : `/journeys/${slug}`
  const journeyCaps = entry.caps

  const [author, meetupEvent, gatheringEvent, guides, hostSpace, rootSpaceId] = await Promise.all([
    getPlanAuthor(plan.author_id),
    getLinkedEvent(extras.meeting.eventId),
    getLinkedEvent(extras.meeting.gathering?.eventId ?? null),
    listJourneyGuides(plan.id),
    plan.space_id ? getSpaceById(plan.space_id) : Promise.resolve(null),
    loadRootSpaceId(),
  ])
  // The Journey's HOST is its home Space (never the root sentinel, which means "a member's own").
  const host =
    hostSpace && hostSpace.id !== rootSpaceId
      ? { slug: hostSpace.slug, name: hostSpace.brandName ?? hostSpace.name, logoUrl: hostSpace.brandLogoUrl ?? null }
      : null

  // One of Frequency's own courses (official, public, Creator Lab or hosted by the house Space) reads
  // "Creator Lab · Core Course" above its title (owner 2026-12-01); every other Journey keeps "The Quest · Journey".
  const frequencyCourse = isCourse(
    { ...plan, category: plan.category ?? null },
    hostSpace?.slug === HOUSE_SPACE_SLUG ? hostSpace.id : null,
  )

  // Members currently ON this Journey, named in the unpublish confirmation. Author + public only.
  const adopterCount = isAuthor && plan.visibility === 'public' ? await countActiveAdopters(plan.id, r.profileId) : 0

  // The sell chip's state (ADR-1397): a host already in the course can still price without leaving.
  const sellOffer = canManageJourney ? await getJourneyOffer(plan.id) : null
  const sellLabel = sellOffer
    ? [
        new Intl.NumberFormat('en-US', {
          style: 'currency',
          currency: (sellOffer.currency || 'usd').toUpperCase(),
          maximumFractionDigits: sellOffer.priceCents % 100 === 0 ? 0 : 2,
        }).format(sellOffer.priceCents / 100),
        seatLine(sellOffer),
      ]
        .filter(Boolean)
        .join(' · ')
    : 'Set a price'

  const byId = pillarsById(extras.pillars)
  const pillarByLesson: Record<string, string> = {}
  for (const [itemId, practice] of extras.practiceByItem) {
    const pillar = practice.domain_id ? byId.get(practice.domain_id) ?? null : null
    if (pillar) pillarByLesson[itemId] = pillar.name
  }
  const phaseFocusById = Object.fromEntries(extras.phaseFocus)
  const locks = phaseLockStates(tree.phases.length, anchorStart, dripIntervalDays)
  const next = upNext(tree, locks, cycle)

  // The Run's dates, one sentence (the same wording the DAWN course home prints under the meter).
  const runLine =
    cohort && anchorStart
      ? cycle
        ? `Your Run started ${new Date(anchorStart).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} and repeats each year.`
        : `Your Run runs ${new Date(anchorStart).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} through ${phaseUnlockAt(
            new Date(anchorStart),
            tree.phases.length,
            dripIntervalDays,
          ).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}.`
      : null
  const [friends, publicJourneys, viewer] = await Promise.all([
    listFriendsOnJourney(r.profileId, plan.id),
    listPublicLibraryJourneys(),
    getCachedViewerProfile(),
  ])
  const more = publicJourneys
    .filter((j) => j.id !== plan.id)
    .slice(0, 3)
    .map((j) => ({ slug: j.slug, title: j.title, coverImage: j.cover_image, adoptCount: j.adopt_count }))
  // The viewer is on this Journey, so the headcount is never zero for them: adopt_count can trail an
  // enrolment (an assigned or Run enrolment writes no adoption), which read "0 people on this Journey"
  // to the one person looking at it (seen live 2026-12-15).
  const adoptCount = Math.max((plan as { adopt_count?: number }).adopt_count ?? 0, entry.enrolled ? 1 : 0)

  // The rebuilt Course page (JRN-041): staff always, members once JOURNEY_V3 is on (lib/journeys/v3.ts).
  // Up next, the week path, Course | About as two tabs, and no dock: the app's own tab bar is the only
  // bottom bar. Everything after this block is the switch-off view, unchanged.
  if (journeyV3Enabled(asWebRole(viewer?.web_role))) {
    const weeks = tree.phases.length
    const shape = weeks > 0 ? `${weeks} ${unit}${weeks === 1 ? '' : 's'}` : null
    return (
      <ShareImageProvider imageUrl={plan.cover_image ?? null}>
        <CourseBody
          slug={slug}
          title={plan.title}
          summary={plan.summary ?? null}
          eyebrow={frequencyCourse ? 'Creator Lab · Core Course' : undefined}
          metaLine={runLine ?? ['On your own time', shape].filter(Boolean).join(' · ')}
          coverImage={plan.cover_image ?? null}
          coverFocus={plan.cover_focus ?? null}
          tree={tree}
          locks={locks}
          unit={unit}
          cycle={cycle}
          phaseFocusById={phaseFocusById}
          phaseEvents={phaseEventsById}
          kickoff={kickoff}
          // The About tab opens the page that sells this Journey. An enrolled member is sent from
          // that page back to the course, so CourseBody keeps them there (aboutStays); an author is
          // never redirected and a course has its own sales page.
          aboutHref={salesHref}
          stepOrder={r.stepOrder}
          aboutStays={!isAuthor && salesHref === `/journeys/${slug}`}
          manage={
            canManageJourney ? (
              <>
                <OpenAdminBarButton
                  scope={{ kind: 'journey', id: plan.id }}
                  caps={Array.from(journeyCaps)}
                  label="Manage"
                  icon={<SlidersHorizontal className="h-4 w-4" />}
                  className="btn"
                />
                <OpenAdminBarButton
                  scope={{ kind: 'journey', id: plan.id }}
                  caps={Array.from(journeyCaps)}
                  label={sellLabel}
                  icon={<Tag className="h-4 w-4" />}
                  className="btn"
                />
                <QrShareDropdown manager className="btn" />
                {isAuthor && <JourneyAuthorActions slug={slug} planId={plan.id} visibility={plan.visibility} adopterCount={adopterCount} />}
              </>
            ) : null
          }
          side={
            <>
              <OnThisJourneyPanel friends={friends} adoptCount={adoptCount}>
                {/* The Run in words. The old meter's "% together" is a second progress figure, which the rebuilt views never show. */}
                {cohort && cohort.memberCount > 0 ? (
                  <span className="t2">
                    {cohort.memberCount} on your Run{cohort.memberCount === 1 ? '' : ' together'}.
                  </span>
                ) : null}
              </OnThisJourneyPanel>
              <GuidePanel guides={guides} host={host} author={author} />
              <MoreJourneysPanel more={more} />
            </>
          }
          details={
            <>
              <MeetingBlock meeting={extras.meeting} meetupEvent={meetupEvent} gatheringEvent={gatheringEvent} />
              {isRunHost && runId && (
                <HostSchedule
                  slug={slug}
                  runId={runId}
                  phases={tree.phases
                    .map((p, i) => ({ id: p.id, label: p.title?.trim() || `${unit === 'month' ? 'Month' : 'Week'} ${i + 1}` }))
                    .filter((p) => p.id !== 'implicit-phase')}
                  scheduled={phaseEventsById}
                />
              )}
            </>
          }
          leave={entry.enrolled ? <LeaveJourneyButton planId={plan.id} journeyTitle={plan.title} /> : null}
        />
      </ShareImageProvider>
    )
  }
  return (
    <ShareImageProvider imageUrl={plan.cover_image ?? null}>
      <JourneyCourseBody
        slug={slug}
        title={plan.title}
        coverImage={plan.cover_image ?? null}
        coverFocus={plan.cover_focus ?? null}
        summary={plan.summary ?? null}
        eyebrow={frequencyCourse ? 'Creator Lab · Core Course' : undefined}
        tree={tree}
        locks={locks}
        unit={unit}
        cycle={cycle}
        anchorLessonId={extras.anchorItemId}
        phaseFocusById={phaseFocusById}
        pillarByLesson={pillarByLesson}
        phaseEvents={phaseEventsById}
        kickoff={kickoff}
        runLine={runLine}
        actions={
          <>
            {canManageJourney && (
              <OpenAdminBarButton
                scope={{ kind: 'journey', id: plan.id }}
                caps={Array.from(journeyCaps)}
                label="Manage"
                icon={<SlidersHorizontal className="h-4 w-4" />}
                className="btn sm"
              />
            )}
            {canManageJourney && (
              <OpenAdminBarButton
                scope={{ kind: 'journey', id: plan.id }}
                caps={Array.from(journeyCaps)}
                label={sellLabel}
                icon={<Tag className="h-4 w-4" />}
                className="btn sm"
              />
            )}
            {canManageJourney && (
              <Link href={salesHref} className="btn sm">
                <Eye className="h-4 w-4" aria-hidden /> Sales page
              </Link>
            )}
            {isAuthor && (
              <JourneyAuthorActions slug={slug} planId={plan.id} visibility={plan.visibility} adopterCount={adopterCount} />
            )}
            <QrShareDropdown manager={canManageJourney} className="btn sm" />
          </>
        }
        side={
          <>
            <OnThisJourneyPanel friends={friends} adoptCount={adoptCount}>
              {cohort && <CohortMeter progress={cohort} />}
            </OnThisJourneyPanel>
            <GuidePanel guides={guides} host={host} author={author} />
            <MoreJourneysPanel more={more} />
          </>
        }
        details={
          <>
            <MeetingBlock meeting={extras.meeting} meetupEvent={meetupEvent} gatheringEvent={gatheringEvent} />
            {isRunHost && runId && (
              <HostSchedule
                slug={slug}
                runId={runId}
                phases={tree.phases
                  .map((p, i) => ({ id: p.id, label: p.title?.trim() || `${unit === 'month' ? 'Month' : 'Week'} ${i + 1}` }))
                  .filter((p) => p.id !== 'implicit-phase')}
                scheduled={phaseEventsById}
              />
            )}
          </>
        }
        leave={entry.enrolled ? <LeaveJourneyButton planId={plan.id} journeyTitle={plan.title} /> : null}
      />
      <JourneyDock
        slug={slug}
        active="course"
        percent={tree.percent}
        aboutHref={isAuthor ? `/journeys/${slug}` : undefined}
        focusHref={playHref(slug, next?.lesson.id)}
      />
    </ShareImageProvider>
  )
}
