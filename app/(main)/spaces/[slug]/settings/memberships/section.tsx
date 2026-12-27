import { Suspense } from 'react'
import Link from 'next/link'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { listAllMembershipTiers } from '@/lib/spaces/memberships'
import { listSpaceEventAccess } from '@/lib/events/space-event-access'
import { loadFeatureGateOverrides } from '@/lib/pricing/gates'
import { spaceCanTakePayments } from '@/lib/pricing/payments-gate'
import { featureWallLabel } from '@/lib/pricing/feature-tiers'
import { METER_UPSELL_CTA } from '@/lib/pricing/meter-upsell'
import { SPACE_PLAN_LABEL } from '@/lib/pricing/plans'
import { resolveMembershipTicketGate } from '@/lib/events/ticket-space-access'
import { isError } from '@/lib/action-result'
import { MembershipTierForm } from '@/components/spaces/membership-tier-form'
import { MembershipViews } from './membership-views'
import { asMembershipView } from '@/lib/spaces/offerings'
import { MembershipOwnerList } from '@/components/spaces/membership-owner-list'
import { MembershipEventAccess } from '@/components/spaces/membership-event-access'
import { MembershipCircleAccess } from '@/components/spaces/membership-circle-access'
import { MembershipTierPreview } from '@/components/spaces/membership-tier-preview'
import { MembershipBenefitsForm } from '@/components/spaces/membership-benefits-form'
import { createAdminClient } from '@/lib/supabase/admin'
import { listCirclesForSpace } from '@/lib/circles/store'
import { listSpaceBenefits } from '@/lib/spaces/benefits-store'
import { FeatureLockedNotice } from '@/components/spaces/feature-locked-notice'
import { MeterUpsell } from '@/components/pricing/meter-upsell'
import { GateNotice } from '@/components/ui/gate-notice'
import { SectionHeader } from '@/components/ui/section-header'
import { EmailThesePeopleLinks } from '@/components/spaces/email/email-these-people-links'
import { envFlag } from '@/lib/env/string'
import type { Space } from '@/lib/spaces/types'
import type { UpgradeMomentSetup } from '@/components/pricing/upgrade-moment'
import { billingLive } from '@/lib/pricing/settings'
import { loadUpgradeOffer } from '@/lib/pricing/business-offer'
import { FqMembershipsBody } from '@/components/frequency/admin/pages/memberships/memberships-body'

// MEMBERSHIPS section BODY (extracted from memberships/page.tsx so the unified Offerings surface can
// compose it as one stacked section). The route + auth gate stays on the caller (the Offerings page).
// The WRITE action (setMembershipTiers, behind MembershipTierForm) is unchanged and stays the source
// of truth (canEditProfile server-side). This component re-checks the memberships function gate and
// loads the same data the page always loaded.
//
// MONEY IS REAL ON THIS SURFACE. The price and interval an owner sets here are what a member is charged:
// a paid tier is joined through Stripe Connect Checkout (lib/billing/space-membership-checkout.ts), and a
// cancel stops the subscription. Publishing a tier is open on the free floor (LIVE-410 / ADR-1403 Q3);
// checkout still refuses when Connect is not payout-ready. FeatureLockedNotice names
// space_membership_tiers so a plan-reason lock (an operator who raised the gate) renders its upsell,
// and MeterUpsell warns at 80% of the tier allowance. Active members stay unmetered on purpose. No
// em/en dashes.
//
// THE WALL IS SAID OUT LOUD HERE, NOT DISCOVERED AT SAVE (LIVE-231). The section asks the same
// payments gate the write asks (lib/pricing/payments-gate.ts, ADR-1709 / LIVE-753). A free Space keeps
// the editor, because a free-to-join tier is open on every plan, under the house GateNotice that names
// what a PRICE needs through featureWallLabel (never typed).

