import type { Metadata } from 'next'
import { HOME_TZ } from '@/lib/time/home-zone'
import { Suspense } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCachedViewerProfile } from '@/lib/auth'
import { CaptureBar } from '@/components/feed/capture-bar'
import { CreateMenu } from '@/components/feed/create-menu'
import { FeedList } from '@/components/feed/feed-list'
import { LocalCornerCard } from '@/components/feed/local-corner-card'
import { HostPromptCard } from '@/components/feed/host-prompt-card'
import { ReachOutCard } from '@/components/feed/reach-out-card'
import { RomanceStrip } from '@/components/feed/romance-strip'
import { getLocalActivity } from '@/lib/feed/density'
import { StreamTemplate } from '@/components/templates/stream-template'
import { UnderlineTabs } from '@/components/ui/underline-tabs'
import { PracticePrompt } from '@/components/practice/practice-prompt'
import { PracticeInvitation } from '@/components/practice/practice-invitation'
import { FeedOnboardingGuide } from '@/components/feed/feed-onboarding-guide'
import { AvatarNudge } from '@/components/feed/avatar-nudge'
import { FeedWalkthrough } from '@/components/walkthroughs/feed-walkthrough'
import { FeedRolePromotion } from '@/components/walkthroughs/feed-role-promotion'
import { JourneyBoard } from '@/components/feed/journey-board'
import { VeraLightbox } from '@/components/onboarding/vera-lightbox'
import { buildVeraOpening, buildWelcomeSlides } from '@/lib/onboarding/vera-welcome'
import { track } from '@/lib/analytics/track'
import { getPracticesToLogToday, getPartialPracticesToday, getMemberPractices } from '@/lib/practices'
import { getCachedMemberProgress } from '@/lib/member-progress'
import { stageUnlocked } from '@/lib/unlocks'
import { getMemberPillarBalance } from '@/lib/pillars'
import { StageCelebration } from '@/components/progress/stage-celebration'
import { AmplitudeCelebration } from '@/components/progress/amplitude-celebration'
import { getAmplitudeCelebration } from '@/lib/amplitude-celebration'
import { FrequencyFeed } from '@/components/frequency/members/feed/feed-body'
import { FrequencyAnonFeed } from '@/components/frequency/members/feed/anon-feed-body'

type CommunityRole = 'member' | 'crew' | 'host' | 'guide' | 'mentor' | 'janitor'

// A signed-out visitor (and so a crawler) gets the real Feed shell on /feed with public reads (SCAN-889).
// robots.ts keeps crawlers off it, but the page itself said nothing, so a crawler that fetched it anyway
// saw an indexable 200 (SCAN-1278). It is a member's stream, never a search result.
export const metadata: Metadata = {
  title: 'Feed',
  robots: { index: false, follow: true },
}

