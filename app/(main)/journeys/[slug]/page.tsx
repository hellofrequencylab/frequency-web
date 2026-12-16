import Link from 'next/link'
import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { Pencil, SlidersHorizontal, Tag } from 'lucide-react'
import { OpenAdminBarButton } from '@/components/admin/open-admin-bar-button'
import { ShareImageProvider } from '@/modules/qr'
import { QrShareDropdown } from '@/modules/qr'
import { getCachedViewerProfile, getCallerProfile, isPlatformStaff } from '@/lib/auth'
import { getJourneyCapabilities } from '@/lib/core/load-capabilities'
import { getJourneyView, getPlan, getPlanAuthor, listJourneyCoHostSpaces, getCompletedLessonIds, listPublicLibraryJourneys, getPlanRemixMode, getRemixCredit, countPublicRemixes } from '@/lib/journey-plans'
import { listJourneyGuides } from '@/lib/journeys/guides'
import { getSpaceById, loadRootSpaceId } from '@/lib/spaces/store'
import { cadenceUnit } from '@/lib/journeys/schedule'
import { JourneyBody } from '@/components/frequency/members/journey/journey-body'
import { listFriendsOnJourney } from '@/lib/journeys/friends-on-journey'
import { buildJourneyTree } from '@/lib/journeys/tree'
import { JourneyDock } from '@/components/journey/nav/journey-dock'
import { readJourneyOutcomes } from '@/lib/journeys/outcomes'
import { readJourneyGuarantee } from '@/lib/journeys/guarantee'
import { JourneyGuaranteeBlock } from '@/components/journey/guarantee-block'
import { journeyRefundLine } from '@/lib/journeys/refund-plan'
import { journeyV3Enabled } from '@/lib/journeys/v3'
import { asWebRole } from '@/lib/core/roles'
import { AboutBody } from '@/components/journey/v3/about-body'
import { readJourneyFaq, type JourneyFaqItem } from '@/lib/journeys/faq'
import { normalizeJourneyMeeting, touchpointIsEmpty } from '@/lib/journeys/meeting'
import { HOUSE_SPACE_SLUG, isCourse } from '@/lib/courses/tracks'
import { BOC_JOURNEY_SLUG, BOC_REFUND_LINE } from '@/lib/courses/boc-offer'
import { adoptPlanAction, forkPlanAction } from '../actions'
import { getJourneyOffer, seatLine, isSoldOut, productIdsForJourneyPlan } from '@/lib/journeys/paid'
import { keepInTouchAsk } from '@/lib/crm/lead-capture'
import { checkJourneyTier } from '@/lib/journeys/tier-gate'
import { BuyButton } from '../../marketplace/buy-button'
import { getProductReviews, getMyProductReview, hasPurchasedProduct } from '@/lib/commerce/reviews'
import { ProductReviews } from '@/components/marketplace/product-reviews'
import { getListingComments } from '@/lib/marketplace/listing-comments'
import { ListingQna } from '@/components/marketplace/listing-qna'
import type { ListingComment } from '@/lib/marketplace/listing-comments'
import { itemsToBlocks, OutcomesBlock, InstructorBlock, JourneyFaq, AtAGlanceCard, EnrollCta, journeyFacts } from '@/components/journey/discovery-widgets'
import { OG_SITE } from '@/lib/site'
import { QuestSponsorRewards } from '@/components/quest/quest-sponsor-rewards'
import { TEAM_ONBOARDING_CATEGORY } from '@/lib/team/onboarding/contract'
// The rebuilt Journey parts and the quiet shell on Journey views (JOURNEY_V3).
import '@/app/themes/active/members-journey'

export const dynamic = 'force-dynamic'


// The one Journey sales page (ADR-1404). Drafts open in the editor. Published Journeys stay
// here as the pitch and the till. Enrolled learners (not the author) go to /learn, which is
// the course. Voice is v2 (Run / Phase / enroll), no em dashes.


