import '@/app/themes/active/members-a'
import { Suspense } from 'react'
import { createClient } from '@/lib/supabase/server'
import { loadHomeEvents, loadNeedsYou, loadZapBreakdown, type HomeEvents } from '@/lib/feed/frequency-home'
import { SEASON_RANKS, RANK_LABELS, type SeasonRank } from '@/lib/season-ranks'
import { feedGreetingTime } from '@/lib/feed/greeting-time'
import { distanceLabel } from '@/lib/feed/home-rank'
import type { CommunityRole } from '@/lib/community-roles'
import { Standing, type StandingPractice } from './standing'
import { loadPracticeWeek } from '@/lib/feed/practice-week-data'
import { FeedPlanner } from './planner'
import { feedWhyShown } from '@/lib/feed/why-pref'
import { FeedComposer, GetStarted, NeedsYou, CaughtUpButton, type GsStep } from './islands'
import { ExploreSection } from './explore'
import { FeedStream, type FeedSort, type JourneyRun } from './posts'
import { FrequencyPhonePanels } from '../shell/right-rail'
import { loadPostPublishList } from '@/lib/launch/get-started-io'
import { LaunchGetStartedBox } from '@/components/launch/launch-get-started'
import { optionalGameStats } from '@/components/sidebar/optional-game-stats'
import { saidYes } from '@/lib/events/event-answer'
import { browsableAreas } from '@/lib/marketplace/visibility'

// THE FREQUENCY MEMBER FEED (design_handoff/frequency/templates/members/README.md, the centre
// column). THE WEEK'S PLAN, NOT A STREAM (owner 2026-12-09, feed rethink): greeting, the daily check-in
// (full on the first visit of the day, one small line once done), one ranked pick, three near you, your
// people's plans when there are any, Needs you when something needs you, the posts, the composer, and the
// hard stop. No search box, shortcut tiles or sort tabs: the left rail and /search already do those. The shell lane owns the
// header, rails, footer and the [data-kit="members"] root; this is the body only.
//
// Server Component. The slow reads (ranked events, the queue, the stream) stream behind their
// own <Suspense>, so the greeting and standing paint first (PAGE-FRAMEWORK §5).

interface FrequencyFeedProps {
  welcomeInterests?: string[]
  profileId: string
  firstName: string | null
  displayName: string
  avatarUrl: string | null
  role: CommunityRole
  sort: FeedSort
  home: { lat: number; lng: number } | null
  radiusM: number
  locationLabel: string | null
  standing: {
    streak: number
    loggedToday: boolean
    atRisk: boolean
    freezeTokens: number
    nextMilestone: { day: number; label: string } | null
    toNext: number
    zaps: number
    gems: number
    rank: SeasonRank
    journeysFinished: number
    journeysToNext: number | null
    nextRankLabel: string | null
  }
  onboarding: GsStep[] | null
  journey: (JourneyRun & { nextLessonId: string | null }) | null
  tuneOutHref: string
  /** Every adopted practice, with whether it is logged on the member's today (Standing). */
  practices: StandingPractice[]
}