export default async function FeedPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string; welcome?: string; v?: string }>
}) {
  const { sort: sortParam, welcome, v } = await searchParams
  const sort: 'recent' | 'relevant' | 'nearby' | 'story' | 'popular' =
    sortParam === 'recent' ? 'recent'
      : sortParam === 'nearby' ? 'nearby'
      : sortParam === 'story' ? 'story'
      : sortParam === 'popular' ? 'popular'
      : 'relevant'
  const showVeraWelcome = welcome === 'vera'
  // "Ask Vera" opens straight in chat; the post-induction welcome plays the deck.
  const veraStartInChat = v === 'chat'

  // The viewer's own row comes from the ONE React-cached read the (main) layout already made
  // for this request (ADR-1244): no second GET /auth/v1/user, no second profiles select, and the
  // geo columns ride on that select instead of a third read keyed by id. The layout has
  // already bounced a signed-in viewer with no row to /onboarding, so a null here is the
  // signed-out visitor the public feed still serves.
  const profile = await getCachedViewerProfile()

  // THE FEED AS ANONYMOUS (SCAN-889). Under Frequency a signed-out visitor reaches this page inside the
  // member shell (app/(main)/layout.tsx, lib/nav/anon-feed.ts) and reads the same Feed body with public
  // data only: public posts and public events through lib/discover's cookieless RPCs. It returns before
  // the admin client below is even created, so no read here can see a member-only row.
  if (!profile) return <FrequencyAnonFeed sort={sort} />

  const admin = createAdminClient()
  let myProfileId: string | null = null
  let myRole: CommunityRole = 'member'
  let primaryCircleId: string | null = null
  let firstName: string | null = null
  let streak = 0
  let homeLat: number | null = null
  let homeLng: number | null = null
  let feedRadiusM = 25000
  // Default true so we never flash the "add a photo" nudge before we know (ADR-421).
  let hasAvatar = true
  let veraWelcome: { slides: ReturnType<typeof buildWelcomeSlides>; opening: ReturnType<typeof buildVeraOpening> } | null = null

  if (profile) {
    myProfileId = profile.id
    myRole = (profile.community_role ?? 'member') as CommunityRole
    firstName = (profile.display_name ?? '').trim().split(/\s+/)[0] || null
    streak = (profile.current_streak as number | null) ?? 0
    hasAvatar = !!profile.avatar_url

    // Member geo (ADR-088) rides on the shared viewer row above; the primary circle is a
    // cross-table read the viewer cannot make under RLS for every circle, so it stays admin.
    homeLat = profile.home_lat ?? null
    homeLng = profile.home_lng ?? null
    feedRadiusM = profile.feed_radius_m ?? 25000
    const { data: membership } = await admin
      .from('memberships')
      .select('circle_id')
      .eq('profile_id', profile.id)
      .eq('status', 'active')
      .order('joined_at', { ascending: true })
      .limit(1)
      .maybeSingle()
    primaryCircleId = (membership?.circle_id as string) ?? null

    // PICK ONE THING FIRST (LIVE-3510, owner 2026-12-11 "implement all of this"): 13 people joined in the 14 days to
    // 2026-12-11 and none said Going to anything; every one of them landed here under Vera's slide deck, which covered
    // the "Pick one thing this week" card. A new member who has never said Going now lands on that card with nothing
    // over it. Vera is still one tap away (Ask Vera), and "Ask Vera" (?v=chat) still opens her at once.
    const firstPick = showVeraWelcome && !veraStartInChat
      ? ((await admin.from('event_rsvps').select('id', { count: 'exact', head: true }).eq('profile_id', profile.id).eq('status', 'going')).count ?? 0) === 0
      : false

    // Vera's onboarding lightbox continues from what induction already learned
    // (profiles.meta.beta), so she never opens cold. Built only when arriving
    // straight from induction (?welcome=vera), and not for a first pick (above).
    if (showVeraWelcome && !firstPick) {
      const metaRec = (profile.meta as Record<string, unknown> | null) ?? {}
      const beta = (metaRec.beta ?? {}) as {
        intent?: string | null
        interests?: string | null
        location?: { label?: string | null } | null
      }
      const ctx = {
        firstName,
        intent: beta.intent ?? null,
        interests: beta.interests ?? null,
        location: beta.location?.label ?? null,
        persona: typeof metaRec.persona === 'string' ? metaRec.persona : null,
      }
      veraWelcome = { slides: buildWelcomeSlides(ctx), opening: buildVeraOpening(ctx) }

      // Activation-funnel step 2, "Met Vera" (ADR-075). This used to be emitted by the
      // standalone /onboarding/vera page, which ADR-081 replaced with this lightbox in June
      // and then kept "as a direct-nav fallback". Nothing ever linked the fallback, so the
      // marker never fired and the funnel step read zero for its whole life — it was pointed
      // at a surface members did not reach. It is emitted HERE now, at the moment the app
      // decides to show a member Vera, which is the surface they actually meet her on.
      //
      // Server-side on purpose: the event is `clientEmittable: false` in the registry, and
      // this is a Server Component, so the seam stays honest. Keyed per profile rather than
      // per call because meeting Vera is a LIFECYCLE FACT, not a page view — re-opening
      // /feed?welcome=vera must not add a second "met Vera" row. Same reasoning as
      // `account.created` (lib/analytics/track.ts), and stricter than the page it replaces,
      // which counted every visit.
      await track('onboarding.vera_opened', {}, profile.id, {
        idempotencyKey: `onboarding.vera_opened:${profile.id}`,
      })
    }
  }

  // A post written from the HOME feed lands on the member's own wall + the public feed,
  // never their circle (owner directive 2026-06-21). The circle composer lives on the
  // circle page itself; the home box is always scoped to the member's profile (their wall)
  // and public-visible, so it also surfaces in the feed.
  const composerScopeId = myProfileId
  const composerVisibility = 'public' as const
  const hasCircle = !!primaryCircleId
  const hasHome = homeLat != null && homeLng != null
  // Names the stream region for assistive tech. This used to be a visible <SectionHeader>
  // title that simply restated whichever sort was active; the tab strip below now says it,
  // so it stays as the region's accessible name rather than a duplicated word on screen.
  const sortLabel =
    sort === 'nearby' ? 'Nearby'
      : sort === 'relevant' ? 'Resonance'
        : sort === 'popular' ? 'Most popular'
          : sort === 'story' ? 'The community’s story'
            : 'Most recent'

  // The feed's independent reads, fetched together (they were serial — a visible slice of the
  // page's latency, site audit 2026-06-18): the adopted-practices "log today" nudge (WAM); the
  // member-progress spine (one read folding activation, the daily practice streak, Journeys and
  // rank into a stage — it drives the hero and is read once for all of them, ADR-146); the
  // exactly-once Amplitude level-up banner (Rewards v2); and local-activity state + adaptive
  // radius (Resonance Feed Phase 2, ADR-416), which drives the founder-vs-location-nudge card AND
  // widens the 'nearby' radius when the area is sparse. Cached, fail-safe.
  //
  // The practice reads are BACK ON THIS PAGE's critical path (ADR-1362), because the board they
  // feed is back at the top of it. LIVE-248 moved them behind the rail's <Suspense>, which did
  // buy the page a little latency — and cost every phone the board entirely, since the rail is
  // `hidden lg:flex`. The board is what the member opens the app for; the two reads are the price.
  // Under Frequency the standing panel lists every adopted practice (logged or not), so the adoptions
  // ride in the same batch; DAWN never makes the read.
  const [practicesToLog, partialPractices, progress, amplitudeMoment, localActivity, adoptedPractices] = await Promise.all([
    myProfileId ? getPracticesToLogToday(myProfileId) : Promise.resolve([]),
    myProfileId ? getPartialPracticesToday(myProfileId) : Promise.resolve([]),
    myProfileId ? getCachedMemberProgress(myProfileId) : Promise.resolve(null),
    myProfileId ? getAmplitudeCelebration(myProfileId) : Promise.resolve(null),
    myProfileId ? getLocalActivity(myProfileId) : Promise.resolve(null),
    myProfileId ? getMemberPractices(myProfileId) : Promise.resolve([]),
  ])
  const effectiveRadiusM = localActivity?.effectiveRadiusM ?? feedRadiusM

  const onboarding = progress?.onboarding ?? null
  const practiceStreak = progress?.streakState ?? null
  const stageIndex = progress?.stage.index ?? 0

  // Pillar balance for the graduated board: only surfaced once the stage reaches its unlock
  // (lib/unlocks.ts), so fetch it only then.
  const pillarBalance = myProfileId && stageUnlocked('feed.pillar-balance', stageIndex)
    ? await getMemberPillarBalance(myProfileId)
    : undefined

  // Top enrolled journey → a slim "current step" line on the graduated board (v2; ADR-253).
  const journeyProgress = progress?.journeys ?? []
  const activeJourney = journeyProgress[0]
    ? {
        title: journeyProgress[0].title,
        href: '/crew',
        done: journeyProgress[0].phasesComplete,
        total: journeyProgress[0].phasesTotal,
        nextStepTitle: journeyProgress[0].nextLesson?.title ?? null,
      }
    : undefined

  // THE DESIGN SWITCH (ADR-1737). SITE_DESIGN is fixed at build time, so a DAWN deploy never
  // reaches this branch and renders exactly what it always has below. Under Frequency the member's
  // home is the design handoff's Feed (components/frequency/members/feed); a signed-out visitor
  // still gets the public stream below.
  if (profile && myProfileId) {
    const top = journeyProgress[0]
    const metaRec = (profile.meta as Record<string, unknown> | null) ?? {}
    const beta = (metaRec.beta ?? {}) as { location?: { label?: string | null } | null }
    const firstPractice = practicesToLog[0] as { id: string; slug?: string | null } | undefined
    const unlogged = new Set(practicesToLog.map((pr) => pr.id))
    const practices = adoptedPractices.map((pr) => ({
      id: pr.id,
      title: pr.title,
      href: `/practices/${pr.slug ?? pr.id}`,
      meta: [pr.duration_min ? `${pr.duration_min} min` : null, pr.cadence ? pr.cadence.toLowerCase() : null].filter(Boolean).join(' · '),
      done: !unlogged.has(pr.id),
    }))
    return (
      <>
        {veraWelcome && <VeraLightbox slides={veraWelcome.slides} opening={veraWelcome.opening} startInChat={veraStartInChat} />}
        {progress?.justAdvanced && progress.newlyUnlocked && (
          <StageCelebration
            stageIndex={progress.newlyUnlocked.index}
            stageLabel={progress.newlyUnlocked.label}
            tagline={progress.newlyUnlocked.tagline}
          />
        )}
        {amplitudeMoment && (
          <AmplitudeCelebration
            level={amplitudeMoment.level}
            amplitude={amplitudeMoment.amplitude}
            milestoneLabel={amplitudeMoment.milestoneLabel}
          />
        )}
        <FrequencyFeed
          profileId={myProfileId}
          firstName={firstName}
          displayName={profile.display_name ?? 'You'}
          avatarUrl={profile.avatar_url ?? null}
          role={myRole}
          sort={sort}
          home={hasHome && homeLat != null && homeLng != null ? { lat: homeLat, lng: homeLng } : null}
          radiusM={effectiveRadiusM}
          locationLabel={beta.location?.label ?? null}
          standing={{
            streak: practiceStreak?.current ?? streak,
            loggedToday: practiceStreak?.loggedToday ?? false,
            atRisk: practiceStreak?.atRisk ?? false,
            freezeTokens: practiceStreak?.freezeTokens ?? 0,
            nextMilestone: practiceStreak?.nextMilestone ?? null,
            toNext: practiceStreak?.toNext ?? 0,
            zaps: progress?.standing.seasonZaps ?? 0,
            gems: progress?.standing.lifetimeGems ?? 0,
            rank: progress?.rank.rank ?? 'ghost',
            journeysFinished: progress?.signals.journeysFinished ?? 0,
            journeysToNext: progress?.rank.toNextZaps ?? null,
            nextRankLabel: progress?.rank.nextLabel ?? null,
          }}
          onboarding={
            onboarding && !onboarding.complete
              ? onboarding.steps.map((s) => ({ key: s.key, label: s.label, blurb: s.blurb, cta: s.cta, href: s.href, done: s.done }))
              : null
          }
          journey={
            top
              ? {
                  title: top.title,
                  href: `/journeys/${top.slug}`,
                  percent: top.percent,
                  phasesComplete: top.phasesComplete,
                  phasesTotal: top.phasesTotal,
                  nextLesson: top.nextLesson ? { title: top.nextLesson.title, href: top.nextLesson.href } : null,
                  nextLessonId: top.nextLesson?.id ?? null,
                  inCohort: top.inCohort,
                }
              : null
          }
          tuneOutHref={firstPractice ? `/practices/${firstPractice.slug ?? firstPractice.id}` : '/practices'}
          practices={practices}
        />
      </>
    )
  }

  // Warm, time-aware greeting headline (the feed is "home", so it greets you).
  // Greet in the community's timezone (the beta is North County San Diego) so the
  // server's UTC clock doesn't roll the date + greeting forward late at night.
  const tz = HOME_TZ
  const hour = Number(new Date().toLocaleString('en-US', { timeZone: tz, hour: '2-digit', hour12: false }))
  const partOfDay = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const greeting = firstName ? `${partOfDay}, ${firstName}` : partOfDay
  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: tz,
  })

  return (
    <div className="max-w-2xl mx-auto w-full">
      {veraWelcome && <VeraLightbox slides={veraWelcome.slides} opening={veraWelcome.opening} startInChat={veraStartInChat} />}
      <StreamTemplate
        eyebrow={today}
        title={greeting}
        description={hasCircle ? 'What your people are up to today.' : "What's happening around you."}
        action={<CreateMenu role={myRole} />}
        // Create is compact, so it rides beside the greeting on mobile too.
        inlineAction
        // THE HEADING IS A CLOCK, so the visual suite paints it over (`data-visual-mask`,
        // ADR-1277; the row is registered as `feed-greeting` in test/e2e/surfaces.ts). `today`
        // changes at midnight Pacific and `greeting` at noon and 18:00 Pacific, and both sit on
        // the FIRST SCREEN of every /feed baseline. LIVE-308's drift appeared between 00:56Z and
        // 01:03Z, and 01:00Z is 18:00 Pacific: the greeting turning from afternoon to evening.
        // The whole heading row is masked rather than the h1 because the title block is
        // content-sized and its width follows the greeting (PageHeading.visualMask says why).
        // ⚠️ A mask cannot fix a height: at 390 wide "Good afternoon," is a few pixels wider than
        // the title block beside the Create button, so the h1 may take a third line for six hours
        // a day. If a mobile /feed baseline fails on a SIZE change between 12:00 and 18:00
        // Pacific with the desktop pair green, that is this, not a layout change.
        visualMask="feed-greeting"
      >

      {/* Hero slot. Onboarding incomplete → the persistent teal guide sits up top and
          the streak box (if any) rides below it. Complete → the guide is gone and the
          streak box graduates into the JourneyBoard, which takes the top spot, fronted
          by the stage strip (and a one-time celebration when the stage advances).

          🔴 THIS SLOT IS THE PRACTICE BOARD ON EVERY VIEWPORT, AND THAT IS THE POINT (ADR-1362).
          LIVE-248 moved it to the right rail and led this page with the community board instead.
          The rail is `hidden lg:flex`, so the move did not demote the board on a phone — it
          deleted it, and with it the one-tap Start Practice / Continue Practice button that is
          the whole timer entry point. The community board is good and it kept its code; it is a
          rail panel now (`community`, components/sidebar/community-panel.tsx), which is the
          column that can afford to be desktop-only. */}
      {onboarding && !onboarding.complete && <FeedOnboardingGuide status={onboarding} />}

      {/* Walkthroughs (Phase B): a gentle, dismissible in-feed card — pull-based, so the
          right member sees the right card next load. Never blocks the shell. */}
      {myProfileId && (
        <Suspense fallback={null}>
          <FeedWalkthrough profileId={myProfileId} />
        </Suspense>
      )}

      {/* Role-promotion tours (P1.8): the code-shipped tour assignRole queued when this
          member's trust role advanced. Same gentle card + lightbox; resolves to nothing
          when no tour is pending. Never blocks the shell. */}
      {myProfileId && (
        <Suspense fallback={null}>
          <FeedRolePromotion profileId={myProfileId} />
        </Suspense>
      )}

      {progress?.justAdvanced && progress.newlyUnlocked && (
        <StageCelebration
          stageIndex={progress.newlyUnlocked.index}
          stageLabel={progress.newlyUnlocked.label}
          tagline={progress.newlyUnlocked.tagline}
        />
      )}

      {/* Amplitude level-up — mid-tier celebration, exactly-once (Rewards v2). */}
      {amplitudeMoment && (
        <AmplitudeCelebration
          level={amplitudeMoment.level}
          amplitude={amplitudeMoment.amplitude}
          milestoneLabel={amplitudeMoment.milestoneLabel}
        />
      )}

      {onboarding?.complete
        ? <JourneyBoard
            practices={practicesToLog}
            partials={partialPractices}
            streak={practiceStreak?.current ?? streak}
            zaps={progress?.standing.seasonZaps ?? 0}
            gems={progress?.standing.lifetimeGems ?? 0}
            rank={progress?.rank.rank}
            atRisk={practiceStreak?.atRisk ?? false}
            loggedToday={practiceStreak?.loggedToday ?? false}
            freezeTokens={practiceStreak?.freezeTokens ?? 0}
            willFreezeProtect={practiceStreak?.willFreezeProtect ?? false}
            stageIndex={stageIndex}
            pillarBalance={pillarBalance}
            activeJourney={activeJourney}
          />
        : <PracticePrompt
            practices={practicesToLog}
            partials={partialPractices}
            streak={practiceStreak?.current ?? streak}
            atRisk={practiceStreak?.atRisk ?? false}
            loggedToday={practiceStreak?.loggedToday ?? false}
          />}

      <PracticeInvitation />

      {/* "Add a photo" nudge (ADR-421): a safety net for anyone who landed without an
          avatar (the localStorage-quota loss, a cross-browser magic-link, or any upload
          hiccup). Dismissible; disappears once they add a photo. */}
      {myProfileId && !hasAvatar && <AvatarNudge />}

      {/* Capture — the primary "log a moment" entry (ADR-155/156); posting is one
          mode inside it. Replaces the always-open inline composer. */}
      {composerScopeId && (
        <div className="mb-6">
          <CaptureBar
            scopeId={composerScopeId}
            visibility={composerVisibility}
            placeholder="What’s on your mind?"
            // SCAN-681: never offer Dispatch here. The home box is scoped to the member's own
            // profile (their wall), and createPost refuses an announcement whose scope is not a
            // circle, so every home-feed Dispatch was refused with the draft kept. Circle
            // announcements go through the circle page, which passes a real circle scope.
            canAnnounce={false}
          />
        </div>
      )}

      {/* Sort lens + feed.
          PATTERN: UnderlineTabs — the one tab vocabulary (DAWN readme §"The composition
          system": "UnderlineTabs …, so pill tabs do not exist"). WHY: these five sorts are
          page-level navigation between sibling views of one stream, which is exactly the
          case UnderlineTabs owns; the segmented `bg-surface-elevated p-0.5` track this
          replaces was one of four pill groups in a single feed viewport and the loudest
          reason the page read as a SaaS template. DAWN's own feed mock ships NO sort
          control, so there is no direct reference to copy — the closest DAWN-consistent
          treatment is the vocabulary DAWN already names for "switch between views of one
          thing", used here the same way /search, /library and /market already use it.
          They stay real <Link>s (UnderlineTabs renders next/link), so middle-click, "open
          in new tab" and crawlable ?sort= URLs all survive, and `activeHref` is the
          documented escape hatch for query-param tabs that pathname matching can't tell
          apart. The section keeps its accessible name — the active tab label was the old
          SectionHeader title, so rendering both would say the same word twice. */}
      <section className="mt-8" aria-label={sortLabel}>
        <div className="mb-4">
          <UnderlineTabs
            label="Sort the feed"
            activeHref={`?sort=${sort}`}
            tabs={[
              ...(hasHome ? [{ href: '?sort=nearby', label: 'Nearby' }] : []),
              { href: '?sort=relevant', label: 'Resonance' },
              { href: '?sort=recent', label: 'Most recent' },
              { href: '?sort=popular', label: 'Most popular' },
              { href: '?sort=story', label: 'Story' },
            ]}
          />
        </div>

        {sort === 'story' && (
          <p className="-mt-1 mb-4 px-1 text-meta text-muted">
            A record of what the community lived, not a scroll to consume.
          </p>
        )}

        {/* "Your corner" (Phase 2): a location nudge or a founder prompt when the area is
            empty; nothing when it's already alive. Streamed so it never blocks the feed.
            Shown on the home lenses (not the chronological Story record). */}
        {myProfileId && sort !== 'story' && (
          <div className="mb-4">
            <Suspense fallback={null}>
              <LocalCornerCard viewerProfileId={myProfileId} />
            </Suspense>
          </div>
        )}

        {/* Lone-Wolf -> Local-Host graduation prompt (Beta P2 "Wolf-to-host prompts"):
            the celebratory "you're ready to start a Circle" ask once a member reaches the
            host-ready rank, or the "a few people near you are into this" ignition. Inert
            until platform_flags.beta_host_prompts is on; dismissible + capped so it never
            nags. Streamed so it never blocks the feed. */}
        {myProfileId && sort !== 'story' && (
          <div className="mb-4">
            <Suspense fallback={null}>
              <HostPromptCard viewerProfileId={myProfileId} />
            </Suspense>
          </div>
        )}

        {/* Reach out (LIVE-663): the soonest follow-up the member set for someone in their
            contacts, so the nudge reaches people who never open the contacts page. Renders
            nothing when nothing is due. Streamed so it never blocks the feed. */}
        {myProfileId && sort !== 'story' && (
          <Suspense fallback={null}>
            <div className="mb-4 empty:hidden">
              <ReachOutCard viewerProfileId={myProfileId} />
            </div>
          </Suspense>
        )}

        {/* Romance lane (Phase 5, ADR-419): renders ONLY for members who opted into
            romance mode and have mutual opt-ins to show; invisible to everyone else. */}
        {myProfileId && sort === 'relevant' && (
          <div className="mb-4">
            <Suspense fallback={null}>
              <RomanceStrip viewerProfileId={myProfileId} />
            </Suspense>
          </div>
        )}

        {/* The feed query is the heaviest read on the page; stream it behind Suspense so the
            greeting, hero and composer paint immediately and posts fill in (PAGE-FRAMEWORK §5). */}
        <Suspense fallback={<FeedListSkeleton />}>
          <FeedList
            myProfileId={myProfileId}
            sort={sort}
            viewerRole={myRole}
            retryHref={`/feed?sort=${sort}`}
            nearby={hasHome && homeLat != null && homeLng != null ? { lat: homeLat, lng: homeLng, radiusM: effectiveRadiusM } : null}
            emptyMessage={hasCircle
              ? 'Your circle’s quiet right now. Share what’s on your mind.'
              : 'Find your people to fill this up, or share something with the community.'}
          />
        </Suspense>
      </section>
      </StreamTemplate>
    </div>
  )
}

// Lightweight placeholder while the feed query resolves — a few post-shaped pulses so the
// stream has visible structure before the real cards stream in. It carries the stream's
// `feed-stream` mask (test/e2e/surfaces.ts) for the same reason the rail's PanelSkeleton carries
// `rail-panel`: a capture that lands mid-stream paints the same box the real list would.
function FeedListSkeleton() {
  return (
    <div data-visual-mask="feed-stream" className="space-y-4" aria-hidden>
      {[0, 1, 2].map((i) => (
        <div key={i} className="rounded-card border border-border bg-surface p-4">
          <div className="mb-3 flex items-center gap-3">
            <div className="h-9 w-9 rounded-pill bg-surface-elevated animate-pulse" />
            <div className="h-3 w-32 rounded bg-surface-elevated animate-pulse" />
          </div>
          <div className="space-y-2">
            <div className="h-3 w-full rounded bg-surface-elevated animate-pulse" />
            <div className="h-3 w-4/5 rounded bg-surface-elevated animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  )
}