export async function MembershipsSection({
  space,
  viewerProfileId,
  staffViewing,
  view,
}: {
  space: Space
  viewerProfileId: string | null
  staffViewing: boolean
  /** The open view (`?view=`): plans, benefits, circles, events or members. Defaults to plans. */
  view?: string
}) {
  const brandName = space.brandName ?? space.name

  const caps = await getSpaceCapabilities(space, viewerProfileId)
  if (!staffViewing && !spaceFunctionAccess(space, 'memberships', caps.role)) {
    return (
      <FeatureLockedNotice
        brandName={brandName}
        slug={space.slug}
        type={space.type}
        label="Memberships"
        reason={spaceFunctionAccess(space, 'memberships', 'admin') ? 'role' : 'disabled'}
        canManageMembers={caps.canManageMembers}
        // Phase 4 (docs/VALUE-LADDER.md A3): this notice mounted with NO featureKey, so a plan-reason
        // gap rendered no upsell at all. The METERED quantity here is the number of membership TIERS a
        // Space may define; active members are deliberately unmetered (capping them would punish a
        // Space for growing, ADR-914).
        featureKey="space_membership_tiers"
        currentPlan={space.plan}
      />
    )
  }

  const [tiers, billingOn] = await Promise.all([listAllMembershipTiers(space.id), billingLive()])
  // EMAIL THESE PEOPLE (EMAIL-146): the members, or one tier, straight into a new campaign.
  const emailLists = envFlag('EMAIL_THESE_PEOPLE_ENABLED') && !staffViewing && caps.canEditProfile
    ? [{ key: 'members', label: 'All members' }, ...tiers.flatMap((t) => (t.id && t.priceCents > 0 ? [{ key: `tier:${t.id}`, label: t.name }] : []))]
    : []

  // Staff keep their read-only preview of the editor whatever the plan; every write re-gates.
  // ADR-1709 (LIVE-753): CHARGING members is the payments gate (space_payments + the space_memberships
  // floor, both at Business), asked outside the grace window exactly as the write asks it. A free Space
  // still gets the editor, because a free-to-join tier is open on every plan; the notice names what a
  // PRICE needs, read off the merged gate.
  const canCharge = staffViewing || (await spaceCanTakePayments(space.id, { plan: space.plan ?? null }))

  if (!canCharge) {
    const wall =
      featureWallLabel('space_memberships', await loadFeatureGateOverrides()) ?? SPACE_PLAN_LABEL.business
    // THE UPGRADE MOMENT (LIVE-758): a price typed on any tier opens it inside the editor, with the
    // Business trial in place for the owner and "Keep it free" beside it. The tiers stay as typed.
    const upgrade: UpgradeMomentSetup = {
      target: { spaceSlug: space.slug, canUpgrade: !!viewerProfileId && space.ownerProfileId === viewerProfileId },
      offer: await loadUpgradeOffer(),
    }
    return (
      <div className="space-y-8">
        <MembershipWallNotice wall={wall} slug={space.slug} canManageMembers={caps.canManageMembers} />
        <MeterUpsell
          featureKey="space_membership_tiers"
          currentTier={space.plan}
          usage={tiers.length}
          upgradeHref={`/spaces/${space.slug}/settings/billing`}
        />
        <MembershipTierForm spaceId={space.id} slug={space.slug} initialTiers={tiers} upgrade={upgrade} billingOn={billingOn} />
        <section>
          <SectionHeader title="Members" />
          <EmailThesePeopleLinks slug={space.slug} lists={emailLists} />
          <Suspense fallback={<MembersSkeleton />}>
            <MembershipOwnerList spaceId={space.id} />
          </Suspense>
        </section>
      </div>
    )
  }

  // ONE VIEW AT A TIME (LIVE-1176). The editors used to stack: tiers, then benefits, circle access, a
  // 30 row event list and the members table in one scroll. Each is a view of its own now, behind a
  // `?view=` bar, and only the open one loads. Under Frequency the members table already leads the Plans
  // view, so that design has no Members view.
  const requested = asMembershipView(view)
  const open = requested === 'members' ? 'plans' : requested

  const plans = (
    <div className="space-y-8">
      {/* Phase 4 (docs/VALUE-LADDER.md): the space_membership_tiers meter's in-context prompt. The tier
          list is already loaded, so the count is exact. Appears at 80% of the allowance, names the
          tiers this Space already built, and blocks nothing. */}
      <MeterUpsell
        featureKey="space_membership_tiers"
        currentTier={space.plan}
        usage={tiers.length}
        upgradeHref={`/spaces/${space.slug}/settings/billing`}
      />

      {/* A disabled fieldset renders the editor READ-ONLY for a staff preview (it natively disables
          every nested control in the form). `display: contents` keeps it out of the layout box. */}
      <fieldset disabled={staffViewing} className="contents">
        <MembershipTierForm spaceId={space.id} slug={space.slug} initialTiers={tiers} billingOn={billingOn} />
      </fieldset>
    </div>
  )

  // The Member Admin Memberships page leads (plan cards and the members table), and the tier editor
  // follows it unchanged.
  const plansView = (
    <>
      <EmailThesePeopleLinks slug={space.slug} lists={emailLists} />
      <FqMembershipsBody spaceId={space.id} tiers={tiers}>
        {plans}
      </FqMembershipsBody>
    </>
  )

  return (
    <div className="space-y-6">
      <MembershipViews active={open} includeMembers={false} />
      {open === 'plans' && plansView}
      {open === 'benefits' && (
        <section>
          {/* MEMBER BENEFITS (ADR-1372, LIVE-093): what a tier is WORTH at a checkout, as opposed to what
              it lets you through. The write is gated server-side in setSpaceBenefits (canEditProfile +
              the memberships function gate). */}
          <p className="mb-4 max-w-prose text-body-sm text-muted">
            Set what a membership takes off the price, and pick the tiers each one belongs to.
          </p>
          <Suspense fallback={<BenefitsSkeleton />}>
            <BenefitsLoader space={space} tiers={tiers} staffViewing={staffViewing} />
          </Suspense>
        </section>
      )}
      {open === 'circles' && (
        <section>
          {/* CIRCLE ACCESS (ADR-859): the circle each tier includes. The circle is the tier's
              communications hub: its gatherings and its Message center audience. Linking sweeps the
              tier's current members in; the membership lifecycle keeps it in sync from then on. */}
          <p className="mb-4 max-w-prose text-body-sm text-muted">
            Give each membership its own circle. Members join it automatically while their
            membership is active, and its gatherings show on your space calendar.
          </p>
          <Suspense fallback={<MembersSkeleton />}>
            <CircleAccessLoader space={space} staffViewing={staffViewing} />
          </Suspense>
        </section>
      )}
      {open === 'events' && (
        <section>
          {/* EVENT ACCESS (ADR-824): which upcoming events a membership includes. Writes the ADR-823
              members-ticket gate on the event, the same rows the event's own ticket editor manages. */}
          <p className="mb-4 max-w-prose text-body-sm text-muted">
            Include your events with a membership. Pick who gets the free Members ticket on each.
          </p>
          <Suspense fallback={<MembersSkeleton />}>
            <EventAccessLoader space={space} tiers={tiers} staffViewing={staffViewing} />
          </Suspense>
        </section>
      )}
    </div>
  )
}

