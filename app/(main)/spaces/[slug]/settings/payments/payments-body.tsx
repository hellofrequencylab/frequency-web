import { Suspense } from 'react'
import { Check, Minus } from 'lucide-react'
import { SectionHeader } from '@/components/ui/section-header'
import { StaffPreviewBanner } from '@/components/spaces/staff-preview-banner'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess, getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { getConnectStatus, payoutsLive } from '@/lib/billing/connect'
import { loadAccountCapabilities, paymentWaysFromCapabilities } from '@/lib/billing/payment-ways'
import { listHealthLineAccounts, paypalAccountStatus } from '@/lib/commerce/providers/accounts'
import { paypalReady } from '@/lib/commerce/providers/paypal'
import { PayPalConnect } from '@/components/commerce/paypal-connect'
import { HealthLineConnect } from '@/components/commerce/health-line-connect'
import { envFlag } from '@/lib/env/string'
import { resolvedNetworkRate, spaceNetworkBps } from '@/lib/billing/fees'
import { isNetworkConnected } from '@/lib/pricing/network-world'
import { spaceCanTakePayments } from '@/lib/pricing/payments-gate'
import { spaceMayTakeDonations } from '@/lib/pricing/paying-accounts'
import { formatPriceCents } from '@/lib/commerce/types'
import { PAYOUT_CHANNEL_WORDS, type PayoutChannel } from '@/lib/billing/payout-prompt'
import { SpacePayoutSetupPrompt } from '@/components/billing/payout-setup-prompt'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { cardFeePassThroughFrom } from '@/lib/billing/card-fee'
import { guestCoversCardFeePref } from '@/lib/billing/guest-card-fee'
import { guestCoversCardFeeCents } from '@/lib/billing/processing-fee'
import { HOME_TZ } from '@/lib/time/home-zone'
import type { Space } from '@/lib/spaces/types'
import { saveGuestCoversCardFee } from './actions'

// GET PAID (LIVE-294) — the chrome-free body, so the standalone page frames it and a `?panel=`
// workspace could mount the same thing later without a second copy.
//
// WHY THIS PAGE EXISTS. There was no per-space answer to "can I take money right now". Setup lived in
// a prompt that returns null once satisfied (LIVE-290 gave it a ready state, but a banner is still not
// a home), the take rate lived in lib/billing/fees.ts and surfaced nowhere an operator looks, and the
// five money paths reported their readiness only at the moment a buyer was already stuck.
//
// 🔴 IT DOES NOT HAND-WRITE A SIXTH PROMPT. Band 1 renders the SHARED card with whenReady="status".
// Four hand-written payout panels is what LIVE-233 consolidated away; adding a fifth here, on the page
// whose whole subject is payouts, would be the same mistake with better intentions.
//
// SELF-GATES server-side (canManage || staffViewing) so it is safe to mount anywhere; the page adds
// its own notFound() so a null here never renders a bare 200.

/** The money paths, each with what has to be true for it to take money TODAY.
 *  🔴 There is no single "is this channel live" resolver in the tree: every path enforces its own
 *  conditions at its own seam (space-membership-checkout, booking, commerce/checkout, donation
 *  checkout, ticket-eligibility). Rather than become a sixth place that GUESSES at money rules, this
 *  reads the two facts every one of those seams re-derives — the platform switch and the owner's
 *  mirrored Stripe flags — plus the per-space feature gate, and says only what those three prove. */
export const PATHS: { channel: PayoutChannel; fn: Parameters<typeof spaceFunctionAccess>[1] }[] = [
  { channel: 'memberships', fn: 'memberships' },
  { channel: 'bookings', fn: 'availability' },
  { channel: 'orders', fn: 'shop' },
  { channel: 'donations', fn: 'donations' },
  // `tickets` retired as a function key and resolves to `events` (LIVE-226), so the gate is events'.
  { channel: 'tickets', fn: 'events' },
  { channel: 'journeys', fn: 'journeys' },
]

