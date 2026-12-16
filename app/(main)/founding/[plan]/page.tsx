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

// /founding/<plan> (LIVE-4210, owner 2026-12-16): the pay-first Founder path. The Founding Year is paid here, FIRST,
// and the Space's name, handle and theme come after, on /spaces/<slug>/welcome. lib/founder/pay-first-actions.ts
// explains why a private placeholder Space is made behind the button. Someone who already runs a Space keeps the
// plan page they always had (lib/pricing/founding-links.ts), and a paid placeholder goes on to its welcome step.
export default async function FoundingPayFirstPage({
  params,
  searchParams,
}: {
  params: Promise<{ plan: string }>
  searchParams: Promise<{ period?: string }>
}) {
  const plan = asFoundingYearPlan((await params).plan)
  if (!plan) notFound()
  // The monthly Founding Business ($0 until February 1) is Business only; Collective is the year.
  const period = plan === 'business' && (await searchParams).period === 'month' ? 'month' : 'year'
  const here = period === 'month' ? `/founding/${plan}?period=month` : `/founding/${plan}`

  const profileId = await getMyProfileId()
  if (!profileId) redirect(`/sign-in?next=${encodeURIComponent(here)}`)
  if (!foundingYearOpen()) redirect('/pricing')

  const operated = await listOperatedSpaces(profileId)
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
      description="Pay first. Name your Space and pick your theme right after."
      width="narrow"
    >
      <FounderPayFirst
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
