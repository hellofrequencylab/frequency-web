'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { FOUNDING_YEAR } from '@/lib/billing/founding-year'
import { isError } from '@/lib/action-result'
import CheckoutPanel from '@/components/billing/checkout-panel'
import { buttonClasses } from '@/components/ui/button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { chipClasses } from '@/components/ui/chip'
import { warmStripeBrowser } from '@/lib/billing/stripe-browser'
import { startMembershipCheckout, settleMembershipCheckoutAction, toggleMembership } from '@/app/(main)/upgrade/actions'
import { tierForSpacePlan, type PricingBoxData, type PricingPersonalContext, type PricingSpaceContext, type PricingTier } from '@/lib/pricing/member-pricing'

// THE MEMBERSHIP PLANS (/upgrade, owner card 2026-12-17 "Build the mock as shown", LIVE-4481). The same story as
// /pricing (LIVE-4422), told to someone already signed in: monthly first, three priced cards side by side with one
// button each, the Founding Year offered as a saving, and the Crew path from the free Member card.
//
// 🔴 EVERY FIGURE ARRIVES RESOLVED (lib/pricing/member-pricing.ts): nothing is typed here. The Space plans open the
// existing doors (/pricing/founding/<plan> while the Year sells, which sends an owner to their Space's on-page
// checkout; the Space billing page after). Crew pays through startMembershipCheckout and CheckoutPanel, the one seam.
// The full comparison sits one click down. The old MemberPricingBox still serves Space billing, /offer and the limit
// prompts; /upgrade no longer renders it.

type Period = 'month' | 'year'

/** An exact amount: "$49", "$36.75", "$4.99". PURE. */
export const money = (cents: number): string => {
  const dollars = cents / 100
  return Number.isInteger(dollars) ? `$${dollars.toLocaleString('en-US')}` : `$${dollars.toFixed(2)}`
}

/** A Space plan's two faces: the monthly price and the Year a month at a time, with what the Year bills and saves.
 *  PURE. Null when the tier has no monthly price. */
export function planFaces(t: PricingTier): {
  month: { cents: number; was: number | null } | null
  year: { perMonth: number; was: number; billed: number; saves: number; founding: boolean } | null
} {
  const regular = t.listMonthlyCents ?? t.monthlyCents
  if (regular === null) return { month: null, year: null }
  const yearCents = t.foundingYear?.cents ?? t.yearlyCents
  const year =
    yearCents && yearCents > 0
      ? { perMonth: Math.round(yearCents / 12), was: regular, billed: yearCents, saves: regular * 12 - yearCents, founding: Boolean(t.foundingYear) }
      : null
  // While the Founding Year sells, a plan with a list price above a founding monthly (Collective) has no monthly of
  // its own on the page (SCAN-1639): it shows the Year in both periods.
  const month = t.foundingYear && t.listMonthlyCents ? null : { cents: t.monthlyCents ?? regular, was: null }
  return { month, year }
}