export async function PaymentsBody({ slug }: { slug: string }) {
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) return null

  const { canManage, staffViewing } = await resolveSpaceManageAccess(space, viewerProfileId, caller?.webRole)
  if (!canManage && !staffViewing) return null

  const brandName = space.brandName ?? space.name

  return (
    <>
      {staffViewing && <StaffPreviewBanner spaceName={brandName} />}

      {/* BAND 1 — where the money lands. The shared card, opted into its ready state. */}
      <section className="mb-10">
        <Suspense fallback={<BandSkeleton />}>
          <SpacePayoutSetupPrompt
            space={space}
            viewerProfileId={viewerProfileId}
            channels={PATHS.map((p) => p.channel)}
            whenReady="status"
          />
        </Suspense>
      </section>

      {/* BAND 2 — which paths can take money today. */}
      <section className="mb-10">
        <SectionHeader title="Your money paths" />
        <p className="-mt-2 mb-4 text-body-sm text-muted">
          The ways this Space can take money. Each one needs its own setup, and all of them need a payout account.
        </p>
        <Suspense fallback={<BandSkeleton />}>
          <PathsBand space={space} viewerProfileId={viewerProfileId} staffViewing={staffViewing} />
        </Suspense>
      </section>

      {/* BAND 2b (LIVE-4987) — every way a buyer can pay this Space, in buyer words, one row per layer. */}
      <section className="mb-10">
        <SectionHeader title="Ways people can pay you" />
        <p className="-mt-2 mb-4 text-body-sm text-muted">
          Buyers see one checkout and pick how to pay. Every sale lands in the same Orders list.
        </p>
        <Suspense fallback={<BandSkeleton />}>
          <PaymentWaysBand space={space} />
        </Suspense>
      </section>

      {/* BAND 3 — the rate actually in effect. */}
      <section className="mb-10">
        <SectionHeader title="Your rate" />
        <Suspense fallback={<BandSkeleton />}>
          <RateBand space={space} />
        </Suspense>
      </section>

      {/* BAND 3b — who covers card processing (LIVE-2472). Only someone who may change it sees the form. */}
      <section className="mb-10">
        <SectionHeader title="Card processing" />
        <Suspense fallback={<BandSkeleton />}>
          <CardFeeBand space={space} slug={slug} viewerProfileId={viewerProfileId} />
        </Suspense>
      </section>

      {/* BAND 4 — pure copy over facts already resolved, so no boundary of its own. */}
      <section>
        <SectionHeader title="What you receive, and what you pay" />
        <div className="rounded-card border border-border bg-surface p-5 text-body-sm leading-relaxed text-muted">
          <p className="mb-3">
            You <strong className="text-text">receive</strong> every sale, membership, booking deposit,
            donation, ticket and Journey, minus the rate above and Stripe&rsquo;s processing fee. Stripe sends it to
            your bank on its own schedule.
          </p>
          <p>
            You <strong className="text-text">pay</strong> Frequency for your plan. That is a separate
            charge and it is the only one.{' '}
            <a className="font-semibold text-primary-strong underline" href={`/spaces/${slug}/settings/billing`}>
              Your plan
            </a>
          </p>
        </div>
      </section>
    </>
  )
}

/** BAND 2. Reads the platform switch + the OWNER's Stripe flags once and threads them, rather than
 *  letting each row re-derive the same two facts (five redundant flag reads on one render). */
/** `needs_plan` (LIVE-3349): the Space's plan does not sell this (a free Space sells nothing; selling starts at Business,
 *  ADR-1709), so "ready once payouts are on" would promise something payouts alone never unlock. */
export type MoneyPathState = 'live' | 'needs_payouts' | 'needs_plan' | 'turned_off' | 'not_live'

/** Each money path and the state this page can prove for it (the platform switch, the OWNER's Stripe
 *  flags read once, and the per-space feature gate). Shared with the Frequency Economy body. */
export async function loadMoneyPaths(
  space: Space,
  viewerProfileId: string | null,
  staffViewing: boolean,
): Promise<{ channel: PayoutChannel; word: string; state: MoneyPathState }[]> {
  const ownerId = space.ownerProfileId ?? null
  const [live, owner, caps, sells, gifts] = await Promise.all([
    payoutsLive(),
    ownerId ? getConnectStatus(ownerId) : Promise.resolve(null),
    getSpaceCapabilities(space, viewerProfileId),
    spaceCanTakePayments(space.id, { plan: space.plan ?? null }).catch(() => true),
    spaceMayTakeDonations(space.id, { plan: space.plan ?? null }).catch(() => true),
  ])
  const payoutsReady = Boolean(owner?.ready)
  return PATHS.map(({ channel, fn }) => {
    const on = staffViewing || spaceFunctionAccess(space, fn, caps.role)
    // What the plan allows comes first: donations follow their own rule, everything else needs a selling plan.
    const planSells = channel === 'donations' ? gifts : sells
    // The states this page can prove. Anything finer (is a paid tier defined, is the shop
    // published) belongs to that tool's own settings surface, which is one click away.
    const state: MoneyPathState = !live ? 'not_live' : !on ? 'turned_off' : !planSells ? 'needs_plan' : payoutsReady ? 'live' : 'needs_payouts'
    return { channel, word: PAYOUT_CHANNEL_WORDS[channel].noun, state }
  })
}

