import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { FocusTemplate } from '@/components/templates'
import { getMyProfileId } from '@/lib/auth'
import { listOperatedSpaces } from '@/lib/spaces/operated'
import { getSpaceBySlug } from '@/lib/spaces/store'
import { asFoundingYearPlan, FOUNDING_YEAR, FOUNDING_YEAR_REFUND_LINE, foundingYearOpen } from '@/lib/billing/founding-year'
import { getPricingValues } from '@/lib/pricing/settings'
import { yearlyFromMonthly } from '@/lib/billing/pricing-keys'
import { resolveFoundingStart } from '@/lib/pricing/founding-links'
import { founderSetupPending } from '@/lib/founder/pay-first'
import { spaceHasLiveSubscription } from '@/lib/billing/space-plan-checkout'
import { formatCents } from '@/lib/pricing/display'
import { FounderPayFirst } from '@/components/founder/founder-pay-first'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Claim your Founding Year',
  robots: { index: false, follow: false },
}

// /founding/<plan> (LIVE-4210, owner card 2026-12-16 "Pay first, hide the free card"): the pay-first Founder path. The
// Founding Year is paid here, FIRST: a signed-out visitor gives an email, types the code it sends (the same send and
// code the /join entry uses, so the account is proven before money moves), and lands back here with the card form
// open. The setup call, the name, the offer and the look come after, on /spaces/<slug>/welcome. A public page (the
// (public) group), so the member shell never bounces a visitor to the sign-in page first. lib/founder/pay-first-actions.ts
// explains why a private placeholder Space is made behind the button. Someone who already runs a Space keeps the
// plan page they always had (lib/pricing/founding-links.ts), and a paid placeholder goes on to its welcome step.
export default async function FoundingPayFirstPage({
  params,
  searchParams,
}: {
  params: Promise<{ plan: string }>
  searchParams: Promise<{ period?: string; pay?: string }>
}) {
  const plan = asFoundingYearPlan((await params).plan)
  if (!plan) notFound()
  // The monthly Founding Business ($0 until February 1) is Business only; Collective is the year.
  const query = await searchParams
  const period = plan === 'business' && query.period === 'month' ? 'month' : 'year'
  // Where the emailed sign-in code or link comes back to: this page, signed in, with the card form opening by itself.
  const returnTo = period === 'month' ? `/founding/${plan}?period=month&pay=1` : `/founding/${plan}?pay=1`

  if (!foundingYearOpen()) redirect('/pricing')
  const profileId = await getMyProfileId()

  const operated = profileId ? await listOperatedSpaces(profileId) : []
  if (operated.length === 1) {
    const space = await getSpaceBySlug(operated[0].slug)
    if (space && founderSetupPending(space.preferences)) {
      // Paid already: straight on to naming it. Not paid yet: stay here and pay on the placeholder.
      if (await spaceHasLiveSubscription(space.id)) redirect(`/spaces/${space.slug}/welcome`)
    } else {
      redirect(resolveFoundingStart(plan, { signedIn: true, spaceSlugs: [operated[0].slug] }, period))
    }
  } else if (operated.length > 1) {
    redirect(resolveFoundingStart(plan, { signedIn: true, spaceSlugs: operated.map((s) => s.slug) }, period))
  }

  const values = await getPricingValues()
  const row = values.plan[plan] as { monthly_cents: number; list_cents?: number }
  const monthly = row.list_cents ?? row.monthly_cents
  const regularYear = yearlyFromMonthly(monthly)
  const priceCents = period === 'month' ? 0 : FOUNDING_YEAR.priceCents[plan]
  const label = plan === 'business' ? 'Business' : 'Collective'

  return (
    <FocusTemplate
      eyebrow="Founding Year"
      title={`Claim your ${label} Founding Year`}
      description="Your email, then your card. We set up your Space with you on a short call right after."
      width="narrow"
    >
      <FounderPayFirst
        signedIn={Boolean(profileId)}
        returnTo={returnTo}
        autoPay={Boolean(profileId) && query.pay === '1'}
        plan={plan}
        period={period}
        planLabel={label}
        priceLabel={period === 'month' ? '$0 today' : `${formatCents(priceCents)} for the year`}
        regularLabel={period === 'month' ? `then ${formatCents(monthly)} a month from ${FOUNDING_YEAR.yearStartsLabel}` : regularYear > priceCents ? `${formatCents(regularYear)} a year` : null}
        saveLabel={period === 'year' && regularYear > priceCents ? `You save ${formatCents(regularYear - priceCents)}` : null}
        lines={
          period === 'month'
            ? [`Nothing is charged until ${FOUNDING_YEAR.yearStartsLabel}.`, 'Cancel before then and nothing is charged.']
            : [`Your paid year runs ${FOUNDING_YEAR.yearStartsLabel} to ${FOUNDING_YEAR.yearEndsLabel}.`, 'The price stays locked while you keep the plan.', `${FOUNDING_YEAR_REFUND_LINE}.`]
        }
      />
    </FocusTemplate>
  )
}
