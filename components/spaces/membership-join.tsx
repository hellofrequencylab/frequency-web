import Link from 'next/link'
import { BadgeCheck, Users } from 'lucide-react'
import {
  listMembershipTiers,
  getMyMembership,
  countActiveMembersByTier,
} from '@/lib/spaces/memberships'
import { offeredMembershipIds, takenPlaces } from '@/lib/spaces/membership-places'
import { listMembershipIncludedEvents, includedEventCoversTier } from '@/lib/events/membership-included'
import { billingLive } from '@/lib/pricing/settings'
import { getMyProfileId } from '@/lib/auth'
import { viewerManagesSpace } from '@/lib/spaces/operator'
import { getSpaceById } from '@/lib/spaces/store'
import { EmptyState } from '@/components/ui/empty-state'
import { AdminSetupPrompt } from '@/components/spaces/admin-setup-prompt'
import { MembershipTierPicker } from '@/components/spaces/membership-tier-picker'
import { MembershipCancelButton } from '@/components/spaces/membership-cancel-button'
import { MembershipPastDueBanner } from '@/components/spaces/membership-past-due-banner'
import { isPastDueSpaceMembership } from '@/lib/spaces/membership-dunning'

// MEMBER JOIN SURFACE (ENTITY-SPACES-SYSTEM §2.5, memberships v1). The self-fetching server half of
// the Business "Join" tab: it loads this Space's active tiers and the viewer's own membership (if
// any), then renders the join cards (or, when the viewer is already a member, their current tier +
// a Cancel). When the owner has not published any tiers, an EmptyState names the situation and the
// next step. Server-first; the fetch sits behind a <Suspense> in the caller (entity-cta) so the tab
// paints instantly (PAGE-FRAMEWORK §5).
//
// ONE CARD PER MEMBERSHIP (ADR-1374): a tier carries its own optional yearly price, so a yearly
// plan is no longer a second tier and the grid is the four memberships an owner actually sells
// rather than a stack of monthly/yearly twins. The cadence toggle and the grid live in the client
// picker below; every read stays here on the server.
//
// HONESTY (CONTENT-VOICE skeptic test): v1 takes NO payment. The price is what membership will cost;
// joining registers the member now and paid billing comes later. The copy here and in the join card
// says so plainly, with no narrated feelings and no em/en dashes (CONTENT-VOICE §10).