export async function FrequencyFeed(p: FrequencyFeedProps) {
  // The viewer's own active Circles: their own membership rows, so the session client reads them under RLS.
  const supabase = await createClient()
  // The composer's Listing door follows the Classifieds switch (operators still see a parked area).
  const showListingP = browsableAreas().then((a) => a.includes('market')).catch(() => false)
  const now = new Date()
  const [{ data: memberships }, zapRows, practiceWeek, timezone] = await Promise.all([
    supabase
      .from('memberships')
      .select('circle_id, circles!circle_id ( id, name )')
      .eq('profile_id', p.profileId)
      .eq('status', 'active'),
    loadZapBreakdown(p.profileId),
    loadPracticeWeek(p.profileId, now).catch(() => null),
    supabase.from('profiles').select('home_timezone').eq('id', p.profileId).maybeSingle(),
  ])
  const circles = ((memberships ?? []) as unknown as { circles: { id: string; name: string } | null }[])
    .map((m) => m.circles)
    .filter((c): c is { id: string; name: string } => !!c)

  // Started once, read by the greeting's live count and the planner, so the events are fetched once.
  const eventsP = loadHomeEvents({ profileId: p.profileId, home: p.home, circles })
  const nextLesson = p.journey?.nextLesson && p.journey.nextLessonId
    ? { id: p.journey.nextLessonId, title: p.journey.nextLesson.title, href: p.journey.nextLesson.href, journey: p.journey.title }
    : null

  const { hello, dateLine, clock } = feedGreetingTime(now, timezone.data?.home_timezone)
  const rankOrder = SEASON_RANKS.find((r) => r.rank === p.standing.rank)?.order ?? 1
  const sort = p.sort === 'nearby' && !p.home ? 'relevant' : p.sort
  const nearby = p.home ? { ...p.home, radiusM: p.radiusM } : null
  const showListing = await showListingP

  return (
    <div className="fa-col">
      <div className="fa-greet" data-visual-mask="feed-greeting">
        <div className="fa-greet-txt">
          <span className="meta">{[dateLine, clock, p.locationLabel].filter(Boolean).join(' · ')}</span>
          <h1 className="h1">
            {p.firstName ? (
              <>
                {hello}, <em>{p.firstName}.</em>
              </>
            ) : (
              `${hello}.`
            )}
          </h1>
          <Suspense fallback={<span className="fa-ctx">&nbsp;</span>}>
            <ContextLine eventsP={eventsP} />
          </Suspense>
        </div>
      </div>

      {/* THE DAILY CHECK-IN (owner 2026-12-09): the streak box opens in full on the first visit of the day and
          folds to one small line once today's practice is logged (standing.tsx). It sits right under the greeting. */}
      <div className="fa-standing">
        <Standing
          streak={p.standing.streak}
          loggedToday={p.standing.loggedToday}
          atRisk={p.standing.atRisk}
          freezeTokens={p.standing.freezeTokens}
          nextMilestone={p.standing.nextMilestone}
          toNext={p.standing.toNext}
          zaps={p.standing.zaps}
          gems={p.standing.gems}
          rankLabel={RANK_LABELS[p.standing.rank]}
          ranks={SEASON_RANKS.map((r) => ({ label: r.label, reached: r.order <= rankOrder }))}
          journeysFinished={p.standing.journeysFinished}
          nextRankLabel={p.standing.nextRankLabel}
          journeysToNext={p.standing.journeysToNext}
          zapRows={zapRows}
          tuneOutHref={p.tuneOutHref}
          practiceWeek={practiceWeek}
          practices={p.practices}
        />
      </div>

      {/* FIRST WEEK (LIVE-3270): a member who has never said Going gets one small choice before anything
          else, "Pick one thing this week". 2 of 28 new members RSVPed in the 45 days to 2026-12-08 while the
          same hero sat under the stats box and shortcuts. Once they say Going once, the Feed is the usual one. */}
      <Suspense fallback={null}>
        <PlannerSection eventsP={eventsP} hasHome={!!p.home} profileId={p.profileId} place="first" />
      </Suspense>

      {/* Get started leads the right rail (README §3.1). The Feed's inline copy (.fqm-gs-inline) is
          hidden by members-shell.css at every width: the owner ruled no checklist in the Feed on a
          phone (2026-11-19). It still renders so the rail and the Feed read the one list; the
          rail's other panels follow Up next (FrequencyPhonePanels). */}
      <Suspense fallback={null}>
        <GetStartedInline profileId={p.profileId} steps={p.onboarding} />
      </Suspense>

      <Suspense fallback={<section className="fa-hero" aria-busy="true"><div className="fa-hero-body"><span className="k">Up next for you</span></div></section>}>
        <PlannerSection eventsP={eventsP} hasHome={!!p.home} profileId={p.profileId} place="usual" />
      </Suspense>

      {/* The right rail's panels, on a phone only (hidden at 768px and up). loadGameStats is the
          layout's request-cached read, so this is the same promise's data, not a second query. */}
      <FrequencyPhonePanels profileId={p.profileId} stats={optionalGameStats(p.profileId)} />

      <Suspense fallback={null}>
        <NeedsSection profileId={p.profileId} nextLesson={nextLesson} />
      </Suspense>

      {/* A member with few Circles gets the way in right under Needs you; everyone else gets it at the end. */}
      {circles.length < 3 && (
        <Suspense fallback={null}>
          <ExploreSection mine={circles.map((c) => c.id)} home={p.home} welcomeInterests={p.welcomeInterests} lead="Find your people" />
        </Suspense>
      )}

      <Suspense fallback={<div className="fa-post" aria-busy="true"><span className="t2">Loading your people’s posts</span></div>}>
        <FeedStream
          myProfileId={p.profileId}
          viewerRole={p.role}
          sort={sort}
          nearby={nearby}
          circleIds={circles.map((c) => c.id)}
          journey={p.journey}
        />
      </Suspense>

      {/* The composer sits under the posts, as an invite to add to them, not as the Feed's first ask. */}
      <FeedComposer scopeId={p.profileId} avatarUrl={p.avatarUrl} name={p.displayName} practiceHref={p.tuneOutHref} showListing={showListing} />

      <Suspense fallback={null}>
        <CaughtUp eventsP={eventsP} />
      </Suspense>

      {circles.length >= 3 && (
        <Suspense fallback={null}>
          <ExploreSection mine={circles.map((c) => c.id)} home={p.home} welcomeInterests={p.welcomeInterests} lead="Keep exploring" />
        </Suspense>
      )}
    </div>
  )
}