// Per-Journey metadata — a real title, summary, and share card for the tab, history, and any
// shared link (and ready for a public Journey route). Private plans stay generic.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const loaded = await getPlan(slug)
  // No ` · Frequency` suffix: the root layout's `title.template` appends it (app/layout.tsx).
  if (!loaded || loaded.plan.visibility === 'private') return { title: 'Journey' }
  const { plan } = loaded
  const title = plan.title
  const description =
    plan.summary ?? 'A guided set of phases to move through, on your own or with your Circle.'
  return {
    title,
    description,
    // This app-shell page twins the canonical /discover/journeys/<slug>; point the canonical
    // there so ranking signals consolidate on the discover surface rather than compete with it.
    alternates: { canonical: `/discover/journeys/${slug}` },
    openGraph: {
      ...OG_SITE,
      title: plan.title,
      description,
      type: 'article',
      ...(plan.cover_image ? { images: [{ url: plan.cover_image }] } : {}),
    },
    twitter: {
      card: plan.cover_image ? 'summary_large_image' : 'summary',
      title: plan.title,
      description,
    },
  }
}

export default async function JourneyPlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ preview?: string }>
}) {
  const { slug } = await params
  const { preview } = await searchParams
  const caller = await getCallerProfile()
  const profileId = caller?.id ?? null

  // Single data load for the read-only page (the contract).
  const view = await getJourneyView(profileId, slug)
  if (!view) notFound()
  const { plan, items, adopted } = view

  const isAuthor = !!profileId && plan.author_id === profileId
  // TEAM ONBOARDING (LIVE-4052): a track is a private Journey with no sales page, and its to-dos and links
  // point here. Send the teammate to the track itself; the player keeps the same door (enrolled, author or
  // manager), so nobody else gets in.
  if (!isAuthor && plan.category === TEAM_ONBOARDING_CATEGORY) redirect(`/journeys/${plan.slug}/play`)
  if (!isAuthor && plan.visibility === 'private') notFound()

  // ── AUTHOR. A DRAFT still opens in the editor. A published Journey stays on this page: it is
  //    the sales page (ADR-1404). Sending the author to /learn hid the till from the only person
  //    who can set a price, and made the course look like the public face of the offer.
  if (isAuthor && !preview && plan.visibility === 'private') {
    redirect(`/journeys/${plan.slug}/edit`)
  }

  // Co-host Spaces (journey_plan_space_shares, accepted only): a credit line, never edit access.
  const [author, coHosts, guides, hostSpace, rootSpaceId] = await Promise.all([
    getPlanAuthor(plan.author_id),
    listJourneyCoHostSpaces(plan.id, plan.space_id),
    listJourneyGuides(plan.id),
    plan.space_id ? getSpaceById(plan.space_id) : Promise.resolve(null),
    loadRootSpaceId(),
  ])
  // HOST and GUIDES (owner 2026-11-17): the home Space hosts; its named guides lead. With no guides the
  // Space is the guide, and a member's own Journey (root sentinel, no host) falls back to its author.
  const host =
    hostSpace && hostSpace.id !== rootSpaceId
      ? { slug: hostSpace.slug, name: hostSpace.brandName ?? hostSpace.name, logoUrl: hostSpace.brandLogoUrl ?? null }
      : null
  const leads =
    guides.length > 0
      ? guides.map((g) => ({ href: `/people/${g.handle}`, name: g.displayName, avatarUrl: g.avatarUrl, sub: `@${g.handle}` }))
      : host
        ? [{ href: `/spaces/${host.slug}`, name: host.name, avatarUrl: host.logoUrl, sub: 'Hosts and guides this Journey.' }]
        : []

  // ACTIVE → the lesson player. An enrolled learner goes to /learn. An author stays on the pitch
  // so they can sell; they reach the course with Continue. `?preview=1` keeps an enrolled member
  // on the sales page when they asked to see it.
  if (adopted && !preview && !isAuthor) redirect(`/journeys/${plan.slug}/learn`)

  // Derive the at-a-glance facts ONCE; the header chips, the path accordion, and the rail
  // "what's included" list all read from this (so the numbers can never drift).
  const facts = journeyFacts(items)
  const canStart = facts.lessonCount > 0

  // The Journey dock (About · Course · Focus · Library) is for someone who is IN this Journey: an
  // enrolled member reading the pitch again, or its author. A visitor gets the sales page alone.
  const docked = adopted || isAuthor

  // The standardized admin rail trigger, mirroring /learn (:183) so the scoped Journey rail is reachable
  // from the detail/root page too, not only the player. journey.editSettings resolves to the author,
  // platform staff, or a parent-scope manager (getJourneyCapabilities) — every module re-gates
  // server-side, so this is UX, never the authority. PageAdminBar suppresses its own generic cog on
  // /journeys/<slug> (isEntityDetail), so this is the single trigger here.
  const journeyCaps = await getJourneyCapabilities(plan.id)
  const canManageJourney = journeyCaps.has('journey.editSettings')

  // The sellable face of this Journey, when it has one (ADR-1397). Free Journeys read null and the
  // enrol control is exactly what it has always been.
  const rawOffer = await getJourneyOffer(plan.id)
  const lineageIds = await productIdsForJourneyPlan(plan.id)
  const reviewProductId = rawOffer?.productId ?? lineageIds[0] ?? null
  const [reviews, myReview, comments, operator, purchased] = reviewProductId
    ? await Promise.all([
        getProductReviews(reviewProductId),
        getMyProductReview(reviewProductId, profileId),
        getListingComments('product', reviewProductId),
        isPlatformStaff(),
        profileId ? hasPurchasedProduct(profileId, reviewProductId) : Promise.resolve(false),
      ])
    : [null, null, [] as ListingComment[], false, false]
  const offer = rawOffer
    ? {
        productId: rawOffer.productId,
        priceLabel: new Intl.NumberFormat('en-US', {
          style: 'currency',
          currency: (rawOffer.currency || 'usd').toUpperCase(),
          maximumFractionDigits: rawOffer.priceCents % 100 === 0 ? 0 : 2,
        }).format(rawOffer.priceCents / 100),
        seatLine: seatLine(rawOffer),
        soldOut: isSoldOut(rawOffer),
      }
    : null

  // ── THE TILL, ON THE PAGE THAT PITCHES (ADR-1400) ───────────────────────────────────────────────
  // This used to be a <Link> to `/market/<id>`: the member read the story, the curriculum and the
  // guide, pressed "Get access", and was navigated to a DIFFERENT page with a different header and
  // a second copy of the same body before they could see a card field. The card fields now open
  // under the button they pressed. Same `BuyButton`, same `createCommerceCheckout`, same embedded
  // panel -- only the mounting point moved, so there is still exactly one checkout.
  //
  // LIVE-220: proxy.ts stamps `/journeys/<slug>` as a discovery view. Checkout reads that
  // cookie, so this page must not pass a client entryPoint. classifyOrderSource still runs
  // the self-scan and the ADR-913 relationship check ABOVE the stamp, so an existing
  // follower or member is still 0%.
  const tierCheck = await checkJourneyTier(plan.id, profileId, { isOwner: isAuthor || canManageJourney })
  const tierGate = tierCheck.ok ? null : { reason: tierCheck.error, href: tierCheck.href }

  // LIVE-2590: a Space's FREE Journey asks one question at the start button, "Let this Space keep in
  // touch?". Never on a sold or membership-gated Journey, never to its author, and never when the
  // person already answered that Space (keepInTouchAsk reads their contact there).
  const keepInTouch =
    host && !offer && !tierGate && !adopted && !isAuthor && profileId
      ? await keepInTouchAsk(plan.space_id, profileId)
      : null

  const buyControl = offer && !tierGate ? (
    <BuyButton
      productId={offer.productId}
      label={`Get access · ${offer.priceLabel}`}
      priceLabel={offer.priceLabel}
      doneTitle="You are in."
      doneBody={`You are enrolled in ${plan.title}. A receipt is on its way to your email.`}
      doneHref={`/journeys/${plan.slug}/learn`}
    />
  ) : null


  // The standardized `header` element (ADR-793), identity layout: the cover + Journey icon + title +
  // one-line summary overlaid immersively (the "liked" Business-page look), instead of the old plain
  // image band with the title stranded below it. The interactive meta (badges, author/streak/path links,
  // stat chips, enroll/manage) stays in the light `band` under the hero, so those controls keep their
  // normal styling and contrast. Layout + height resolve from the header element's master config
  // (/admin/elements), defaulting to identity/standard, so an operator can retune it without a deploy.
  // The author's header choices (journey_plans cover_focus, header_overlay_style/color, logo_image) ride
  // into JourneyBody's cover (LIVE-2365). Only none/shadow/fade and a strict hex color are honored.
  const completed = docked && profileId ? [...(await getCompletedLessonIds(profileId, plan.id))] : []
  const tree = buildJourneyTree(itemsToBlocks(items), completed)
  // OPEN SOURCE REMIXING (owner 2026-12-01): the Remix button shows only when this Journey is open to
  // remix (lib/journeys/remix-policy.ts), and a remix carries a credit line back to its original.
  const [publicJourneys, friends, remixMode, remixCredit, remixCount] = await Promise.all([
    listPublicLibraryJourneys(),
    profileId ? listFriendsOnJourney(profileId, plan.id) : Promise.resolve([]),
    plan.visibility === 'public' && profileId ? getPlanRemixMode(plan) : Promise.resolve('off' as const),
    getRemixCredit(plan.fork_of),
    plan.visibility === 'public' ? countPublicRemixes(plan.id) : Promise.resolve(0),
  ])
  const more = publicJourneys
    .filter((j) => j.id !== plan.id)
    .slice(0, 3)
    .map((j) => ({ slug: j.slug, title: j.title, coverImage: j.cover_image, adoptCount: j.adopt_count }))
  const fqActions = (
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
          label={offer ? `${offer.priceLabel}${offer.seatLine ? ` · ${offer.seatLine}` : ''}` : 'Set a price'}
          icon={<Tag className="h-4 w-4" />}
          className="btn sm"
        />
      )}
      <QrShareDropdown manager={canManageJourney} className="btn sm" />
    </>
  )
  const credits =
    host || author || coHosts.length > 0 || remixCredit || remixCount > 0 ? (
      <span className="stack mc-gap-6">
        {host ? (
          <Link className="t2" href={`/spaces/${host.slug}`}>
            Hosted by {host.name}
          </Link>
        ) : (
          author && (
            <Link className="t2" href={`/people/${author.handle}`}>
              By {author.displayName}
            </Link>
          )
        )}
        {guides.length > 0 && (
          <span className="t2">
            Guided by{' '}
            {guides.map((g, i) => (
              <span key={g.handle}>
                {i > 0 ? (i === guides.length - 1 ? ' and ' : ', ') : ''}
                <Link href={`/people/${g.handle}`}>{g.displayName}</Link>
              </span>
            ))}
          </span>
        )}
        {coHosts.map((s) => (
          <Link key={s.id} className="t2" href={`/spaces/${s.slug}`}>
            Co-hosted with {s.name}
          </Link>
        ))}
        {remixCredit && (
          <span className="t2">
            {remixCredit.source ? (
              <>
                Remixed from <Link href={`/journeys/${remixCredit.source.slug}`}>{remixCredit.source.title}</Link>
                {remixCredit.source.author && (
                  <>
                    {' '}by <Link href={`/people/${remixCredit.source.author.handle}`}>{remixCredit.source.author.displayName}</Link>
                  </>
                )}
              </>
            ) : (
              'A remix of another Journey'
            )}
          </span>
        )}
        {remixCount > 0 && (
          <span className="t2">
            Remixed {remixCount} {remixCount === 1 ? 'time' : 'times'} by the community
          </span>
        )}
      </span>
    ) : null
  const refundLine = journeyRefundLine({
    guarantee: readJourneyGuarantee(plan.page_config),
    sold: !!rawOffer,
    meeting: plan.meeting,
    houseLine: plan.slug === BOC_JOURNEY_SLUG ? BOC_REFUND_LINE : null,
  })

  // THE REBUILT ABOUT PAGE (JRN-050): staff always, members once JOURNEY_V3 is on (lib/journeys/v3.ts).
  // The story on the left, ONE price card on the right with the page's own till, no progress marks, and
  // Course | About tabs for someone already on the Journey. Everything after this block is the switch-off view.
  const viewer = await getCachedViewerProfile()
  if (journeyV3Enabled(asWebRole(viewer?.web_role))) {
    const unit = cadenceUnit(plan.drip_interval_days ?? 7)
    const weeks = facts.phaseCount
    const unitName = unit === 'month' ? 'month' : 'week'
    const stepLine: Record<string, string> = {}
    for (const p of facts.phases) {
      const n = facts.lessonsPerPhase.get(p.id) ?? 0
      const min = facts.phaseMinutes.get(p.id) ?? null
      stepLine[p.id] = [n > 0 ? `${n} ${n === 1 ? 'step' : 'steps'}` : null, min ? `${min} min` : null].filter(Boolean).join(' · ')
    }
    const meeting = normalizeJourneyMeeting(plan.meeting)
    const meetsLive = !touchpointIsEmpty(meeting) || (!!meeting.gathering && !touchpointIsEmpty(meeting.gathering))
    const includes = [
      facts.lessonCount > 0 ? `${facts.lessonCount} ${facts.lessonCount === 1 ? 'step' : 'steps'}${facts.totalMinutes ? `, about ${facts.totalMinutes} minutes in all` : ''}` : null,
      meetsLive ? (meeting.schedule ? `Meets live: ${meeting.schedule}${meeting.timezone ? ` ${meeting.timezone}` : ''}` : 'Live meetups along the way') : null,
      plan.certificate_enabled ? 'A certificate when you finish' : null,
    ].filter((l): l is string => !!l)
    const authoredFaq = readJourneyFaq(plan.page_config)
    const faq: JourneyFaqItem[] = authoredFaq.length > 0
      ? authoredFaq
      : [
          {
            q: 'Do I have to do the steps in order?',
            a: plan.sequential
              ? 'Yes. This Journey goes in order: each step opens once the one before it is done.'
              : 'No. Do them in any order. The count on the Course page shows what is left.',
          },
          ...(weeks > 1 && (plan.drip_interval_days ?? 7) > 0 && !plan.ongoing
            ? [{ q: `When does each ${unitName} open?`, a: `One ${unitName} at a time, from the day you start. Once a ${unitName} opens it stays open.` }]
            : []),
          ...(plan.certificate_enabled
            ? [{ q: 'Do I get a certificate?', a: 'Yes. Finish every step and you are Certified, with a page you can share.' }]
            : []),
          ...(refundLine ? [{ q: 'Can I get my money back?', a: refundLine }] : []),
        ]
    const frequencyCourse = isCourse({ ...plan, category: plan.category ?? null }, hostSpace?.slug === HOUSE_SPACE_SLUG ? hostSpace.id : null)
    // The one till, handed in as props: only one branch of this page ever renders (journey-sale-wiring.test.ts).
    const till = { offer, buyControl, tierGate, keepInTouch }
    const enrollControl = (
      <EnrollCta
        planId={plan.id}
        slug={plan.slug}
        enrolled={adopted}
        canStart={canStart}
        isAuthor={isAuthor}
        enrollAction={adoptPlanAction}
        forkAction={remixMode !== 'off' && !isAuthor ? forkPlanAction : undefined}
        {...till}
      />
    )
    return (
      <ShareImageProvider imageUrl={plan.cover_image ?? null}>
        <AboutBody
          slug={plan.slug}
          title={plan.title}
          summary={plan.summary ?? null}
          eyebrow={frequencyCourse ? 'Creator Lab · Core course' : 'The Quest · Journey'}
          coverImage={plan.cover_image ?? null}
          coverFocus={plan.cover_focus ?? null}
          tree={tree}
          unit={unit}
          stepLine={stepLine}
          price={offer?.priceLabel ?? 'Free'}
          metaLine={[weeks > 0 ? `On your own time · ${weeks} ${unitName}${weeks === 1 ? '' : 's'}` : 'On your own time', offer?.seatLine].filter(Boolean).join(' · ')}
          action={enrollControl}
          enrolled={adopted && !isAuthor}
          includes={includes}
          refundLine={refundLine}
          leads={leads.map((l) => ({ href: l.href, name: l.name, sub: l.sub, avatarUrl: l.avatarUrl ?? null }))}
          outcomes={readJourneyOutcomes(plan.page_config)}
          reviewProps={
            reviewProductId && reviews
              ? {
                  productId: reviewProductId,
                  productTitle: plan.title,
                  reviews,
                  myReview,
                  signedIn: !!profileId,
                  canReview: !!profileId && !!rawOffer && !canManageJourney && purchased,
                  canModerate: operator,
                }
              : null
          }
          faq={faq}
          qna={
            reviewProductId ? (
              <ListingQna
                targetKind="product"
                targetId={reviewProductId}
                revalidatePath={`/journeys/${plan.slug}`}
                comments={comments}
                canPost={!!profileId}
                canModerate={canManageJourney || operator}
                myProfileId={profileId}
                isOwner={canManageJourney}
              />
            ) : null
          }
          credits={credits}
          manage={canManageJourney ? fqActions : null}
          notice={
            isAuthor && preview ? (
              <div className="jy-note">
                <span className="grow">Preview. How others see your Journey.</span>
                <Link className="btn" href={`/journeys/${plan.slug}/edit`}>
                  <Pencil className="h-3.5 w-3.5" /> Back to editing
                </Link>
              </div>
            ) : null
          }
          showTabs={docked}
        />
      </ShareImageProvider>
    )
  }

  return (
    <>
      <ShareImageProvider imageUrl={plan.cover_image ?? null}>
        <JourneyBody
          plan={{ slug: plan.slug, title: plan.title, summary: plan.summary, adoptCount: plan.adopt_count, coverImage: plan.cover_image, coverFocus: plan.cover_focus, overlayStyle: plan.header_overlay_style, overlayColor: plan.header_overlay_color, logoImage: plan.logo_image }}
          tree={tree}
          unit={cadenceUnit(plan.drip_interval_days ?? 7)}
          tracked={docked}
          inside={adopted || isAuthor}
          offerLabel={offer?.priceLabel ?? null}
          credits={credits}
          actions={fqActions}
          notice={
            isAuthor && preview ? (
              <div className="mc-note">
                <span className="t2">Preview. How others see your Journey.</span>
                <Link className="btn sm" href={`/journeys/${plan.slug}/edit`}>
                  <Pencil className="h-3.5 w-3.5" /> Back to editing
                </Link>
              </div>
            ) : null
          }
          enrol={
            <>
              <AtAGlanceCard
                plan={plan}
                slug={plan.slug}
                facts={facts}
                enrolled={adopted}
                canStart={canStart}
                isAuthor={isAuthor}
                progress={null}
                enrollAction={adoptPlanAction}
                forkAction={remixMode !== 'off' && !isAuthor ? forkPlanAction : undefined}
                offer={offer}
                buyControl={buyControl}
                tierGate={tierGate}
                keepInTouch={keepInTouch}
              />
              {plan.official && plan.quest_id && <QuestSponsorRewards questId={plan.quest_id} profileId={profileId} />}
            </>
          }
          details={
            <>
              <OutcomesBlock outcomes={readJourneyOutcomes(plan.page_config)} />
              <InstructorBlock author={author} leads={leads} />
              {reviewProductId && reviews && (
                <ProductReviews
                  productId={reviewProductId}
                  productTitle={plan.title}
                  reviews={reviews}
                  myReview={myReview}
                  signedIn={!!profileId}
                  canReview={!!profileId && !!rawOffer && !canManageJourney && purchased}
                  canModerate={operator}
                />
              )}
              <JourneyFaq plan={plan} />
              {reviewProductId && (
                <ListingQna
                  targetKind="product"
                  targetId={reviewProductId}
                  revalidatePath={`/journeys/${plan.slug}`}
                  comments={comments}
                  canPost={!!profileId}
                  canModerate={canManageJourney || operator}
                  myProfileId={profileId}
                  isOwner={canManageJourney}
                />
              )}
              <JourneyGuaranteeBlock guarantee={refundLine} />
            </>
          }
          more={more}
          friends={friends}
        />
      </ShareImageProvider>
      {docked && (
        <JourneyDock slug={plan.slug} active="about" percent={tree.percent} aboutHref={isAuthor ? `/journeys/${plan.slug}` : undefined} />
      )}
    </>
  )
}
