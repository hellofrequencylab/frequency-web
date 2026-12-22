import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { Check } from 'lucide-react'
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
import { BOC_CREDIT_CENTS } from '@/lib/courses/boc-credit'
import { bocBonusStage } from '@/lib/courses/boc-offer'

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

  // The honest anchor (owner 2026-12-16 "explain your logic on pricing"): while a Founding Year includes The Business
  // of Community, what the buyer gets is a year of the plan at its regular yearly price PLUS the course at its own
  // price. The same sum the course page shows (lib/courses/boc-ladder.ts). After January 31 it is the plan alone.
  const stage = bocBonusStage()
  const courseIncluded = period === 'year' && stage !== null
  const worthCents = regularYear + (courseIncluded ? BOC_CREDIT_CENTS : 0)
  const worthLabel =
    period === 'year' && worthCents > priceCents
      ? courseIncluded
        ? `Worth ${formatCents(worthCents)}: a year of ${label} (${formatCents(regularYear)}) plus the course (${formatCents(BOC_CREDIT_CENTS)})`
        : `${formatCents(regularYear)} a year`
      : null

  const included =
    period === 'month'
      ? [
          `${label} is free for everyone until ${FOUNDING_YEAR.yearStartsLabel}. Nothing is charged before then.`,
          `Then ${formatCents(monthly)} a month. Cancel before ${FOUNDING_YEAR.yearStartsLabel} and nothing is charged.`,
          'We set up your Space with you on a 15-minute call.',
        ]
      : [
          `A full year of ${label}, ${FOUNDING_YEAR.yearStartsLabel} to ${FOUNDING_YEAR.yearEndsLabel}. Until then ${label} is free for everyone, so your paid year starts the day the free period ends.`,
          ...(stage === 'live'
            ? ['The Business of Community course, live from February 4 (a $398 course on its own).']
            : stage === 'recordings'
              ? ['The Business of Community course recordings, plus a seat in the next live run (a $398 course on its own).']
              : []),
          'We set up your Space with you on a 15-minute call, right after you pay.',
          `No finder’s fee on any sale through ${FOUNDING_YEAR.yearEndsLabel}, and your price stays locked while you keep the plan.`,
          `${FOUNDING_YEAR_REFUND_LINE}.`,
        ]

  return (
    <section className="mx-auto w-full max-w-5xl px-5 pb-16 pt-10 md:pt-16">
      <div className="grid items-start gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] md:gap-14">
        <div>
          <p className="eyebrow text-primary-strong">Founding Year</p>
          <h1 className="mt-2 text-display-h2 font-black text-text">Claim your {label} Founding Year</h1>
          <p className="mt-3 text-body text-muted">Your email, then your card. Then we set up your Space with you on a short call.</p>
          <h2 className="mt-8 text-card-title font-bold text-text">What you get</h2>
          <ul className="mt-3 grid gap-3">
            {included.map((line) => (
              <li key={line} className="flex gap-2.5 text-body-sm text-text">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary-strong" aria-hidden />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
        <FounderPayFirst
          signedIn={Boolean(profileId)}
          returnTo={returnTo}
          autoPay={Boolean(profileId) && query.pay === '1'}
          plan={plan}
          period={period}
          planLabel={label}
          priceLabel={period === 'month' ? '$0 today' : `${formatCents(priceCents)} for the year`}
          regularLabel={period === 'month' ? `then ${formatCents(monthly)} a month from ${FOUNDING_YEAR.yearStartsLabel}` : worthLabel}
          saveLabel={period === 'year' && worthCents > priceCents ? `You save ${formatCents(worthCents - priceCents)}` : null}
          lines={[]}
        />
      </div>
    </section>
  )
}
