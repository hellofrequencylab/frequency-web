// The /pricing BODY on the Frequency design (templates/website/Pricing.html), picked by the route when
// SITE_DESIGN is 'frequency'. The shell lane owns the kit root, header, footer, FX and side state; this
// is the page between them.
//
// 🔴 NOTHING HERE IS TYPED MONEY. Every plan card, price, billing line, rate line and CTA reads off the
// Offering model the DAWN page reads (lib/pricing/pricing-grid.ts, from the operator-set catalog); the
// matrix is spaceFeatureGrid; the questions are the same pricingFaq the FAQPage schema emits; the plan
// argument is PLAN_STORY. Each card's CTA is `offering.cta` verbatim, so the links into checkout are the
// DAWN page's links, unchanged (docs/CHECKOUT.md).
//
// THREE PLANS UP FRONT (owner 2026-12-02, "3 pricing tiers that are super simple, with addons in deeper
// menus"), ON ONE LADDER (owner 2026-12-02, "make this more of a primary experience ... This is a vibe.
// Build it"). The page opens on four steps, Member (always free), Crew, Business and Collective, every price
// on screen at once, Business recommended and open. A tap on a step, or on an "I want to" chip, opens that
// plan's card under the ladder (plan-ladder.tsx). The scroll-locked walk-through it grew from is gone. Non
// Profit is a switch that swaps verified prices onto Business. Network, the add-ons, the full feature grid
// and the Collective or Network explainer sit below. The Founding Year rides the Business and Collective
// cards (the Yearly switch shows it, and is the default while it sells).
import Link from 'next/link'
import type { ReactNode } from 'react'
import { KeepGoing } from '@/components/frequency/site/shell/keep-going'
import '@/app/themes/active/site-pages-b'
import '@/app/themes/active/site-pages-story'
import { PLAN_STORY } from '@/lib/pricing/plan-story'
import { NETWORK_PLAN } from '@/lib/pricing/plans'
import type { AddOnGroups } from '@/lib/pricing/pricing-addons'
import { COLLECTIVE_PARTNER_CAP, type FeatureGrid, type Offering } from '@/lib/pricing/pricing-grid'
import { FOUNDING_YEAR, FOUNDING_YEAR_REFUND_LINE, FOUNDING_YEAR_SETUP_LINE } from '@/lib/billing/founding-year'
import { OWN_AUDIENCE_BPS, yearlyFromMonthly } from '@/lib/billing/pricing-keys'
import { COLLECTIVE_FOUNDING_ENDS_LABEL } from '@/lib/pricing/beta'
import { foundingStartHref } from '@/lib/pricing/founding-links'
import { bocBonusLabel, bocBonusLive, bocBonusStage, BOC_PRICE } from '@/lib/courses/boc-offer'
import { CREATOR_CALL_LABEL, CREATOR_CALL_URL } from '@/lib/events/creator-call'
import { splitPrice } from './split-price'
import { CrewNudge, CrewScope, CrewSwitch, NonprofitScope, NonprofitSwitch, PeriodNudge, PlanPeriodScope, PlanPeriodSwitch } from './plan-period'
import { MotionLinks, OwnersMotion } from './plan-motion'
import { ladderPanelId, ladderTabId, type LadderStepId } from './ladder-ids'
import { PlanLadder, type LadderStep } from './plan-ladder'
import { CrewCheckout } from './crew-checkout'
import { FoundingClaim, type ClaimInfo } from './founding-claim'
import { PricingAddOns } from './pricing-addons'
import { photoBg, photoImg } from '../shared/parts'
import { PhotoBgPreload } from '../shared/photo-bg-preload'

// The hero still, preloaded from the HTML so it is not found last (SCAN-1265).
const HERO_PHOTO = '/brand/frequency/photos/day-park-yoga.jpg'

export { splitPrice }

type Faq = { q: string; a: string }[]

/** The reference's card hues, in ladder order. Tokens only. */
const HUES = ['var(--fq-x-aqua-neon)', 'var(--fq-x-sun-neon)', 'var(--fq-x-sky-neon)', 'var(--fq-x-magenta-neon)']

/** The page's photos (owner 2026-11-04, "make each a different layout"): real gatherings, each used once,
 *  none of them the hero's. Layout styles: app/themes/frequency/site-pages-story.css (.pb-people, .pb-photo,
 *  .pb-faq). The plan cards keep every class the tests pin; they gain only the tier orb. */
const PHOTOS = {
  spaces: '/brand/frequency/photos/night-string-lights-web.jpg',
  faq: '/brand/frequency/photos/gathering-14.jpg',
  faqAlt: 'A small group sitting on blankets on the beach in a loose circle around a gong',
}

/** The three cards the page opens on, in the order they stand (owner 2026-12-14: "break it down to member, business,
 *  and collective"). Members are always free; Crew is not a step of its own but a switch on the Member card. */
export const FRONT_PLANS = ['member', 'business', 'collective'] as const

/** The ladder's three steps, the same three cards. */
const LADDER_PLANS = FRONT_PLANS

/** Each step's hue (tokens only). Crew wears the Member card's hue, since it opens from that card. */
const LADDER_HUE: Record<LadderStepId, string> = {
  member: HUES[0]!,
  business: HUES[1]!,
  collective: HUES[2]!,
}

/** The Crew card's hue when the Member card flips to it. */
const CREW_HUE = HUES[0]!

/** The doors in one line (owner ruling 2026-12-12, LIVE-3672): every paid plan has every tool; they differ by
 *  size and selling. Copy only, no figures. */
const DOORS_LINE =
  'Members are always free. Business and Collective carry every tool, Vera included: Business adds selling and room to grow, and Collective links partner groups. Want to back the work? Join Crew from the Member card, at any amount you like.'

/** The five jobs every paid plan does, the same five /features is built on (LIVE-3673). Copy only. */
const FIVE_JOBS: readonly { name: string; tools: string }[] = [
  { name: 'Be found', tools: 'Your Space page, a website and themes, Spotlight, listings, short links and QR codes.' },
  { name: 'Gather', tools: 'Events and series, RSVPs and check-in, Circles, hosts and your calendar.' },
  { name: 'Teach and guide', tools: 'Journeys, Practices, courses and Programs.' },
  { name: 'Get paid', tools: 'Tips and donations with Crew. Tickets, memberships, bookings and a shop on Business.' },
  { name: 'Keep in touch', tools: 'Contacts and CRM, email and automations, Conversations, and Vera.' },
]

/** What each step says on the ladder, and the chip that routes a person who is not sure. Copy only. */
const LADDER_COPY: Record<LadderStepId, { job: string; want: string }> = {
  member: { job: 'Join Circles and Events near you. Always free.', want: 'join a community' },
  business: { job: 'Sell tickets, memberships and a shop.', want: 'sell tickets or memberships' },
  collective: { job: 'Grow together with partner Spaces.', want: 'run several Spaces together' },
}

/** The public Founding Year offer (owner 2026-12-01: "Public Founding section on /pricing"). Every figure is
 *  read from FOUNDING_YEAR; the page passes it only while the offer sells and a seat is left. Since the
 *  three-plan strip-down (owner 2026-12-02) it rides ON the Business and Collective cards, marked as beta
 *  pricing, and the seat count sits beside it. */
export interface FoundingSectionView {
  /** Seats left of the 150, or null when the count could not be read (the line then names the cap). */
  seatsLeft: number | null
}

/** The Founding clock, the Founding Year's deadline (owner 2026-12-03: "a sense of urgency", and the card
 *  "Founding seats close Jan 31"). Read by the route at render; null once the offer stops selling. Real dates only. */
export interface CreatorBetaView {
  /** The last day a Founder seat can be claimed, as people read it ("January 31"). */
  endsLabel: string
  /** Whole days left, today included. */
  daysLeft: number
}