/** The honest sentence at the point of tier creation (LIVE-231). What charging members is part of
 *  (the wall's plan, by name), why (a membership is a recurring promise, ADR-914), and the one door
 *  (the billing surface, the same link every meter upsell uses). No padlock: the GateNotice `gated`
 *  kind is the house vocabulary for "this comes with a plan step". Voice per CONTENT-VOICE §10: plain
 *  sentences, no narrated feelings, no em dashes. A viewer who cannot change the plan is pointed at
 *  an admin instead of at billing. */
function MembershipWallNotice({
  wall,
  slug,
  canManageMembers,
}: {
  wall: string
  slug: string
  canManageMembers: boolean
}) {
  return (
    <GateNotice
      kind="gated"
      title={`Charging your members is part of ${wall}`}
      action={
        canManageMembers ? (
          <Link
            href={`/spaces/${slug}/settings/billing`}
            className="inline-flex items-center gap-1.5 rounded-control bg-primary px-3.5 py-2 text-body-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover"
          >
            {METER_UPSELL_CTA}
          </Link>
        ) : undefined
      }
    >
      <p>
        A membership is a promise to someone else: they pay every month and expect you to still be
        here. That is why it comes with {wall} and not with a free Space.
      </p>
      <p>
        A free membership tier is open on every plan.
        {canManageMembers ? '' : ' Ask an admin about the plan for this space.'}
      </p>
    </GateNotice>
  )
}