async function PathsBand({
  space,
  viewerProfileId,
  staffViewing,
}: {
  space: Space
  viewerProfileId: string | null
  staffViewing: boolean
}) {
  const paths = await loadMoneyPaths(space, viewerProfileId, staffViewing)

  return (
    <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface">
      {paths.map(({ channel, word, state }) => {
        return (
          <li key={channel} className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="text-body-sm font-semibold capitalize text-text">{word}</span>
            <span className="flex items-center gap-1.5 text-body-sm text-muted">
              {state === 'live' ? (
                <>
                  <Check className="h-4 w-4 text-primary-strong" aria-hidden />
                  Live
                </>
              ) : (
                <>
                  <Minus className="h-4 w-4 text-subtle" aria-hidden />
                  {state === 'needs_payouts'
                    ? 'Ready once payouts are on'
                    : state === 'needs_plan'
                      ? channel === 'donations' ? 'Opens with a Crew membership' : 'Opens on the Business plan'
                    : state === 'turned_off'
                      ? 'Turned off in your settings'
                      : 'Waiting on payments going live'}
                </>
              )}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** BAND 3. 🔴 TWO NUMBERS, NEVER ONE. 0% on the space's own audience is a hard promise on every plan
 *  (lib/billing/fees.ts), and the network bps applies only when Frequency found the buyer. A space
 *  that is not network-connected takes no network sales at all, so its honest answer is 0% on
 *  everything — printing its plan's rung there would be wrong.
 *
 *  The beta price grant is deliberately absent: it moves which catalog PRICE a plan checkout resolves
 *  and touches no take rate (lib/billing/space-beta-grant.ts says so at length). */
export async function RateBand({ space }: { space: Space }) {
  const rate = await resolvedNetworkRate()
  // The rate the Space is actually charged: the plan's rung, bought down for a Founding Business.
  const bps = await spaceNetworkBps(space.plan, space.id, rate)
  const connected = isNetworkConnected(space.networkConnected)
  const pct = (bps / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })
  const cap = formatPriceCents(rate.capCents)
  // A Space below Business sells nothing (ADR-1709), so it has no fee to show. Asked through the
  // payments gate (LIVE-753), the same check every money path makes.
  const sells = await spaceCanTakePayments(space.id, { plan: space.plan ?? null })

  if (!sells) {
    // Only a paying account processes money (ADR-1978): a free Space takes donations when its owner
    // pays for Crew, and nothing at all when they do not.
    const donations = await spaceMayTakeDonations(space.id, { plan: space.plan ?? null })
    return (
      <div className="rounded-card border border-border bg-surface p-5">
        <p className="text-body font-bold leading-tight text-text">
          {donations ? 'Donations are open on this Space.' : 'This Space does not take money yet.'}
        </p>
        <p className="mt-2 text-body-sm leading-relaxed text-muted">
          {donations
            ? 'Its owner is a Crew member, so it can take donations: 0% on gifts from your own people, plus card processing. Selling tickets, memberships, your shop and booking deposits starts at Business.'
            : 'A free Space takes donations once its owner is a paying Crew member. Selling tickets, memberships, your shop and booking deposits starts at Business.'}
        </p>
      </div>
    )
  }

  return (
    <div className="rounded-card border border-border bg-surface p-5">
      <p className="text-body font-bold leading-tight text-text">
        {connected ? `0% on your own people. ${pct}% once, on a customer the network introduces.` : '0% on everything.'}
      </p>
      <p className="mt-2 text-body-sm leading-relaxed text-muted">
        {connected
          ? `Someone who already follows you, or who you brought here yourself, costs you nothing, on every plan, always. The ${pct}% applies only when Frequency found the buyer, only on their first purchase, and is never more than ${cap}.`
          : 'This space takes no sales from the network, so the network takes no rate.'}
      </p>
    </div>
  )
}

/** BAND 3b (LIVE-2472, ADR-1978 item 6). The seller's choice, unticked by default: guests cover card
 *  processing on shop orders, memberships and gifts. It only takes effect from the pass-through date
 *  (lib/billing/card-fee.ts); before it, the seller pays no card fee, so there is nothing to cover.
 *  Tickets are priced all-in in the ticket editor instead, so they are named and left out. */
async function CardFeeBand({ space, slug, viewerProfileId }: { space: Space; slug: string; viewerProfileId: string | null }) {
  const caps = await getSpaceCapabilities(space, viewerProfileId)
  const on = guestCoversCardFeePref(space.preferences)
  const from = cardFeePassThroughFrom()
  const fromLabel = from ? from.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: HOME_TZ }) : null
  const example = formatPriceCents(guestCoversCardFeeCents(2000))
  return (
    <div className="rounded-card border border-border bg-surface p-5">
      <p className="text-body font-bold leading-tight text-text">
        {on ? 'Your guests cover card processing.' : 'You cover card processing.'}
      </p>
      <p className="mt-2 text-body-sm leading-relaxed text-muted">
        Turn this on and a shop order, a membership or a gift adds a Card processing line at checkout, so you keep the
        price you set. On a $20 sale the guest pays {example} more. They see the line before they pay.{' '}
        {fromLabel
          ? `It applies to sales from ${fromLabel}, when card processing starts coming out of your sales.`
          : 'It starts when card processing starts coming out of your sales. Until then Frequency covers it and nothing is added.'}{' '}
        Tickets work differently: price a ticket all-in from the ticket editor.
      </p>
      {caps.canManageMembers && (
        <form action={saveGuestCoversCardFee.bind(null, slug)} className="mt-4 flex flex-wrap items-center gap-3">
          <Checkbox name="guestCoversCardFee" defaultChecked={on} label="Guests cover card processing" />
          <Button type="submit" size="sm" variant="secondary">
            Save
          </Button>
        </form>
      )}
    </div>
  )
}

/** BAND 2b (LIVE-4987). Layer 1 reads the owner's Stripe capabilities, so a way shows as on only when
 *  Stripe has switched it on for this account. Layer 2 (LIVE-4991) connects the Space's own PayPal once
 *  PAYPAL_PAYMENTS_ENABLED and the partner credentials are set. Layer 3
 *  (LIVE-4983) connects the Space's OWN NMI and OpenNode accounts once HEALTH_LINE_PAYMENTS_ENABLED is on.
 *  Exported because the live Get paid page is the Frequency economy body, which renders this band. */
export async function PaymentWaysBand({ space }: { space: Space }) {
  const healthLineOn = envFlag('HEALTH_LINE_PAYMENTS_ENABLED')
  const paypalOn = paypalReady()
  const paypal = paypalOn ? await paypalAccountStatus(space.id) : null
  const ownerId = space.ownerProfileId ?? null
  const owner = ownerId ? await getConnectStatus(ownerId) : null
  const caps = owner?.ready ? await loadAccountCapabilities(owner.accountId) : null
  const ways = paymentWaysFromCapabilities(caps)
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface">
      <li className="px-4 py-3">
        <p className="text-body-sm font-semibold text-text">Stripe</p>
        <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
          {ways.map((w) => (
            <li key={w.key} className="flex items-center gap-1.5 text-body-sm text-muted">
              {w.on ? (
                <Check className="h-4 w-4 text-primary-strong" aria-hidden />
              ) : (
                <Minus className="h-4 w-4 text-subtle" aria-hidden />
              )}
              <span className={w.on ? 'text-text' : undefined}>{w.label}</span>
              <span className="sr-only">{w.on ? 'on' : 'not on yet'}</span>
            </li>
          ))}
        </ul>
        {!owner?.ready && (
          <p className="mt-2 text-body-sm text-muted">These switch on once your payout account is set up.</p>
        )}
      </li>
      {paypalOn ? (
        <PayPalConnect slug={space.slug} live={paypal?.status === 'live'} hint={paypal?.hint ?? null} />
      ) : (
        <li className="flex items-center justify-between gap-3 px-4 py-3">
          <span className="text-body-sm font-semibold text-text">PayPal and Venmo</span>
          <span className="text-body-sm text-muted">Coming soon</span>
        </li>
      )}
      {healthLineOn ? (
        <HealthLineConnect slug={space.slug} accounts={await listHealthLineAccounts(space.id)} />
      ) : (
        <li className="flex items-center justify-between gap-3 px-4 py-3">
          <span className="text-body-sm font-semibold text-text">Health products and Bitcoin</span>
          <span className="text-body-sm text-muted">Coming soon</span>
        </li>
      )}
    </ul>
  )
}

function BandSkeleton() {
  return <div className="h-28 animate-pulse rounded-card border border-border bg-surface-elevated/50" />
}