export async function MembershipJoin({
  spaceId,
  slug,
  ownerProfileId,
}: {
  spaceId: string
  slug: string
  ownerProfileId: string | null
}) {
  const [tiers, mine, billingOn, includedEvents, activeCounts] = await Promise.all([
    listMembershipTiers(spaceId),
    getMyMembership(spaceId),
    // When billing is live, a PAID tier joins through Stripe Checkout; while OFF this is false and
    // the join card keeps the EXACT display-only behavior (joinTier records a membership, no charge).
    billingLive(),
    // Members-only event tickets this Space configured (ADR-823): each card advertises the
    // upcoming events its tier's members get a ticket to, automatically.
    listMembershipIncludedEvents(spaceId),
    // Active counts per tier drive the spots-left / full / waitlist states (ADR-824).
    countActiveMembersByTier(spaceId),
  ])

  const eventsFor = (tierId: string | undefined) =>
    includedEvents.filter((e) => includedEventCoversTier(e, tierId)).map((e) => ({ slug: e.slug, title: e.title }))

  // Already in: show the current state + a Cancel, never the join cards. A WAITLIST spot
  // (ADR-824) reads honestly as waiting, not as membership.
  if (mine) {
    const since = new Intl.DateTimeFormat('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(mine.startedAt))
    if (mine.status === 'waitlist') {
      // A PLACE OFFERED on a paid tier: held for them, and theirs once they pay through the ordinary card.
      const profileId = await getMyProfileId()
      const offeredTier =
        profileId && (await offeredMembershipIds({ profileId })).has(mine.id)
          ? tiers.find((t) => t.id === mine.tierId)
          : undefined
      if (offeredTier) {
        return (
          <div className="space-y-4">
            <div className="rounded-card border border-success/30 bg-success-bg px-6 py-5 text-center">
              <p className="text-body-sm font-semibold text-text">A place is open for you.</p>
              <p className="mx-auto mt-1 max-w-sm text-body-sm text-muted">
                It is held for you in {mine.tierName}. Pay below to become a member.
              </p>
            </div>
            <MembershipTierPicker
              spaceId={spaceId}
              billingOn={billingOn}
              cards={[{ tier: offeredTier, includedEvents: eventsFor(offeredTier.id), spotsLeft: null }]}
            />
            <div className="flex justify-center">
              <MembershipCancelButton membershipId={mine.id} label="Give up this place" />
            </div>
          </div>
        )
      }
      return (
        <div className="rounded-card border border-border bg-surface-elevated px-6 py-8 text-center">
          <Users className="mx-auto mb-3 h-8 w-8 text-muted" aria-hidden />
          <p className="text-body-sm font-semibold text-text">You are on the waitlist.</p>
          <p className="mx-auto mt-1 max-w-sm text-body-sm text-muted">
            {mine.tierName}, waiting since {since}. We will tell you when a place opens.
          </p>
          <div className="mt-4 flex justify-center">
            <MembershipCancelButton membershipId={mine.id} label="Leave the waitlist" />
          </div>
        </div>
      )
    }
    // THROUGH THE COLLECTIVE (LIVE-767): the viewer's membership was bought in the Collective this
    // Space is a member Space of. It is theirs here, read-time only, and the row is the parent's, so
    // the cancel lives on the parent's join surface and never on an id this Space does not own.
    if (mine.source === 'collective' && mine.via) {
      return (
        <div className="rounded-card border border-success/30 bg-success-bg px-6 py-8 text-center">
          <BadgeCheck className="mx-auto mb-3 h-8 w-8 text-success" aria-hidden />
          <p className="text-body-sm font-semibold text-text">You are a member through {mine.via.spaceName}.</p>
          <p className="mx-auto mt-1 max-w-sm text-body-sm text-muted">
            {mine.tierName} since {since}. Your membership there counts in every Space in that network.
          </p>
          <div className="mt-4 flex justify-center">
            <Link href={`/spaces/${mine.via.spaceSlug}`} className="text-body-sm font-semibold text-primary-strong transition-colors hover:text-primary">
              Manage it at {mine.via.spaceName}
            </Link>
          </div>
        </div>
      )
    }
    const pastDue = isPastDueSpaceMembership(mine.paymentStatus)
    const space = pastDue ? await getSpaceById(spaceId) : null
    const spaceName = space?.brandName?.trim() || space?.name?.trim() || 'this Space'
    return (
      <div
        className={
          pastDue
            ? 'space-y-3 rounded-card border border-warning/40 bg-warning-bg/20 px-6 py-8 text-center'
            : 'rounded-card border border-success/30 bg-success-bg px-6 py-8 text-center'
        }
      >
        {pastDue ? (
          <MembershipPastDueBanner membershipId={mine.id} spaceName={spaceName} />
        ) : (
          <BadgeCheck className="mx-auto mb-3 h-8 w-8 text-success" aria-hidden />
        )}
        <p className="text-body-sm font-semibold text-text">You are a member.</p>
        <p className="mx-auto mt-1 max-w-sm text-body-sm text-muted">
          {mine.tierName} since {since}.
        </p>
        <div className="mt-4 flex justify-center">
          <MembershipCancelButton membershipId={mine.id} />
        </div>
      </div>
    )
  }

  if (tiers.length === 0) {
    // OPERATOR (owner / admin / editor): this is the reported dead end (a membership Focus with no tiers,
    // e.g. a massage business whose "Book Now" opens an empty Join). Point them straight to the tier
    // config, and offer to change what their button opens if memberships is not what they meant.
    if (await viewerManagesSpace({ id: spaceId, ownerProfileId })) {
      return (
        <AdminSetupPrompt
          icon={Users}
          title="Your button opens memberships, but none are set up."
          description="Add a tier members can join. You can also change what your button opens."
          links={[
            { href: `/spaces/${slug}/settings/offerings#memberships`, label: 'Set up memberships' },
            {
              href: `/spaces/${slug}/manage/mode`,
              label: 'Change what your button opens',
              tone: 'secondary',
            },
          ]}
        />
      )
    }
    return (
      <EmptyState
        icon={Users}
        title="No membership tiers yet."
        description="This space has not posted any tiers. Follow it to hear the moment membership opens."
      />
    )
  }

  // The same count the checkout uses, so a card never offers a place the server will refuse.
  const taken = new Map(
    await Promise.all(
      tiers
        .filter((t) => t.capacity != null && t.id)
        .map(async (t) => [t.id, (await takenPlaces(spaceId, t.id!)) ?? activeCounts.get(t.id!) ?? 0] as const),
    ),
  )

  return (
    <div className="space-y-4">
      <p className="text-body-sm text-muted">
        {billingOn
          ? 'Pick a tier to join. A paid tier opens secure checkout; a free tier registers you right away.'
          : 'Pick a tier to join. Joining registers you as a member. We do not take a payment yet, so paid billing is coming later.'}
      </p>
      {/* The cadence toggle + the two-column grid (ADR-1374). Everything the cards need is resolved
          here on the server; the picker owns only which cadence is selected. */}
      <MembershipTierPicker
        spaceId={spaceId}
        billingOn={billingOn}
        cards={tiers.map((tier) => ({
          tier,
          includedEvents: eventsFor(tier.id),
          spotsLeft:
            tier.capacity != null && tier.id
              ? Math.max(0, tier.capacity - (taken.get(tier.id) ?? 0))
              : null,
        }))}
      />
    </div>
  )
}