// Self-fetching loader for the Event access panel: the upcoming events + their current audience
// (manager-gated read) and the membership-ticket gate the selects need.
async function EventAccessLoader({
  space,
  tiers,
  staffViewing,
}: {
  space: Space
  tiers: { id?: string; name: string }[]
  staffViewing: boolean
}) {
  const [access, gate] = await Promise.all([
    listSpaceEventAccess(space.id),
    resolveMembershipTicketGate(space.plan, space.id),
  ])
  const rows = isError(access) ? [] : access.data.rows
  return (
    <fieldset disabled={staffViewing} className="contents">
      <MembershipEventAccess
        spaceId={space.id}
        slug={space.slug}
        rows={rows}
        membershipTiers={tiers.filter((t) => t.id).map((t) => ({ id: t.id!, name: t.name }))}
        allowed={gate.allowed}
        wallLabel={gate.wall}
      />
    </fieldset>
  )
}

// Self-fetching loader for the Member benefits panel (ADR-1372). The read is public-readable the way
// the active tier list is, so it needs no gate of its own; the WRITE behind the form is the gate.
// Only tiers that have been saved can be assigned, since an unsaved tier has no id to point at.
async function BenefitsLoader({
  space,
  tiers,
  staffViewing,
}: {
  space: Space
  tiers: { id?: string; name: string; isActive: boolean }[]
  staffViewing: boolean
}) {
  const benefits = await listSpaceBenefits(space.id)
  return (
    <fieldset disabled={staffViewing} className="contents">
      <MembershipTierPreview spaceId={space.id} tiers={tiers} benefits={benefits} now={new Date().toISOString()} />
      <MembershipBenefitsForm
        spaceId={space.id}
        tiers={tiers.filter((t) => t.id).map((t) => ({ id: t.id!, name: t.name }))}
        initialBenefits={benefits}
      />
    </fieldset>
  )
}

// Dimension-matched skeleton for the streamed benefits editor (no CLS, PAGE-FRAMEWORK §5.4): one
// row card at the height a single benefit occupies, plus the add affordance beneath it.
function BenefitsSkeleton() {
  return (
    <div className="space-y-4">
      <div className="h-96 animate-pulse rounded-card border border-border bg-surface lift-1" />
      <div className="h-5 w-28 animate-pulse rounded-control bg-surface-elevated/50" />
    </div>
  )
}

// Dimension-matched skeleton for the streamed members list (no CLS, PAGE-FRAMEWORK §5.4).
function MembersSkeleton() {
  return (
    <div className="space-y-px rounded-card border border-border bg-surface p-2 lift-1">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="h-14 animate-pulse rounded-control bg-surface-elevated/50" />
      ))}
    </div>
  )
}

/** Tiers with their circle link + the Space's circles for the picker (ADR-859). The circle_id
 *  column is newer than the generated types (ADR-246), so the link read is a loose cast. */
async function CircleAccessLoader({ space, staffViewing }: { space: Space; staffViewing: boolean }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as unknown as { from: (t: string) => any }
  const [tiersRes, circles] = await Promise.all([
    db
      .from('space_membership_tiers')
      .select('id, name, circle_id')
      .eq('space_id', space.id)
      .eq('is_active', true)
      .order('sort', { ascending: true }),
    listCirclesForSpace(space.id),
  ])
  const tiers = ((tiersRes?.data ?? []) as { id: string; name: string | null; circle_id: string | null }[]).map(
    (t) => ({ id: t.id, name: t.name || 'Membership', circleId: t.circle_id }),
  )
  return (
    <fieldset disabled={staffViewing} className="contents">
      <MembershipCircleAccess
        spaceId={space.id}
        tiers={tiers}
        circles={circles.filter((c) => c.status !== 'archived').map((c) => ({ id: c.id, name: c.name }))}
      />
    </fieldset>
  )
}