async function ContextLine({ eventsP }: { eventsP: Promise<HomeEvents> }) {
  const { ranked } = await eventsP
  const live = ranked.filter((e) => e.slot === 'now').length
  const tonight = ranked.filter((e) => e.slot === 'tonight').length
  const line =
    live > 0
      ? `${live === 1 ? 'One thing is' : `${live} things are`} on near you right now.`
      : tonight > 0
        ? `Nothing on this minute. ${tonight === 1 ? 'One thing' : `${tonight} things`} later today.`
        : 'A quiet day near you so far.'
  return <span className="fa-ctx">{line}</span>
}

// Below 768px the rail is hidden, so the Feed repeats Get started inline. After Publish it is the launch
// overview's own list (one list), otherwise the member's plain checklist.
async function GetStartedInline({ profileId, steps }: { profileId: string; steps: GsStep[] | null }) {
  const published = await loadPostPublishList(profileId)
  if (published) return <LaunchGetStartedBox sections={published} className="fqm-gs-inline" />
  return steps ? <GetStarted steps={steps} className="fqm-gs-inline" /> : null
}

// The planner renders once: at the top for a first-week member (place "first"), in its usual spot for
// everyone else (place "usual"). Both slots read the one events promise, so nothing is fetched twice.
async function PlannerSection({
  eventsP,
  hasHome,
  profileId,
  place,
}: {
  eventsP: Promise<HomeEvents>
  hasHome: boolean
  profileId: string
  place: 'first' | 'usual'
}) {
  const [{ ranked, plans, doorZaps, hasGoing }, showWhy] = await Promise.all([eventsP, feedWhyShown(profileId)])
  const firstWeek = !hasGoing
  if ((place === 'first') !== firstWeek) return null
  return <FeedPlanner events={ranked} plans={plans} doorZaps={doorZaps} hasHome={hasHome} showWhy={showWhy} firstWeek={firstWeek} />
}

async function NeedsSection({ profileId, nextLesson }: { profileId: string; nextLesson: Parameters<typeof loadNeedsYou>[0]['nextLesson'] }) {
  const items = await loadNeedsYou({ profileId, nextLesson })
  // No empty boxes (feed rethink 2026-12-09): with nothing waiting on the member, Needs you does not render.
  if (items.length === 0) return null
  return <NeedsYou items={items} />
}

async function CaughtUp({ eventsP }: { eventsP: Promise<HomeEvents> }) {
  const { ranked } = await eventsP
  const alt = ranked.find((e) => (e.slot === 'now' || e.slot === 'tonight') && !saidYes(e.myStatus))
  const dist = alt ? distanceLabel(alt.distanceMi) : null
  const where = alt ? `${alt.live ? 'still on' : `on ${alt.when.toLowerCase()}`}${dist ? `, ${dist} away` : ''}` : null
  return (
    <div className="soft fa-end">
      <span className="fq-breathe" aria-hidden />
      <b>You’re caught up.</b>
      <p>
        That’s everything in your feed right now.
        {alt && where ? ` ${alt.title} is ${where}.` : ''}
      </p>
      <CaughtUpButton />
    </div>
  )
}