function dollarsFromCents(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: cents % 100 ? 2 : 0, minimumFractionDigits: cents % 100 ? 2 : 0 })}`
}

/** The cents in a display label ("$490/yr" is 49000), or null when it carries no figure. Read, never priced. */
function centsOf(label: string | null | undefined): number | null {
  const m = label?.match(/\$([\d,]+(?:\.\d{1,2})?)/)
  return m ? Math.round(Number(m[1]!.replace(/,/g, '')) * 100) : null
}

/** The last day a Founding seat can be claimed, as people read it (the sale closes when the paid year starts). */
const FOUNDING_CLOSES_LABEL = `${COLLECTIVE_FOUNDING_ENDS_LABEL}, 2027`

/** The Founding Year price per plan, read from FOUNDING_YEAR (never typed). */
const FOUNDING_PRICE = { business: FOUNDING_YEAR.priceCents.business, collective: FOUNDING_YEAR.priceCents.collective } as const

/** The Founding Year includes the course in two stages (owner card 2026-12-11, "Founding Year, two stages"): the live
 *  run when paid by December 31, then the recordings and a seat in the next live run through January 31. Drops off by
 *  itself after. The live seat count is no longer shown (owner card 2026-12-11: no seat counter on /pricing). */
function bocLine(): string | null {
  if (!bocBonusLive()) return null
  return bocBonusStage() === 'live'
    ? `Pay by December 31 and The Business of Community (${BOC_PRICE}) is included, live from January 7.`
    : `The Business of Community (${BOC_PRICE}) recordings and a seat in its next live run are included.`
}

/** A CSS custom property on a style prop. React types only know the standard properties. */
function vars(v: Record<string, string | number>): React.CSSProperties {
  return v as React.CSSProperties
}

/** The beta-price box on a card, for one billing period. */
interface OfferBox {
  tag: string
  lines: string[]
}

/** A price shown as a deal (owner 2026-12-03: "If you hide the price the deal isn't a deal ... Demonstrate the
 *  value"): the regular price, struck, then what a Founder pays, then what that saves. Every figure is read off the
 *  catalog, FOUNDING_YEAR or FOUNDING_MONTH; nothing is typed. */
interface Deal {
  /** What the price is called ("Founder price", "Founding Year"). */
  name: string
  /** The regular price a person would otherwise pay, struck ("$149/mo"). */
  regular: string
  /** What a Founder pays ("$99/mo", "$0"). */
  price: string
  /** Words after the figure ("through January 31"). */
  until?: string
  /** The value, one row each: what it saves, what comes after, what is included. */
  rows: [string, string][]
  /** The one line under the price on the ladder step. */
  step: string
  /** A prepaid year as a month (owner card 2026-12-16, "Plans first, offer band, no switch"): with no Monthly switch
   *  while the Year sells, the step says what the Year comes to a month, and when it starts. */
  perMonth?: string
}

/** What one plan card shows. Every plan card on the page renders through it. */
interface PlanCardView {
  id: string
  name: string
  who: string
  price: string
  /** The yearly price, shown when the switch is on Yearly. Absent (free): the monthly price stands for both. */
  yearly?: string | null
  /** The struck price beside the figure, per period: the list price under a beta price, or twelve months beside
   *  a yearly price that saves. */
  was?: { month?: string | null; year?: string | null }
  /** Short bullets: what you get. Five at most. */
  points: string[]
  /** The fine print under the bullets: fees, trial, how it bills. */
  fine: string[]
  /** The beta-price box, per period, while the beta offer runs. */
  offer?: { month?: OfferBox | null; year?: OfferBox | null }
  /** The price as a deal, per period, when there is a regular price to set it against. */
  deal?: { month?: Deal | null; year?: Deal | null }
  /** The ladder step's line under a price that is not a deal ("Always free"). */
  note?: string
  cta?: { label: string; href: string }
  /** The button while the switch is on Yearly, when it differs (a Founding Year claims a seat). */
  ctaYear?: { label: string; href: string }
  /** The on-page checkout behind a Founding button, per period (owner 2026-12-17, single page checkout on /pricing). */
  claim?: { month?: ClaimInfo | null; year?: ClaimInfo | null }
  /** The yearly prompt under a monthly price ("Pay yearly and save $147"). */
  save?: string | null
  featured?: boolean
  hue: string
  /** The amounts a Crew card offers to back the work, in place of a price. Read from catalog.pwyw, never typed. */
  amounts?: { cents: number[]; suggested: number; minCents: number }
  /** A small control at the foot of the card's left side (the Crew switch on the Member card). */
  extra?: ReactNode
}

/** What a seller pays on a sale to their own people, read from the fee module, never typed. */
const OWN_AUDIENCE_RATE = `${OWN_AUDIENCE_BPS / 100}%`

/** What each plan gets you, in short bullets a person can scan. Copy only: every figure is read from the offering,
 *  the partner cap or the Network plan. Selling is the one wall between Crew and Business (ADR-1978). */
function bullets(o: Offering): string[] {
  switch (o.id) {
    case 'member':
      return ['Find Circles and Events near you', 'RSVP and show up, free', 'Host a Circle, or open a Space free']
    case 'crew':
      return ['Back the people and the work behind Frequency', 'A Crew mark on your profile', 'Donations and tips on your Space', 'Every amount gets the same Crew']
    case 'business':
    case 'nonprofit':
      return [
        'Every tool, with room to grow',
        'Paid tickets and memberships',
        'A shop and booking deposits',
        `${OWN_AUDIENCE_RATE} on your own people`,
        ...(o.id === 'nonprofit' ? ['Donations built in, no finder’s fee'] : []),
      ]
    case 'collective':
      return ['Everything in Business', `Link up to ${COLLECTIVE_PARTNER_CAP} partner Spaces`, 'A shared calendar and cross-listed Circles', 'A custom domain included']
    case 'network':
      return [
        'One membership that works in every chapter',
        'Central admins who see the whole network',
        'A leader runs each chapter',
        `${NETWORK_PLAN.includedChapters} chapters to start, up to ${NETWORK_PLAN.maxChapters}`,
      ]
    default:
      return []
  }
}

/** The fine print: how it bills, the fee on an introduced customer, the trial. Read off the offering. */
function finePrint(o: Offering): string[] {
  if (o.id === 'member') return [o.billing]
  if (o.id === 'crew') return ['Crew is a thank you, never a fee. Membership stays free either way.']
  const fee = o.findersFee ? `${o.findersFee} on a customer Frequency introduces. Your own people: ${OWN_AUDIENCE_RATE} ${PLAN_STORY.plusProcessing}.` : `No finder’s fee. Your own people: ${OWN_AUDIENCE_RATE} ${PLAN_STORY.plusProcessing}.`
  return [fee, ...(o.trial ? [o.trial] : [])]
}

/** "Pay yearly and save $X", from the card's own two figures. Null when yearly saves nothing. */
function saveLine(monthlyCents: number, yearlyLabel: string | null | undefined, lead = 'Pay yearly'): string | null {
  const year = centsOf(yearlyLabel)
  if (!year || monthlyCents <= 0) return null
  const saved = monthlyCents * 12 - year
  return saved > 0 ? `${lead} and save ${dollarsFromCents(saved)}` : null
}

/** Where a Founder seat is claimed: the session-free /pricing/founding/<plan> door (LIVE-2645). */
const CLAIM_HREF = { business: foundingStartHref('business'), collective: foundingStartHref('collective') } as const

/** The ladder line under a price that is not a deal. Copy only. */
const STEP_NOTE: Record<string, string> = { member: 'Always free', nonprofit: 'Verified non profits' }

/** The deals a catalog list price makes on its own (Collective's $149 list under its $99 Founding intro): the
 *  monthly against the list, and the yearly against the list's own yearly. Null without a list price. */
function listDeals(o: Offering): { month: Deal; year: Deal | null } | null {
  const list = centsOf(o.listAnchor)
  if (!list || list <= o.monthlyCents) return null
  const perMonth = list - o.monthlyCents
  const month: Deal = {
    name: 'Founding price',
    regular: `${o.listAnchor}/mo`,
    price: o.monthly,
    rows: [
      ['You save', `${dollarsFromCents(perMonth)} a month, ${dollarsFromCents(perMonth * 12)} a year`],
      // Only a paid Founding Year locks a price (owner 2026-12-03), so monthly says how to get the lock.
      ['Lock it', 'Pay for the Founding Year to lock your price'],
    ],
    step: `Save ${dollarsFromCents(perMonth * 12)} a year`,
  }
  const yearCents = centsOf(o.yearly)
  const listYear = yearlyFromMonthly(list)
  const year: Deal | null =
    o.yearly && yearCents && listYear > yearCents
      ? {
          name: 'Business, free until February 1',
          regular: `${dollarsFromCents(listYear)}/yr`,
          price: o.yearly,
          rows: [
            ['You save', `${dollarsFromCents(listYear - yearCents)} a year`],
          ],
          step: `Save ${dollarsFromCents(listYear - yearCents)} a year`,
        }
      : null
  return { month, year }
}

/** A plan card's view. While the Founding offer sells, Business and Collective carry the beta price: Monthly Business
 *  is the Founding Business (free through January 31, then the monthly price, LIVE-2952) and Yearly is the Founding Year. Each
 *  beta price is shown as a deal: the regular price struck, the Founder price, and what it saves. */
function cardView(o: Offering, hue: string, founding: FoundingSectionView | null): PlanCardView {
  const plan = o.id === 'business' || o.id === 'collective' ? o.id : null
  const claim = Boolean(founding && plan)
  const fromList = listDeals(o)
  const base: PlanCardView = {
    id: o.id,
    name: o.label,
    who: o.tagline,
    price: o.monthly,
    yearly: o.yearly,
    was: { month: fromList ? null : o.listAnchor ? `${o.listAnchor}/mo` : null, year: null },
    points: bullets(o),
    fine: finePrint(o),
    cta: o.cta,
    save: saveLine(o.monthlyCents, o.yearly),
    featured: o.featured,
    hue,
    deal: fromList ? { month: fromList.month, year: fromList.year } : undefined,
    note: STEP_NOTE[o.id],
  }
  // A beta note the catalog carries with no list price to set it against (Network's founding offer).
  if (!claim && !fromList && o.betaNote && o.monthlyCents > 0) {
    // The tag already says "Founding offer", so the line does not say it twice.
    const line = o.betaNote.replace(/^Founding offer:\s*(.)/, (_m, c: string) => c.toUpperCase())
    base.offer = { month: { tag: 'Founding offer', lines: [line] }, year: { tag: 'Founding offer', lines: [line] } }
  }
  if (!claim || !plan || !founding) return base

  const foundingCents = FOUNDING_PRICE[plan]
  const renewCents = FOUNDING_YEAR.renewalCents[plan]
  // MONTHLY FIRST (owner card 2026-12-17, "Build the mock as shown", LIVE-4480): every big figure is a monthly figure. The
  // Founding Year reads as its price a month against the regular monthly price struck, and its total ($441, $990) shows
  // once, small, as what is billed. A yearly total up front read as sticker shock.
  const regularMonth = centsOf(o.listAnchor) ?? o.monthlyCents
  const yearMonth = Math.round(foundingCents / 12)
  const saved = regularMonth * 12 - foundingCents
  const billed = `Billed ${dollarsFromCents(foundingCents)} once`
  const closes = `Claim by ${FOUNDING_CLOSES_LABEL}.`
  const bonus = plan === 'business' ? bocBonusLabel() : null
  const boc = bonus ? [['Included', bonus] as [string, string]] : []
  const yearDeal: Deal = {
    name: 'Founding Year',
    regular: `${dollarsFromCents(regularMonth)}/mo`,
    price: `${dollarsFromCents(yearMonth)}/mo`,
    rows: [
      ['Billed', `${dollarsFromCents(foundingCents)} once, for ${FOUNDING_YEAR.yearStartsLabel} to ${FOUNDING_YEAR.yearEndsLabel}`],
      ...(saved > 0 ? [['You save', `${dollarsFromCents(saved)} on the year`] as [string, string]] : []),
      ...boc,
      // Paying the Founding Year is what locks the price (owner 2026-12-03).
      ['Then', `${dollarsFromCents(renewCents)} a year, locked while you keep the plan`],
      ['Finder’s fee', `None through ${FOUNDING_YEAR.yearEndsLabel}`],
      ['Setup', FOUNDING_YEAR_SETUP_LINE],
      ['Refund', FOUNDING_YEAR_REFUND_LINE],
    ],
    step: saved > 0 ? `${billed}. Save ${dollarsFromCents(saved)}.` : `${billed}.`,
  }
  const claimSeat = { label: 'Claim a Founding Year seat', href: CLAIM_HREF[plan] }
  // SINGLE PAGE CHECKOUT (owner 2026-12-17 01:39Z): the button opens a box on this page that says what is charged and
  // when, then takes the email and the card. Its facts are the deal's own rows, so the box and the card never differ.
  const yearClaim: ClaimInfo = {
    plan,
    period: 'year',
    today: `${dollarsFromCents(foundingCents)} today, once, for the whole year. That is ${dollarsFromCents(yearMonth)} a month.`,
    rows: yearDeal.rows,
    priceLabel: `${dollarsFromCents(foundingCents)} for the year`,
    payLabel: `Pay ${dollarsFromCents(foundingCents)} and claim my seat`,
  }
  const view: PlanCardView = {
    ...base,
    yearly: yearDeal.price,
    was: { month: null, year: null },
    ctaYear: claimSeat,
    offer: { month: null, year: { tag: 'Founding Year', lines: [closes] } },
    deal: { month: null, year: yearDeal },
    claim: { month: null, year: yearClaim },
  }
  // The ordinary fine print (a 14-day trial, a finder's fee) would contradict the offer beside it (funnel scan
  // 2026-12-03). Only the own-people line still holds.
  view.fine = [`Your own people: ${OWN_AUDIENCE_RATE} ${PLAN_STORY.plusProcessing}.`]
  if (plan === 'business') {
    // Monthly Business is a real choice again (owner card 2026-12-17): the regular monthly price, the first charge on
    // February 1, the on-page monthly checkout. The Founding Year is offered inside the card as the saving it is.
    view.note = `First charge ${FOUNDING_YEAR.yearStartsLabel.replace(/, \d{4}$/, '')}. Cancel anytime.`
    view.cta = { label: 'Start Business', href: foundingStartHref('business', 'month') }
    view.save = `Or ${dollarsFromCents(yearMonth)} a month with the Founding Year`
    const firstCharge = FOUNDING_YEAR.yearStartsLabel.replace(/, \d{4}$/, '')
    view.claim = {
      ...view.claim,
      month: {
        plan,
        period: 'month',
        today: `${dollarsFromCents(0)} today. ${dollarsFromCents(o.monthlyCents)} a month from ${firstCharge}.`,
        rows: [
          ['Today', `Nothing. Business is free for everyone until ${FOUNDING_YEAR.yearStartsLabel}`],
          ['Then', `${dollarsFromCents(o.monthlyCents)} a month, starting ${FOUNDING_YEAR.yearStartsLabel}`],
          ['Cancel', `Anytime. Cancel before ${firstCharge} and nothing is charged`],
          ['Setup', FOUNDING_YEAR_SETUP_LINE],
        ],
        priceLabel: `${dollarsFromCents(0)} today, then ${dollarsFromCents(o.monthlyCents)} a month`,
        payLabel: 'Save my card and start Business',
      },
    }
  } else {
    // Collective has no monthly plan while the Year sells (SCAN-1639): both periods show the Year, a month at a time.
    view.deal = { month: yearDeal, year: yearDeal }
    view.offer = { month: view.offer!.year, year: view.offer!.year }
    view.cta = claimSeat
    view.claim = { month: yearClaim, year: yearClaim }
    view.save = null
  }
  return view
}

/** A card's price row. With `show`, it is one of the card's two periods and the kit CSS shows it only
 *  while the switch is on that period; without it the figure stands for both. */
function PriceBlock({ label, was, show }: { label: string; was?: string | null; show?: 'month' | 'year' }) {
  const { lead, amount, per } = splitPrice(label)
  // A figure or a one-word price ("Free") takes the display size; a phrase ("Set by the Space") steps down.
  const big = /\d/.test(amount) || !/\s/.test(amount)
  return (
    <div className={big ? 'pb-price' : 'pb-price is-text'} data-period-show={show}>
      <span className="pb-fig">
        {lead && <span className="pb-lead">{lead}</span>}
        <span className="pb-amt">{amount}</span>
        {per && <span className="pb-per">{per}</span>}
      </span>
      {was && (
        <s className="pb-was">
          <span className="sr-only">Was </span>
          {was}
        </s>
      )}
    </div>
  )
}

/** One figure on a ladder step: the lead word, the amount and its unit. With `show`, the period it belongs to. */
function StepFig({ label, show }: { label: string; show?: 'month' | 'year' }) {
  const { lead, amount, per } = splitPrice(label)
  return (
    <span className="pl-fig" data-period-show={show}>
      {lead && <small>{lead}</small>}
      <strong>{amount}</strong>
      {per && <em>{per}</em>}
    </span>
  )
}

/** A ladder step's price for one period: the regular price struck above it when it is a deal, the figure, and one
 *  line under it. Every step keeps the same three slots, so the four figures line up across the ladder. */
function StepPeriod({ view, show }: { view: PlanCardView; show?: 'month' | 'year' }) {
  const deal = show ? view.deal?.[show] : view.deal?.month
  const label = show === 'year' ? view.yearly! : view.price
  return (
    <span className="pl-pp" data-period-show={show}>
      <span className="pl-reg">
        {deal && (
          <>
            <span className="sr-only">Regular price </span>
            <s>{deal.regular}</s>
          </>
        )}
      </span>
      <StepFig label={deal ? deal.price : label} />
      <span className="pl-beta">{deal ? deal.step : (view.note ?? '')}</span>
      {deal?.perMonth && <span className="pl-month">{deal.perMonth}</span>}
    </span>
  )
}

/** A ladder step's price: the card's monthly and yearly figures, so the page's one switch flips both. */
function StepPrice({ view }: { view: PlanCardView }) {
  if (!view.yearly) return <StepPeriod view={view} />
  return (
    <>
      <StepPeriod view={view} show="month" />
      <StepPeriod view={view} show="year" />
    </>
  )
}

/** A card's price as a deal: the regular price struck, what a Founder pays, and what it saves, row by row. */
function DealBlock({ deal, show }: { deal: Deal; show?: 'month' | 'year' }) {
  const { lead, amount, per } = splitPrice(deal.price)
  return (
    <div className="pk-deal" data-period-show={show}>
      <p className="pk-reg">
        <span>Regular price</span>
        <s>{deal.regular}</s>
      </p>
      <p className="pk-you">{deal.name}</p>
      <div className="pb-price">
        <span className="pb-fig">
          {lead && <span className="pb-lead">{lead}</span>}
          <span className="pb-amt">{amount}</span>
          {per && <span className="pb-per">{per}</span>}
          {deal.until && <span className="pb-per">{deal.until}</span>}
        </span>
      </div>
      <dl className="pk-rows">
        {deal.rows.map(([k, v]) => (
          <div key={k} className={k === 'You save' ? 'is-save' : undefined}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/** A card's price for one period: the deal when there is one, else the plain price. */
function CardPrice({ view, show }: { view: PlanCardView; show: 'month' | 'year' }) {
  const deal = view.deal?.[show]
  if (deal) return <DealBlock deal={deal} show={show} />
  return <PriceBlock label={show === 'year' ? view.yearly! : view.price} was={view.was?.[show]} show={show} />
}

/** The beta-price box. */
function Offer({ box, show }: { box: OfferBox; show?: 'month' | 'year' }) {
  return (
    <div className="pk-offer" data-period-show={show}>
      <span className="pk-tag">{box.tag}</span>
      {box.lines.map((l) => (
        <p key={l}>{l}</p>
      ))}
    </div>
  )
}

/** What each card lists while the Founding Year sells (owner 2026-12-17 01:57Z, "Do a full overhaul and make it best
 *  practice"; 01:39Z "more direct and detailed"). Copy only: every figure is a constant read from the catalog. */
function cardFeatures(id: 'member' | 'crew' | 'business' | 'collective'): { lead: string | null; items: string[] } {
  switch (id) {
    case 'member':
      return {
        lead: null,
        items: ['Find Circles and Events near you', 'RSVP and show up, always free', 'Your profile, follows and messages', 'Host a Circle, or open a free Space'],
      }
    case 'crew':
      return { lead: 'Everything in Member, plus', items: ['A Crew mark on your profile', 'Back the people and the work behind Frequency', 'Every amount gets the same Crew', 'Stop any time from Billing'] }
    case 'business':
      return {
        lead: 'Everything in Member, plus',
        items: [
          'Your Space page and a multi-page website',
          'Paid tickets, memberships and bookings',
          'A shop with checkout',
          'Email campaigns, CRM and automations',
          'Vera, your AI helper, in every tool',
          `${OWN_AUDIENCE_RATE} on your own people, ${PLAN_STORY.plusProcessing}`,
          'A 15-minute setup call: we build it with you',
        ],
      }
    case 'collective':
      return {
        lead: 'Everything in Business, plus',
        items: [
          `Link up to ${COLLECTIVE_PARTNER_CAP} partner Spaces`,
          'A shared calendar and cross-listed Circles',
          'A custom domain included',
          'More seats, contacts and email sends',
        ],
      }
  }
}

/** A card's figure: the regular price struck when there is one, the price, its unit, and one line under it. */
function CardFigure({ regular, price, line, show }: { regular?: string | null; price: string; line: string; show?: 'month' | 'year' }) {
  const { lead, amount, per } = splitPrice(price)
  return (
    <div className="fc-price" data-period-show={show}>
      <p className="fc-reg">{regular ? <s><span className="sr-only">Regular price </span>{regular}</s> : null}</p>
      <p className="fc-fig">
        {lead && <span className="fc-lead">{lead}</span>}
        <b>{amount}</b>
        {per && <span className="fc-per">{per}</span>}
      </p>
      <p className="fc-line">{line}</p>
    </div>
  )
}

/** A card's button, one per period when the two differ. */
function CardCta({ view }: { view: PlanCardView }) {
  const btn = view.featured ? 'btn fq-iri-btn' : 'btn btn-ghost fq-iri-rim'
  if (view.cta && view.ctaYear && view.ctaYear.href !== view.cta.href)
    return (
      <>
        <span className="pl-go-one" data-period-show="month">
          <PlanCta cta={view.cta} claim={view.claim?.month} className={btn} />
        </span>
        <span className="pl-go-one" data-period-show="year">
          <PlanCta cta={view.ctaYear} claim={view.claim?.year} className={btn} />
        </span>
      </>
    )
  return view.cta ? <PlanCta cta={view.cta} claim={view.claim?.month ?? view.claim?.year} className={btn} /> : null
}

/** One card's feature list. */
function CardFeatures({ id }: { id: 'member' | 'crew' | 'business' | 'collective' }) {
  const f = cardFeatures(id)
  return (
    <div className="fc-feats">
      {f.lead && <p className="fc-lead-in">{f.lead}:</p>}
      <ul>
        {f.items.map((t) => (
          <li key={t}>
            <span className="pk-tick" aria-hidden="true" />
            {t}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** THE THREE CARDS IN THE HERO (owner 2026-12-17 01:56Z, "The pricing boxes need to be in the hero", and 01:57Z "Do a full
 *  overhaul and make it best practice", LIVE-4483). The layout every good SaaS pricing page shares: one row of cards,
 *  each with the same four rows (name and who it is for, one price with one line under it, one button, what you get), so
 *  the prices and the buttons line up across the row (CSS subgrid). One price per card per period: Monthly is the
 *  monthly price, Founding Year is the Year a month at a time with the regular price struck. Collective sells only the
 *  Year while it is open, and says so on the card. The Member card carries a Join Crew switch that turns the card into
 *  Crew pricing and its checkout (owner 01:56Z). */
function FoundingCards({
  member,
  crew,
  business,
  collective,
  nonprofit,
  crewAmounts,
  founding,
}: {
  member: Offering | null
  crew: Offering | null
  business: Offering | null
  collective: Offering | null
  nonprofit: Offering | null
  crewAmounts: { cents: number[]; suggested: number; minCents: number } | null
  founding: FoundingSectionView
}) {
  const crewFrom = crewAmounts && crewAmounts.cents.length ? Math.min(...crewAmounts.cents) : null
  const bv = business ? cardView(business, LADDER_HUE.business, founding) : null
  const cv = collective ? cardView(collective, LADDER_HUE.collective, founding) : null
  const npv = nonprofit ? { ...cardView(nonprofit, LADDER_HUE.business, null), featured: true } : null
  return (
    <CrewScope>
      <div className="fc-row" id="plans" role="list" aria-label="Plans">
        {member && (
          <article className="fc-card" role="listitem" style={vars({ '--fq-pc': LADDER_HUE.member })}>
            <header className="fc-head">
              <h2 className="fc-name">
                <span className="pb-np" data-crew-show="off">Member</span>
                <span className="pb-np" data-crew-show="on">Crew</span>
              </h2>
              <p className="fc-who">
                <span className="pb-np" data-crew-show="off">Join Circles and Events near you.</span>
                <span className="pb-np" data-crew-show="on">Back the work behind Frequency, at any amount.</span>
              </p>
              {crew && crewAmounts && <CrewSwitch label="Join Crew" />}
            </header>
            <div className="fc-pricebox">
              <span className="pb-np" data-crew-show="off">
                <CardFigure price="Free" line="Always free. No card." />
              </span>
              <span className="pb-np" data-crew-show="on">
                <CardFigure price={crewFrom ? `from ${dollarsFromCents(crewFrom)}/mo` : 'Your pick'} line="A monthly amount you pick. Monthly only." />
              </span>
            </div>
            <div className="fc-go">
              <span className="pb-np" data-crew-show="off">
                <Link className="btn btn-ghost fq-iri-rim" href={member.cta?.href ?? '/join'}>
                  {member.cta?.label ?? 'Join free'}
                </Link>
              </span>
              {crewAmounts && (
                <span className="pb-np" data-crew-show="on">
                  <CrewCheckout amounts={crewAmounts} />
                </span>
              )}
            </div>
            <span className="pb-np" data-crew-show="off">
              <CardFeatures id="member" />
            </span>
            <span className="pb-np" data-crew-show="on">
              <CardFeatures id="crew" />
            </span>
          </article>
        )}
        {bv && business && (
          <article className="fc-card is-feat fq-iri-rim" role="listitem" style={vars({ '--fq-pc': LADDER_HUE.business })}>
            <span className="fc-flag">Most popular</span>
            <header className="fc-head">
              <h2 className="fc-name">Business</h2>
              <p className="fc-who">Sell tickets, memberships, bookings and a shop.</p>
            </header>
            <div className="fc-pricebox">
              <span className="pb-np" data-np-show="off">
                <CardFigure price={bv.price} line={bv.note ?? ''} show="month" />
                {bv.deal?.year && <CardFigure regular={bv.deal.year.regular} price={bv.deal.year.price} line={bv.deal.year.step} show="year" />}
              </span>
              {npv && (
                <span className="pb-np" data-np-show="on">
                  <CardFigure price={npv.price} line="Verified non profits." show="month" />
                  <CardFigure price={npv.yearly ?? npv.price} line="Verified non profits." show="year" />
                </span>
              )}
            </div>
            <div className="fc-go">
              <span className="pb-np" data-np-show="off">
                <CardCta view={bv} />
              </span>
              {npv && (
                <span className="pb-np" data-np-show="on">
                  <CardCta view={npv} />
                </span>
              )}
            </div>
            <CardFeatures id="business" />
          </article>
        )}
        {cv && collective && cv.deal?.year && (
          <article className="fc-card" role="listitem" style={vars({ '--fq-pc': LADDER_HUE.collective })}>
            <header className="fc-head">
              <h2 className="fc-name">Collective</h2>
              <p className="fc-who">Grow together with partner Spaces.</p>
            </header>
            <div className="fc-pricebox">
              <CardFigure regular={cv.deal.year.regular} price={cv.deal.year.price} line={`Founding Year only. ${cv.deal.year.step}`} />
            </div>
            <div className="fc-go">
              <CardCta view={cv} />
            </div>
            <CardFeatures id="collective" />
          </article>
        )}
      </div>
    </CrewScope>
  )
}

/** A plan's button: a Founding plan opens its checkout box on this page (owner 2026-12-17, single page checkout);
 *  every other plan keeps its link. */
function PlanCta({ cta, claim, className }: { cta: { label: string; href: string }; claim?: ClaimInfo | null; className: string }) {
  if (claim) return <FoundingClaim label={cta.label} className={className} href={cta.href} claim={claim} />
  return (
    <Link className={className} href={cta.href}>
      {cta.label}
    </Link>
  )
}

/** One plan card: a left side that says what you get (name, bullets, fine print) and a right side that sells it
 *  (price, the beta box, the button, the yearly prompt). On a narrow card the two stack. The featured plan, read off
 *  `Offering.featured`, wears the kit's iridescent rim and the "Recommended" flag. */
function PlanCard({ view }: { view: PlanCardView }) {
  // Every card's button is the one thing to do on it, so it is the primary button (only one card shows at a time).
  const btn = 'btn fq-iri-btn'
  const pair = Boolean(view.yearly)
  return (
    <div className={`pop pb-plan pk${view.featured ? ' is-feat' : ''}`} style={vars({ '--fq-pc': view.hue })}>
      <span className="pglow" />
      <article className={`pc pb-pc pk-card${view.featured ? ' fq-iri-rim' : ''}`}>
        <div className="pk-main">
          <header className="pb-head">
            <div className="pb-top">
              <span className="pb-orb" aria-hidden="true" />
              <h3>{view.name}</h3>
              {view.featured && <span className="pb-flag">Recommended</span>}
            </div>
            <p className="pb-who">{view.who}</p>
          </header>
          <ul className="pk-pts">
            {view.points.map((p) => (
              <li key={p}>
                <span className="pk-tick" aria-hidden="true" />
                {p}
              </li>
            ))}
          </ul>
          {view.fine.length > 0 && (
            <div className="pk-fine">
              {view.fine.map((f) => (
                <p key={f}>{f}</p>
              ))}
            </div>
          )}
          {view.extra}
        </div>
        <div className="pk-buy">
          {view.amounts ? (
            // The Crew card sells right here (owner 2026-12-16): a monthly amount and the card form (Crew is monthly only).
            <CrewCheckout amounts={view.amounts} />
          ) : pair ? (
            <>
              <CardPrice view={view} show="month" />
              <CardPrice view={view} show="year" />
            </>
          ) : (
            <PriceBlock label={view.price} />
          )}
          {pair && (view.offer?.month || view.offer?.year) && (
            <>
              {view.offer?.month ? <Offer box={view.offer.month} show="month" /> : <span className="pk-offer is-none" data-period-show="month" />}
              {view.offer?.year ? <Offer box={view.offer.year} show="year" /> : <span className="pk-offer is-none" data-period-show="year" />}
            </>
          )}
          <div className="pb-cta" hidden={view.amounts ? true : undefined}>
            {view.amounts ? null : view.cta && view.ctaYear ? (
              <>
                <span className="pl-go-one" data-period-show="month">
                  <PlanCta cta={view.cta} claim={view.claim?.month} className={btn} />
                </span>
                <span className="pl-go-one" data-period-show="year">
                  <PlanCta cta={view.ctaYear} claim={view.claim?.year} className={btn} />
                </span>
              </>
            ) : (
              view.cta && <PlanCta cta={view.cta} claim={view.claim?.month ?? view.claim?.year} className={btn} />
            )}
          </div>
          {pair && (
            <>
              {view.save ? <PeriodNudge to="year" label={view.save} show="month" /> : <span className="pk-nudge is-none" data-period-show="month" />}
              {/* One offer in both periods (Business, Collective): switching to Monthly would show the same Year. */}
              {view.cta?.href === view.ctaYear?.href ? (
                <span className="pk-nudge is-none" data-period-show="year" />
              ) : (
                <PeriodNudge to="month" label="Or pay monthly" show="year" />
              )}
            </>
          )}
        </div>
      </article>
    </div>
  )
}

/** One matrix cell: ✓ for yes, – for no, the phrase for a value. The full phrase rides along for a
 *  screen reader, so a row reads on its own. `feat` tints the featured plan's column. */
function Cell({ kind, text, feat }: { kind: 'yes' | 'no' | 'value'; text: string; feat?: boolean }) {
  const f = feat ? ' is-feat' : ''
  if (kind === 'yes')
    return (
      <td className={`c y${f}`}>
        <span aria-hidden="true">✓</span>
        <span className="sr-only">{text}</span>
      </td>
    )
  if (kind === 'no')
    return (
      <td className={`c no${f}`}>
        <span aria-hidden="true">–</span>
        <span className="sr-only">{text}</span>
      </td>
    )
  return <td className={`c pb-v${f}`}>{text}</td>
}

/** The grid columns the page compares, in front-card order: Crew (its own column, the Space a billed
 *  Crew owner runs: every tool, free Space limits, ADR-2006, LIVE-3601), Business and Collective. Every
 *  other column stays in the model for the add-on and Network sections; the page compares only what it
 *  sells up front. */
const GRID_COLUMNS: { id: string; label?: string }[] = [{ id: 'free', label: 'Member' }, { id: 'business' }, { id: 'collective' }]

export function FrequencyPricing({
  members,
  spaces,
  grid,
  faq,
  yearlyNote,
  addOns,
  founding = null,
  beta = null,
  crewAmounts = null,
}: {
  members: Offering[]
  spaces: Offering[]
  grid: FeatureGrid
  faq: Faq
  /** The yearly line under the Monthly / Yearly switch (annualDiscountNote), so the page never states
   *  a discount the charge does not apply. */
  yearlyNote: string
  /** Every add-on and included extra with its price (lib/pricing/pricing-addons.ts). */
  addOns: AddOnGroups
  /** The Founding Year offer, or null once it no longer sells. */
  founding?: FoundingSectionView | null
  /** The Creator Beta clock, or null once it is over. */
  beta?: CreatorBetaView | null
  /** The Crew amounts (catalog.pwyw presets and the pre-picked one), read by the route. */
  crewAmounts?: { cents: number[]; suggested: number; minCents: number } | null
}) {
  const byId = new Map([...members, ...spaces].map((o) => [o.id, o]))
  const ladderPlans = LADDER_PLANS.map((id) => byId.get(id)).filter((o): o is Offering => Boolean(o))
  const front = ladderPlans
  const crew = byId.get('crew') ?? null
  const nonprofit = byId.get('nonprofit') ?? null
  const network = byId.get('network') ?? null
  const business = byId.get('business') ?? null
  const featId = front.find((o) => o.featured)?.id
  const crewMinCents = crewAmounts && crewAmounts.cents.length ? Math.min(...crewAmounts.cents) : null
  // The ladder's steps: each step's price is the card's own price (the beta price behind it while it sells).
  const ladder: LadderStep[] = ladderPlans.map((o) => {
    const id = o.id as LadderStepId
    const view = cardView(o, LADDER_HUE[id], founding)
    const price =
      id === 'business' && nonprofit ? (
        <>
          <span className="pb-np" data-np-show="off">
            <StepPrice view={view} />
          </span>
          <span className="pb-np" data-np-show="on">
            <StepPrice view={cardView(nonprofit, LADDER_HUE.business, null)} />
          </span>
        </>
      ) : id === 'member' && crew ? (
        // The Crew switch flips the step with the card (owner 2026-12-16): "Choose a price" in place of "Free".
        <>
          <span className="pb-np" data-crew-show="off">
            <StepPrice view={view} />
          </span>
          <span className="pb-np" data-crew-show="on">
            <span className="pl-pp">
              <span className="pl-reg" />
              <span className="pl-fig">
                <strong>Choose a price</strong>
              </span>
              <span className="pl-beta">A month, your pick</span>
            </span>
          </span>
        </>
      ) : (
        <StepPrice view={view} />
      )
    const tag =
      id === 'member' && crew ? (
        <span className="pl-crew-tag" data-crew-show="on">
          Join The Crew
        </span>
      ) : undefined
    // Each step's own button (owner card 2026-12-16, "Plans first, offer band, no switch"), the card's own CTA. The Non
    // Profit and Crew switches flip it with the step: verified pricing goes to the Non Profit door, and Crew pays on its card.
    const go = (v: PlanCardView, cls: string) =>
      v.cta && v.ctaYear && v.ctaYear.href !== v.cta.href ? (
        <>
          <span className="pl-go-one" data-period-show="month">
            <PlanCta cta={v.cta} claim={v.claim?.month} className={cls} />
          </span>
          <span className="pl-go-one" data-period-show="year">
            <PlanCta cta={v.ctaYear} claim={v.claim?.year} className={cls} />
          </span>
        </>
      ) : (
        v.cta && <PlanCta cta={v.cta} claim={v.claim?.month ?? v.claim?.year} className={cls} />
      )
    const btn = o.featured ? 'btn fq-iri-btn' : 'btn btn-ghost fq-iri-rim'
    // MONTHLY FIRST (owner card 2026-12-17, LIVE-4480): each step offers its next rung as a saving or a way in, right
    // under its own button. Business on Monthly: the Founding Year a month at a time. Member: the Crew (owner 2026-12-17,
    // "the Member needs a Crew upgrade path"), which turns the Member step into Crew and opens its card to pick an amount.
    const crewFrom = crewMinCents !== null ? `Or join the Crew, from ${dollarsFromCents(crewMinCents)} a month` : null
    const goNode =
      id === 'business' && nonprofit ? (
        <>
          <span className="pb-np" data-np-show="off">
            {go(view, btn)}
          </span>
          <span className="pb-np" data-np-show="on">
            {go(cardView(nonprofit, LADDER_HUE.business, null), btn)}
          </span>
          {view.save && view.ctaYear && (
            <span className="pb-np" data-np-show="off">
              <PeriodNudge to="year" label={view.save} show="month" />
              <span className="pk-nudge is-none" data-period-show="year" />
            </span>
          )}
        </>
      ) : id === 'member' && crew ? (
        <>
          <span className="pb-np" data-crew-show="off">
            {go(view, btn)}
            {crewFrom && <CrewNudge label={crewFrom} />}
          </span>
          <span className="pb-np" data-crew-show="on">
            <CrewNudge label="Pick your Crew amount" />
          </span>
        </>
      ) : (
        <>
          {go(view, btn)}
          {view.save && view.ctaYear && view.cta?.href !== view.ctaYear.href && (
            <>
              <PeriodNudge to="year" label={view.save} show="month" />
              <span className="pk-nudge is-none" data-period-show="year" />
            </>
          )}
        </>
      )
    return { id, name: o.label, tag, ...LADDER_COPY[id], price, hue: LADDER_HUE[id], featured: o.featured, go: goNode }
  })
  const opensOn: LadderStepId = (front.find((o) => o.featured)?.id as LadderStepId | undefined) ?? 'business'
  // The matrix compares the three front plans. Each header carries its price, read off the card it matches.
  const cols = GRID_COLUMNS.map((c) => ({ ...c, at: grid.columns.findIndex((g) => g.id === c.id) })).filter((c) => c.at >= 0)
  const colPrice = (id: string) => byId.get(id)?.monthly
  // The yearly deal in a few words for the switch ("two months free"), read off the same note.
  const yearlyBadge = /^Yearly is (.+)\.$/.exec(yearlyNote)?.[1] ?? null
  const businessMonthly = business?.monthly ?? null
  // The Founding Year a month at a time, for the hero and the switch (owner card 2026-12-17, LIVE-4480).
  const yearMonthCents = Math.round(FOUNDING_PRICE.business / 12)
  const yearSavePct = business && business.monthlyCents > 0 ? Math.round((1 - yearMonthCents / business.monthlyCents) * 100) : 0
  return (
    <>
      <PlanPeriodScope initial="month">
      <NonprofitScope>
      {/* THE PLANS ARE THE HERO (owner 2026-12-17 01:56Z, "The pricing boxes need to be in the hero"; 01:57Z "Do a full
          overhaul and make it best practice", LIVE-4483): while the Founding Year sells, the first block is a short
          headline, the Monthly / Founding Year switch, one line that is the whole Founding Year offer, and the three cards. */}
      {founding ? (
        <section className="phero pb-hero is-cards" data-screen-label="01 Hero">
          <div className="shade" />
          <div className="wrap">
            <nav className="crumbs" aria-label="Breadcrumb">
              <Link href="/">Home</Link>
              <span aria-hidden="true">/</span>
              <Link href="/spaces">For spaces</Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page">Pricing</span>
            </nav>
            <h1 className="fc-h1">Simple pricing. Free to join.</h1>
            <p className="fc-sub">
              Members are always free. Business is {business ? dollarsFromCents(business.monthlyCents) : ''} a month, or {dollarsFromCents(yearMonthCents)} a month with the Founding Year.
            </p>
            <div className="fc-ctl">
              <PlanPeriodSwitch
                note={`The Founding Year is ${dollarsFromCents(yearMonthCents)} a month, billed ${dollarsFromCents(FOUNDING_PRICE.business)} once.`}
                badge={yearSavePct > 0 ? `save ${yearSavePct}%` : null}
                yearLabel="Founding Year"
              />
            </div>
            <p className="fc-offer" id="founding" aria-label="The Founding Year">
              <b>Founding Year</b>
              {beta ? ` closes ${beta.endsLabel}${beta.daysLeft > 0 ? ` (${beta.daysLeft === 1 ? 'last day' : `${beta.daysLeft} days left`})` : ''}. ` : '. '}
              Pay once for your first year and save {yearSavePct}%. Setup call{bocBonusLive() ? ' and course' : ''} included. Full refund before{' '}
              {FOUNDING_YEAR.yearStartsLabel.replace(/, \d{4}$/, '')}.
            </p>
            <FoundingCards
              member={byId.get('member') ?? null}
              crew={crew}
              business={business}
              collective={byId.get('collective') ?? null}
              nonprofit={nonprofit}
              crewAmounts={crewAmounts}
              founding={founding}
            />
            <div className="fc-after">
              {nonprofit && <NonprofitSwitch />}
              <a href="#features">Compare every feature</a>
            </div>
          </div>
        </section>
      ) : (
      <section className="phero pb-hero" data-energy="charge" data-screen-label="01 Hero">
        <PhotoBgPreload src={HERO_PHOTO} />
        <div className="bg" style={photoBg(HERO_PHOTO)} />
        <div className="fq-aura" style={vars({ '--fq-aura-opacity': 0.3 })} />
        <div className="shade" />
        <div className="fq-grain" />
        <div className="wrap">
          <nav className="crumbs" aria-label="Breadcrumb">
            <Link href="/">Home</Link>
            <span aria-hidden="true">/</span>
            <Link href="/spaces">For spaces</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Pricing</span>
          </nav>
          {beta && (
            <a className="pb-beta-pill" href="#plans">
              <i aria-hidden="true" />
              {`Founding Year · closes ${beta.endsLabel}`}
              <em>{beta.daysLeft === 1 ? 'Last day' : `${beta.daysLeft} days left`}</em>
            </a>
          )}
          <h1 className="h-xl">
            Pick how you <em className="fq-iri-text">show up.</em>
          </h1>
          <p>{`Members are always free. Sell with Business. Grow with Collective. Your own people are always ${OWN_AUDIENCE_RATE} ${PLAN_STORY.plusProcessing}.`}</p>
          <div className="ctas">
              <a className="btn fq-iri-btn" href={CREATOR_CALL_URL}>
                {CREATOR_CALL_LABEL}
              </a>
              <a className="btn btn-ghost fq-iri-rim" href="#plans">
                See the plans
              </a>
            </div>
        </div>
      </section>
      )}

          <section className={founding ? 'sec pb-sec pb-photo is-after-cards' : 'sec pb-sec pb-photo'} id={founding ? 'what-you-get' : 'plans'} data-screen-label="02 Plans">
            <div className="pb-bgph" style={photoBg(PHOTOS.spaces)} aria-hidden="true" />
            <div className="pb-scrim" aria-hidden="true" />
            <div className="fq-grain" aria-hidden="true" />
            <div className="wrap">
              {!founding && (
                <div className="sh pb-sh-c">
                  {/* SCAN-1625: the label said "Every paid plan has every tool" over a heading that starts with Member,
                      the free door, so the page read as if Member were a paid plan. */}
                  <div className="label">
                    <b>Three doors</b>members always free
                  </div>
                  <h2 className="h-l">Member, Business or Collective.</h2>
                  <p className="pb-note">{DOORS_LINE}</p>
                </div>
              )}
              {/* MONTHLY FIRST (owner card 2026-12-17, LIVE-4480): the switch is back and the page lands on Monthly. While the
                  Founding Year sells, its other side is the Founding Year itself, a month at a time. */}
              {!founding && (
              <div className="pl-ctl">
                {founding ? (
                  <PlanPeriodSwitch
                    note={`The Founding Year is ${dollarsFromCents(yearMonthCents)} a month, billed ${dollarsFromCents(FOUNDING_PRICE.business)} once.`}
                    badge={yearSavePct > 0 ? `save ${yearSavePct}%` : null}
                    yearLabel="Founding Year"
                  />
                ) : (
                  <PlanPeriodSwitch note={yearlyNote} badge={yearlyBadge} />
                )}
                {!founding && nonprofit && <NonprofitSwitch />}
              </div>
              )}
              {!founding && (
              <CrewScope>
                <PlanLadder steps={ladder} initial={opensOn}>
                {ladderPlans.map((o) => {
                  const card = <PlanCard view={cardView(o, LADDER_HUE[o.id as LadderStepId], founding)} />
                  return (
                    <div
                      key={o.id}
                      className="pl-panel"
                      data-step={o.id}
                      role="tabpanel"
                      id={ladderPanelId(o.id as LadderStepId)}
                      aria-labelledby={ladderTabId(o.id as LadderStepId)}
                    >
                      {o.id === 'member' && crew ? (
                        // Crew opens from the Member card (owner 2026-12-14): a small switch flips the card to Crew, a
                        // fun way to back the work at any amount, and the same switch flips it back.
                        <>
                          <div className="pb-np" data-crew-show="off">
                            <PlanCard
                              view={{
                                ...cardView(o, LADDER_HUE.member, founding),
                                extra: <CrewSwitch label="Want to join Crew? Back the work, at any amount." />,
                              }}
                            />
                          </div>
                          <div className="pb-np" data-crew-show="on">
                            <PlanCard
                              view={{
                                ...cardView(crew, CREW_HUE, null),
                                // A thank you, not a plan: no monthly figure, no yearly prompt.
                                who: 'A monthly thank you that backs the work behind Frequency, at any amount you like.',
                                yearly: null,
                                save: null,
                                deal: undefined,
                                offer: undefined,
                                ...(crewAmounts ? { amounts: crewAmounts } : {}),
                                extra: <CrewSwitch label="Crew is on. Switch back to Member." />,
                              }}
                            />
                          </div>
                        </>
                      ) : o.id === 'business' && nonprofit ? (
                        // Non Profit is the Business toolkit at a verified price (a discount, not a plan), so the
                        // switch swaps it in where Business stands.
                        <>
                          <div className="pb-np" data-np-show="off">
                            {card}
                          </div>
                          <div className="pb-np" data-np-show="on">
                            <PlanCard view={{ ...cardView(nonprofit, LADDER_HUE.business, null), featured: false }} />
                          </div>
                        </>
                      ) : (
                        card
                      )}
                    </div>
                  )
                })}
                </PlanLadder>
              </CrewScope>
              )}
              {/* THE FIVE JOBS (owner ruling 2026-12-12, LIVE-3672): every paid plan has every tool, so the page names
                  what the tools are for once, here, instead of a feature list per plan. Same five as /features. */}
              <ul className="pa-grid pb-jobs" aria-label="What every paid plan does">
                {FIVE_JOBS.map((j) => (
                  <li key={j.name} className="pa-card">
                    <h4>{j.name}</h4>
                    <p className="pa-detail">{j.tools}</p>
                  </li>
                ))}
              </ul>
              <p className="pb-note pb-note-c">
                <Link href="/features">See every tool</Link>. Running chapters? <a href="#network">See Network</a>. Not sure?{' '}
                <a href={CREATOR_CALL_URL}>{CREATOR_CALL_LABEL}</a>.
              </p>
            </div>
          </section>
        </NonprofitScope>

        <section className="sec pb-sec" id="features" data-screen-label="03 Features by plan">
          <span className="st-sig" aria-hidden="true" />
          <div className="fq-aura" style={vars({ '--fq-aura-opacity': 0.22 })} />
          <div className="wrap">
            <div className="sh pb-sh-c">
              <div className="label">
                <b>Features</b>Side by side
              </div>
              <h2 className="h-l">Every feature, every plan.</h2>
              <p className="pb-note">{PLAN_STORY.meters}</p>
            </div>
            <details className="pb-compare">
              <summary className="btn btn-ghost fq-iri-rim">Compare every feature</summary>
              <div className="mxw pb-mxw" role="region" aria-label="Features by plan" tabIndex={0}>
                <table className="mx pb-mx">
                  <caption className="sr-only">Every feature, by plan</caption>
                  <thead>
                    <tr>
                      <th scope="col">Feature</th>
                      {cols.map((c) => (
                        <th key={c.id} scope="col" className={c.id === featId ? 'c is-feat' : 'c'}>
                          {c.label ?? grid.columns[c.at]!.label}
                          {colPrice(c.id) && <small>{colPrice(c.id)}</small>}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {grid.groups.flatMap((g) => [
                      <tr key={`g-${g.key}`} className="grp">
                        <td colSpan={cols.length + 1}>{g.label}</td>
                      </tr>,
                      ...g.rows.map((r) => (
                        <tr key={`${g.key}-${r.key}`}>
                          <td>{r.label}</td>
                          {cols.map((c) => {
                            const cell = r.cells[c.at]
                            return cell ? <Cell key={c.id} kind={cell.kind} text={cell.text} feat={c.id === featId} /> : null
                          })}
                        </tr>
                      )),
                    ])}
                  </tbody>
                </table>
              </div>
            </details>
            <p className="pb-fine-c">{PLAN_STORY.rate.replace(/\s*See \/pricing[^.]*\.$/, '')}</p>
          </div>
        </section>

        {network && (
          <section className="sec pb-sec" id="network" data-screen-label="04 Network">
            <div className="fq-aura" style={vars({ '--fq-aura-opacity': 0.22 })} />
            <div className="wrap">
              <div className="sh pb-sh-c">
                <div className="label">
                  <b>Chapters</b>One organization
                </div>
                <h2 className="h-l">Running chapters?</h2>
                <p className="pb-note">
                  Different owners working together is a Collective. One owner with chapters is a Network.{' '}
                  <Link href="/for/networks">See how a Network works</Link>.
                </p>
              </div>
              {/* LIVE-3643 (owner 2026-12-11, "take out any extra stuff"): most readers run one Space, so the Network card
                  and the Collective or Network picture sit one click down, like the feature table. */}
              <details className="pb-compare">
                <summary className="btn btn-ghost fq-iri-rim">See Network and Collective</summary>
                <div className="pb-row">
                  <PlanCard view={cardView(network, HUES[3]!, null)} />
                </div>
                <div className="pm-split">
                  <OwnersMotion includedChapters={NETWORK_PLAN.includedChapters} maxChapters={NETWORK_PLAN.maxChapters} />
                </div>
                <MotionLinks />
              </details>
            </div>
          </section>
        )}
      </PlanPeriodScope>

      <PricingAddOns addOns={addOns} spaces={spaces} />

      <section className="sec pb-sec" id="questions" data-screen-label="05 Questions">
        <div className="fq-aura" style={vars({ '--fq-aura-opacity': 0.22 })} />
        <div className="wrap pb-faq">
          <div className="pb-faq-side">
            <div className="sh">
              <div className="label">
                <b>Questions</b>Plainly answered
              </div>
              <h2 className="h-l">Before you ask.</h2>
              <p className="pb-note">
                Still unsure? <a href={CREATOR_CALL_URL}>{CREATOR_CALL_LABEL}</a> and we will show you around.
              </p>
            </div>
            <figure className="pb-faq-ph fq-iri-rim">
              {/* eslint-disable-next-line @next/next/no-img-element -- optimizer srcset via photoImg; the slot sizes the element */}
              <img loading="lazy" decoding="async" {...photoImg(PHOTOS.faq, '(max-width: 960px) 100vw, 32vw')} alt={PHOTOS.faqAlt} />
              <span className="fq-grain" aria-hidden="true" />
            </figure>
          </div>
          <div className="qa">
            {faq.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {founding && businessMonthly ? (
        <KeepGoing
          kicker={beta ? `Founding Year · ${beta.daysLeft === 1 ? 'last day' : `${beta.daysLeft} days left`}` : 'Founding Year'}
          title="Claim your Founding Year."
          body={`Business for ${dollarsFromCents(Math.round(FOUNDING_PRICE.business / 12))} a month, for a year that starts ${FOUNDING_YEAR.yearStartsLabel}, price locked while you keep the plan. ${FOUNDING_YEAR_SETUP_LINE}.${bocLine() ? ` ${bocLine()}` : ''} ${FOUNDING_YEAR_REFUND_LINE}. Seats close ${FOUNDING_CLOSES_LABEL}.`}
          primary={{ href: CLAIM_HREF.business, label: 'Claim a Founding Year seat' }}
          secondary={{ href: CREATOR_CALL_URL, label: CREATOR_CALL_LABEL }}
          quiet={{ href: '#plans', label: 'Or compare every plan' }}
        />
      ) : (
        <KeepGoing
          title="Pick your plan."
          body={`Member, Business or Collective. On every selling plan your regulars stay at ${OWN_AUDIENCE_RATE} ${PLAN_STORY.plusProcessing}.`}
          primary={{ href: '#plans', label: 'See the plans →' }}
          secondary={{ href: CREATOR_CALL_URL, label: CREATOR_CALL_LABEL }}
        />
      )}
    </>
  )
}