export function MembershipPlans({
  data,
  personal,
  space,
}: {
  data: PricingBoxData
  personal: PricingPersonalContext
  space: PricingSpaceContext | null
}) {
  const [period, setPeriod] = useState<Period>('month')
  const business = data.tiers.find((t) => t.key === 'business')
  const collective = data.tiers.find((t) => t.key === 'collective')
  const crewTier = data.tiers.find((t) => t.key === 'crew')
  const onCrew = personal.tier === 'crew'
  const spacePlan = space ? tierForSpacePlan(space.plan) : null
  const founding = Boolean(business?.foundingYear)
  const biz = business ? planFaces(business) : null
  const savePct = biz?.year && biz.month ? Math.round((1 - biz.year.perMonth / biz.month.cents) * 100) : 0

  const door = (plan: 'business' | 'collective', p: Period): string => {
    if (founding) return p === 'month' && plan === 'business' ? '/pricing/founding/business?period=month' : `/pricing/founding/${plan}`
    if (space?.canBuy) return `/spaces/${space.slug}/settings/billing?plan=${plan}&period=${p}`
    return '/spaces/new'
  }

  return (
    <div className="space-y-6">
      <p className="text-body-lg text-muted">
        {onCrew ? (
          <>
            You’re on <strong className="text-text">Crew</strong>. Thank you. Here’s what each step adds.
          </>
        ) : (
          <>Membership is free, always. Here’s what each step adds.</>
        )}
      </p>

      <div className="flex justify-center">
        <SegmentedControl
          label="Billing period"
          size="md"
          value={period}
          onChange={setPeriod}
          segments={(['month', 'year'] as const).map((p) => ({
            value: p,
            label: (
              <>
                {p === 'month' ? 'Monthly' : founding ? 'Founding Year' : 'Yearly'}
                {p === 'year' && savePct > 0 && <span className={`ml-1.5 text-2xs ${period === p ? '' : 'text-success'}`}>save {savePct}%</span>}
              </>
            ),
          }))}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {onCrew ? <CrewCard tier={crewTier} /> : <MemberCard data={data} personal={personal} />}
        {business && biz && (
          <SpaceCard
            name={business.name}
            job={business.fit}
            points={['Everything in Crew', 'Tickets, memberships, a shop', 'Vera included, 0% on your own people']}
            faces={biz}
            period={period}
            featured
            flag={spacePlan === 'business' ? 'Your Space’s plan' : 'Next step'}
            current={spacePlan === 'business'}
            manage={space ? `/spaces/${space.slug}/settings/billing` : null}
            monthLabel="Start Business"
            yearLabel={founding ? 'Claim a Founding Year seat' : 'Go yearly'}
            hrefMonth={door('business', 'month')}
            hrefYear={door('business', 'year')}
            onYear={() => setPeriod('year')}
          />
        )}
        {collective && (
          <SpaceCard
            name={collective.name}
            job={collective.fit}
            points={['Everything in Business', 'Partner Spaces and a custom domain', 'The Business of Community course']}
            faces={planFaces(collective)}
            period={period}
            flag={spacePlan === 'collective' ? 'Your Space’s plan' : null}
            current={spacePlan === 'collective'}
            manage={space ? `/spaces/${space.slug}/settings/billing` : null}
            monthLabel="Start Collective"
            yearLabel={founding ? 'Claim a Founding Year seat' : 'Go yearly'}
            hrefMonth={door('collective', 'month')}
            hrefYear={door('collective', 'year')}
            onYear={() => setPeriod('year')}
          />
        )}
      </div>

      {founding && (
        <ul aria-label="No risk" className="flex flex-wrap justify-center gap-x-6 gap-y-2 rounded-card border border-border bg-surface px-4 py-3 text-body-sm text-muted">
          <li>
            <strong className="text-text">Cancel anytime</strong> on Monthly
          </li>
          <li>
            <strong className="text-text">Full refund</strong> on the Founding Year before {FOUNDING_YEAR.yearStartsLabel}
          </li>
          <li>
            <strong className="text-text">Setup call</strong> included with the Year
          </li>
        </ul>
      )}

      <details className="rounded-card border border-border bg-surface px-4 py-3">
        <summary className="cursor-pointer text-body font-bold text-text">Compare every feature</summary>
        <table className="mt-3 w-full text-body-sm">
          <thead>
            <tr className="text-left text-muted">
              <th className="py-2 font-normal">
                <span className="sr-only">Feature</span>
              </th>
              {data.tiers.slice(0, 3).map((t) => (
                <th key={t.key} className="py-2 text-center font-bold text-text">
                  {t.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.comparison.map((row) => (
              <tr key={row.label} className="border-t border-border">
                <td className="py-2 pr-2 text-text">{row.label}</td>
                {row.cells.slice(0, 3).map((c, i) => (
                  <td key={i} className="py-2 text-center text-muted">
                    {founding && i > 0 && /finder/i.test(row.label) && c !== '–' ? `${c}. None with the Founding Year` : c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>

      <div className="flex flex-wrap justify-between gap-3 text-body-sm text-muted">
        <span>
          {data.joinLine}{' '}
          {onCrew && (
            <Link className="underline" href="/settings/billing">
              Manage Crew in Billing
            </Link>
          )}
        </span>
        <span>
          Verified non profit?{' '}
          <Link className="underline" href="/pricing/add/nonprofit">
            See non profit pricing
          </Link>
          {' · '}Running more than one location?{' '}
          <Link className="underline" href="/pricing/add/network">
            See Network
          </Link>
        </span>
      </div>
    </div>
  )
}

/** One card's frame: the flag above it, the featured rim. */
function Card({ featured, current, flag, children }: { featured?: boolean; current?: boolean; flag?: string | null; children: React.ReactNode }) {
  return (
    <article
      className={`relative flex flex-col gap-3 rounded-card border bg-surface p-5 ${featured ? 'border-2 border-primary lift-3 md:order-none max-md:order-first' : 'border-border'} ${current ? 'bg-surface-elevated' : ''}`}
    >
      {flag && (
        <span className={`absolute -top-3 left-5 rounded-pill px-2.5 py-0.5 text-2xs font-extrabold ${featured ? 'bg-primary text-on-primary' : 'bg-surface-elevated text-text'}`}>
          {flag}
        </span>
      )}
      {children}
    </article>
  )
}

function Price({ big, unit, was }: { big: string; unit: string; was?: string | null }) {
  return (
    <p className="flex flex-wrap items-baseline gap-1.5">
      <span className="text-page-title font-black leading-none text-text">{big}</span>
      <span className="text-muted">{unit}</span>
      {was && (
        <s className="ml-1 text-muted">
          <span className="sr-only">Regular price </span>
          {was}
        </s>
      )}
    </p>
  )
}

function Ticks({ points }: { points: string[] }) {
  return (
    <ul className="space-y-1 text-body-sm text-muted">
      {points.map((p) => (
        <li key={p}>
          <span aria-hidden="true" className="text-success">
            ✓{' '}
          </span>
          {p}
        </li>
      ))}
    </ul>
  )
}

function SpaceCard({
  name,
  job,
  points,
  faces,
  period,
  featured,
  flag,
  current,
  manage,
  monthLabel,
  yearLabel,
  hrefMonth,
  hrefYear,
  onYear,
}: {
  name: string
  job: string
  points: string[]
  faces: ReturnType<typeof planFaces>
  period: Period
  featured?: boolean
  flag?: string | null
  current?: boolean
  manage: string | null
  monthLabel: string
  yearLabel: string
  hrefMonth: string
  hrefYear: string
  onYear: () => void
}) {
  // A plan with no monthly of its own (Collective while the Year sells) shows the Year in both periods.
  const showYear = period === 'year' || !faces.month
  const y = faces.year
  const m = faces.month
  return (
    <Card featured={featured} current={current} flag={flag}>
      <h3 className="text-lead font-extrabold text-text">{name}</h3>
      <p className="min-h-10 text-body-sm text-muted">{job}</p>
      {showYear && y ? (
        <>
          <Price big={money(y.perMonth)} unit="/mo" was={y.was > y.perMonth ? `${money(y.was)}` : null} />
          <p className="min-h-10 text-body-sm text-muted">
            {y.founding ? 'Founding Year, billed' : 'Billed'} {money(y.billed)} once.{' '}
            {y.saves > 0 && <strong className="text-success">Save {money(y.saves)}.</strong>}
          </p>
        </>
      ) : m ? (
        <>
          <Price big={money(m.cents)} unit="/mo" />
          <p className="min-h-10 text-body-sm text-muted">{y?.founding ? `First charge ${FOUNDING_YEAR.yearStartsLabel}. Cancel anytime.` : 'Cancel anytime.'}</p>
        </>
      ) : null}
      {current && manage ? (
        <Link className={buttonClasses('secondary', 'md', 'w-full justify-center')} href={manage}>
          Manage your plan
        </Link>
      ) : (
        <Link className={buttonClasses(featured ? 'primary' : 'secondary', 'md', 'w-full justify-center')} href={showYear ? hrefYear : hrefMonth}>
          {showYear ? yearLabel : monthLabel}
        </Link>
      )}
      {!current && !showYear && y && (
        <button type="button" onClick={onYear} className="self-center text-body-sm font-bold text-primary-strong underline underline-offset-4">
          Or {money(y.perMonth)} a month with the {y.founding ? 'Founding Year' : 'year'} →
        </button>
      )}
      <Ticks points={points} />
    </Card>
  )
}

function CrewCard({ tier }: { tier: PricingTier | undefined }) {
  return (
    <Card current flag="Your plan">
      <h3 className="text-lead font-extrabold text-text">Crew</h3>
      <p className="min-h-10 text-body-sm text-muted">Back the people and the work behind Frequency.</p>
      <Price big="Your pick" unit="a month" />
      <p className="min-h-10 text-body-sm text-muted">Every amount gets the same Crew. Change or stop anytime.</p>
      <Link className={buttonClasses('secondary', 'md', 'w-full justify-center')} href="/settings/billing">
        Change amount
      </Link>
      <Ticks points={(tier?.features ?? []).slice(0, 3)} />
    </Card>
  )
}

/** The free Member card, with the Crew path under its line (owner 2026-12-17, "the Member needs a Crew upgrade path"):
 *  pick an amount and pay on the page, through the one Crew checkout. */
function MemberCard({ data, personal }: { data: PricingBoxData; personal: PricingPersonalContext }) {
  const amounts = data.crew.presetCents
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState(data.crew.suggestedCents)
  const [error, setError] = useState<string | null>(null)
  const [session, setSession] = useState<{ clientSecret: string; sessionId: string | null } | null>(null)
  const [pending, start] = useTransition()
  const from = Math.min(...amounts, data.crew.suggestedCents)

  function join() {
    setError(null)
    if (!personal.crewSellable) {
      // Billing off: the free beta toggle is the only Crew path, never a broken button.
      start(async () => {
        const r = await toggleMembership()
        if (isError(r)) setError(r.error)
        else window.location.reload()
      })
      return
    }
    warmStripeBrowser()
    start(async () => {
      const r = await startMembershipCheckout(picked, 'monthly')
      if (isError(r)) setError(r.error)
      else if (r.data.clientSecret) setSession({ clientSecret: r.data.clientSecret, sessionId: r.data.sessionId ?? null })
      else if (r.data.url) window.location.href = r.data.url
      else setError('Could not start checkout. Try again.')
    })
  }

  return (
    <Card flag="You’re here">
      <h3 className="text-lead font-extrabold text-text">Member</h3>
      <p className="min-h-10 text-body-sm text-muted">Join Circles and Events near you.</p>
      <Price big="Free" unit="always" />
      <p className="min-h-10 text-body-sm text-muted">No card needed.</p>
      {session ? (
        <CheckoutPanel
          clientSecret={session.clientSecret}
          priceLabel={`${money(picked)} a month`}
          onFellBack={() => {
            setSession(null)
            start(async () => {
              const r = await startMembershipCheckout(picked, 'monthly', { forceHosted: true })
              if (!isError(r) && r.data.url) window.location.href = r.data.url
              else setError('Could not start checkout. Try again.')
            })
          }}
          onPaid={session.sessionId ? () => settleMembershipCheckoutAction(session.sessionId as string) : undefined}
          onClose={() => window.location.reload()}
          doneTitle="You are in the Crew."
          doneBody="A receipt is on its way to your email."
        />
      ) : open ? (
        <div className="space-y-3">
          {personal.crewSellable && (
            <div role="radiogroup" aria-label="Crew amount a month" className="flex flex-wrap gap-2">
              {amounts.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={picked === c} onClick={() => setPicked(c)} className={chipClasses(picked === c)}>
                  {money(c)}
                </button>
              ))}
            </div>
          )}
          <button type="button" className={buttonClasses('primary', 'md', 'w-full justify-center')} onClick={join} disabled={pending}>
            {personal.crewSellable ? `Join the Crew, ${money(picked)} a month` : 'Join the Crew free during the beta'}
          </button>
          {error && (
            <p role="alert" className="text-body-sm text-danger">
              {error}
            </p>
          )}
        </div>
      ) : (
        <>
          <Link className={buttonClasses('secondary', 'md', 'w-full justify-center')} href="/circles">
            Find your Circle
          </Link>
          {(personal.crewSellable || personal.betaOpen) && (
            <button type="button" onClick={() => setOpen(true)} className="self-center text-body-sm font-bold text-primary-strong underline underline-offset-4">
              Or join the Crew, from {money(from)} a month →
            </button>
          )}
        </>
      )}
      <Ticks points={['RSVP and join Circles', 'Your own profile', 'Open a Space, free']} />
    </Card>
  )
}
