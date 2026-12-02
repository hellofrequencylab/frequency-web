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
import { KeepGoing } from '@/components/frequency/site/shell/keep-going'
import '@/app/themes/active/site-pages-b'
import '@/app/themes/active/site-pages-story'
import { PLAN_STORY } from '@/lib/pricing/plan-story'
import { NETWORK_PLAN } from '@/lib/pricing/plans'
import type { AddOnGroups } from '@/lib/pricing/pricing-addons'
import { COLLECTIVE_PARTNER_CAP, type FeatureGrid, type Offering } from '@/lib/pricing/pricing-grid'
import { FOUNDING_YEAR } from '@/lib/billing/founding-year'
import { OWN_AUDIENCE_BPS } from '@/lib/billing/pricing-keys'
import { COLLECTIVE_FOUNDING_ENDS_LABEL } from '@/lib/pricing/beta'
import { foundingStartHref } from '@/lib/pricing/founding-links'
import { bocBonusLive, BOC_PRICE } from '@/lib/courses/boc-offer'
import { CREATOR_CALL_LABEL, CREATOR_CALL_URL } from '@/lib/events/creator-call'
import { splitPrice } from './split-price'
import { NonprofitScope, NonprofitSwitch, PlanPeriodScope, PlanPeriodSwitch } from './plan-period'
import { MotionLinks, OwnersMotion, PlanLadderMotion } from './plan-motion'
import { ladderPanelId, ladderTabId, type LadderStepId } from './ladder-ids'
import { PlanLadder, type LadderStep } from './plan-ladder'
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
  people: '/brand/frequency/photos/gathering-03.jpg',
  peopleAlt: 'Friends sitting together on blankets and rugs at a backyard gathering',
  spaces: '/brand/frequency/photos/night-string-lights-web.jpg',
  faq: '/brand/frequency/photos/gathering-14.jpg',
  faqAlt: 'A small group sitting on blankets on the beach in a loose circle around a gong',
}

/** The three plans the page opens on, in the order they stand (owner 2026-12-02). */
export const FRONT_PLANS = ['crew', 'business', 'collective'] as const

/** The ladder's four steps: the free Member rung, then the three plans (owner 2026-12-02). */
const LADDER_PLANS = ['member', ...FRONT_PLANS] as const

/** Each step's hue (tokens only): a quiet first rung, then the cards' own hues. */
const LADDER_HUE: Record<LadderStepId, string> = {
  member: 'var(--fq-text-muted)',
  crew: HUES[0]!,
  business: HUES[1]!,
  collective: HUES[2]!,
}

/** What each step says on the ladder, and the chip that routes a person who is not sure. Copy only. */
const LADDER_COPY: Record<LadderStepId, { job: string; want: string }> = {
  member: { job: 'Join Circles and Events near you.', want: 'join a community' },
  crew: { job: 'Run your own group. Pay what you want.', want: 'run my own group' },
  business: { job: 'Sell tickets, memberships and a shop.', want: 'sell tickets or memberships' },
  collective: { job: 'Grow together with partner Spaces.', want: 'run several Spaces together' },
}

/** The public Founding Year offer (owner 2026-12-01: "Public Founding section on /pricing"). Every figure is
 *  read from FOUNDING_YEAR; the page passes it only while the offer sells and a seat is left. Since the
 *  three-plan strip-down (owner 2026-12-02) it rides ON the Business and Collective cards: the Yearly switch
 *  shows the Founding price and its button claims a Founder seat, and the seat count is one line under the
 *  cards. */
export interface FoundingSectionView {
  /** Seats left of the 150, or null when the count could not be read (the line then names the cap). */
  seatsLeft: number | null
}

function dollarsFromCents(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-US')}`
}

/** The Founding Year price per plan, read from FOUNDING_YEAR (never typed). */
const FOUNDING_PRICE = { business: FOUNDING_YEAR.priceCents.business, collective: FOUNDING_YEAR.priceCents.collective } as const

/** The Founding Year lines a Business or Collective card carries while it sells. */
function foundingPoints(plan: 'business' | 'collective'): string[] {
  const price = dollarsFromCents(FOUNDING_PRICE[plan])
  const renew = dollarsFromCents(FOUNDING_YEAR.renewalCents[plan])
  return [
    `Founding Year: ${price} for ${FOUNDING_YEAR.yearStartsLabel} to ${FOUNDING_YEAR.yearEndsLabel}, then ${renew} a year. No finder's fee all year.`,
    // Owner ruling 2026-12-01: a Founding Year paid by December 31 includes the course. Drops off by itself after.
    ...(bocBonusLive() ? [`Pay by December 31 and The Business of Community (${BOC_PRICE}) is included.`] : []),
  ]
}

/** The line under the three cards while the Founding Year sells: seats left, the close, and the call. */
function FoundingLine({ seatsLeft }: FoundingSectionView) {
  const seats =
    seatsLeft === null
      ? `There are ${FOUNDING_YEAR.seatCap} numbered Founder seats.`
      : `${seatsLeft} of ${FOUNDING_YEAR.seatCap} numbered Founder seats are left.`
  return (
    <p className="pb-note" id="founding">
      {`Founding Year: pay for your first year by the end of ${FOUNDING_CLOSES_LABEL} and you hold a Founder seat. ${seats} The beta stays free until your paid year starts. `}
      Questions first? <a href={CREATOR_CALL_URL}>{CREATOR_CALL_LABEL}</a>.
    </p>
  )
}

/** The last day a Founding Year can be bought, as people read it (the sale closes when the paid year starts). */
const FOUNDING_CLOSES_LABEL = `${COLLECTIVE_FOUNDING_ENDS_LABEL}, 2027`

/** A CSS custom property on a style prop. React types only know the standard properties. */
function vars(v: Record<string, string | number>): React.CSSProperties {
  return v as React.CSSProperties
}

/** What one plan card shows. Every plan row on the page renders through it. */
interface PlanCardView {
  name: string
  who: string
  price: string
  /** The yearly price, shown when the switch is on Yearly. Absent (free, or set by the Space): the
   *  monthly price stands for both. */
  yearly?: string | null
  /** The struck list price where the config carries a beta anchor ("$29"), else null. */
  anchor?: string | null
  points: string[]
  detail?: string
  cta?: { label: string; href: string }
  /** The button while the switch is on Yearly, when it differs (a Founding Year claims a seat). */
  ctaYear?: { label: string; href: string }
  featured?: boolean
  hue: string
}

function offeringView(o: Offering, hue: string): PlanCardView {
  return {
    name: o.label,
    who: o.tagline,
    price: o.monthly,
    yearly: o.yearly,
    anchor: o.listAnchor,
    points: [o.billing, o.trial, o.betaNote, o.takeRate].filter((x): x is string => Boolean(x)),
    detail: o.forWho,
    cta: o.cta,
    featured: o.featured,
    hue,
  }
}

/** What each front card says, in five lines or so. Copy only: every figure is read from the offering, the
 *  partner cap or FOUNDING_YEAR. Selling is the one wall between Crew and Business (ADR-1978). */
function frontPoints(o: Offering, founding: boolean): string[] {
  const lines: string[] = []
  if (o.id === 'member') {
    // The free rung: what a person does here, then the plain promise. No fee line: nothing is paid.
    return ['Find Circles and Events near you, and RSVP.', 'Host a Circle and a couple of free Events of your own.', o.billing]
  }
  if (o.id === 'crew') {
    // Owner 2026-12-02 (LIVE-2754): Crew is every leadership tool on your own Space, donations and tips, no selling.
    lines.push(
      'Every tool to lead your own Space: CRM, email, automations, website, team roles and Programs.',
      'Donations and tips on your Space. No selling.',
      'Host more Circles, Events and Journeys.',
      'Every amount gets the same Crew.',
    )
  } else if (o.id === 'business' || o.id === 'nonprofit') {
    lines.push(
      'Everything in Crew.',
      'Paid tickets, memberships, a shop and booking deposits.',
      'The same tools with the limits lifted.',
    )
  } else if (o.id === 'collective') {
    lines.push(
      'Everything in Business.',
      `A hub that links up to ${COLLECTIVE_PARTNER_CAP} partner Spaces, with a shared calendar.`,
      'Vera AI and a custom domain included.',
    )
  }
  lines.push(o.takeRate)
  if (o.trial) lines.push(o.trial)
  if (founding && (o.id === 'business' || o.id === 'collective')) lines.push(...foundingPoints(o.id))
  return lines
}

/** Where a Founder seat is claimed: the session-free /pricing/founding/<plan> door (LIVE-2645). */
const CLAIM_HREF = { business: foundingStartHref('business'), collective: foundingStartHref('collective') } as const

/** What a seller pays on a sale to their own people, read from the fee module, never typed. */
const OWN_AUDIENCE_RATE = `${OWN_AUDIENCE_BPS / 100}%`

/** A front card: the offering's name, price and button, its own short lines, and while the Founding Year
 *  sells, the Founding price behind Yearly with a button that claims a Founder seat. */
function frontView(o: Offering, hue: string, founding: boolean): PlanCardView {
  const plan = o.id === 'business' || o.id === 'collective' ? o.id : null
  const claim = founding && plan
  return {
    name: o.label,
    who: o.tagline,
    price: o.monthly,
    yearly: claim ? `${dollarsFromCents(FOUNDING_PRICE[plan])}/yr` : o.yearly,
    anchor: o.listAnchor,
    points: frontPoints(o, founding),
    cta: o.cta,
    ctaYear: claim ? { label: `Claim a ${o.label} seat`, href: CLAIM_HREF[plan] } : undefined,
    featured: o.featured,
    hue,
  }
}

/** A card's price row. With `show`, it is one of the card's two periods and the kit CSS shows it only
 *  while the switch is on that period; without it the figure stands for both. */
function PriceBlock({ label, anchor, show }: { label: string; anchor?: string | null; show?: 'month' | 'year' }) {
  const { lead, amount, per } = splitPrice(label)
  // A figure or a one-word price ("Free") takes the display size; a phrase ("Set by the Space") steps down.
  const big = /\d/.test(amount) || !/\s/.test(amount)
  return (
    <div className={big ? 'pb-price' : 'pb-price is-text'} data-period-show={show}>
      {anchor && (
        <s className="pb-was">
          <span className="sr-only">Was </span>
          {anchor}/mo
        </s>
      )}
      <span className="pb-fig">
        {lead && <span className="pb-lead">{lead}</span>}
        <span className="pb-amt">{amount}</span>
        {per && <span className="pb-per">{per}</span>}
      </span>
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

/** A ladder step's price: the card's monthly and yearly figures, so the page's one switch flips both. */
function StepPrice({ view }: { view: PlanCardView }) {
  if (!view.yearly) return <StepFig label={view.price} />
  return (
    <>
      <StepFig label={view.price} show="month" />
      <StepFig label={view.yearly} show="year" />
    </>
  )
}

/** One plan card, in five named rows: head, price, points, detail, CTA. Inside a plan row the rows
 *  are a subgrid, so every card lines its price, its list and its button up with its neighbours (a
 *  flex column with the CTA pinned to the bottom where subgrid is missing). The price is sized off the
 *  card's own width (a container query), and wraps rather than clips. The featured plan, read off
 *  `Offering.featured`, wears the kit's iridescent rim and the "Recommended" flag the DAWN card uses. */
function PlanCard({ view }: { view: PlanCardView }) {
  const year = view.yearly ?? null
  const btn = view.featured ? 'btn fq-iri-btn' : 'btn btn-ghost fq-iri-rim'
  return (
    <div className={`pop pb-plan${view.featured ? ' is-feat' : ''}`} style={vars({ '--fq-pc': view.hue })}>
      <span className="pglow" />
      <article className={`pc pb-pc${view.featured ? ' fq-iri-rim' : ''}`}>
        <header className="pb-head">
          <div className="pb-top">
            <span className="pb-orb" aria-hidden="true" />
            <h3>{view.name}</h3>
            {view.featured && <span className="pb-flag">Recommended</span>}
          </div>
          <p className="pb-who">{view.who}</p>
        </header>
        {year ? (
          <>
            <PriceBlock label={view.price} anchor={view.anchor} show="month" />
            <PriceBlock label={year} show="year" />
          </>
        ) : (
          <PriceBlock label={view.price} anchor={view.anchor} />
        )}
        <ul className="pb-pts">
          {view.points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        {view.detail ? <p className="pb-for">{view.detail}</p> : <span className="pb-for" aria-hidden="true" />}
        <div className="pb-cta">
          {view.cta && view.ctaYear ? (
            <>
              <Link className={btn} href={view.cta.href} data-period-show="month">
                {view.cta.label}
              </Link>
              <Link className={btn} href={view.ctaYear.href} data-period-show="year">
                {view.ctaYear.label}
              </Link>
            </>
          ) : (
            view.cta && (
              <Link className={btn} href={view.cta.href}>
                {view.cta.label}
              </Link>
            )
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

/** The grid columns the page compares, in front-card order: a Space that comes with Crew (the free Space
 *  plan's column, named for the plan that opens it), Business and Collective. Every other column stays in
 *  the model for the add-on and Network sections; the page compares only what it sells up front. */
const GRID_COLUMNS: { id: string; label?: string }[] = [{ id: 'free', label: 'Crew' }, { id: 'business' }, { id: 'collective' }]

export function FrequencyPricing({
  members,
  spaces,
  grid,
  faq,
  yearlyNote,
  addOns,
  founding = null,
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
}) {
  const byId = new Map([...members, ...spaces].map((o) => [o.id, o]))
  const ladderPlans = LADDER_PLANS.map((id) => byId.get(id)).filter((o): o is Offering => Boolean(o))
  const front = ladderPlans.filter((o) => o.id !== 'member')
  const nonprofit = byId.get('nonprofit') ?? null
  const network = byId.get('network') ?? null
  const featId = front.find((o) => o.featured)?.id
  const selling = Boolean(founding)
  // The ladder's steps: each step's price is the card's own price (Founding behind Yearly while it sells).
  const ladder: LadderStep[] = ladderPlans.map((o) => {
    const id = o.id as LadderStepId
    const view = frontView(o, LADDER_HUE[id], selling)
    const price =
      id === 'business' && nonprofit ? (
        <>
          <span className="pb-np" data-np-show="off">
            <StepPrice view={view} />
          </span>
          <span className="pb-np" data-np-show="on">
            <StepPrice view={frontView(nonprofit, LADDER_HUE.business, false)} />
          </span>
        </>
      ) : (
        <StepPrice view={view} />
      )
    return { id, name: o.label, ...LADDER_COPY[id], price, hue: LADDER_HUE[id], featured: o.featured }
  })
  const opensOn: LadderStepId = (front.find((o) => o.featured)?.id as LadderStepId | undefined) ?? 'business'
  // The matrix compares the three front plans. Each header carries its price, read off the card it matches.
  const cols = GRID_COLUMNS.map((c) => ({ ...c, at: grid.columns.findIndex((g) => g.id === c.id) })).filter((c) => c.at >= 0)
  const colPrice = (id: string) => (id === 'free' ? byId.get('crew')?.monthly : byId.get(id)?.monthly)
  return (
    <>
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
          <h1 className="h-xl">
            Pick how you <em className="fq-iri-text">show up.</em>
          </h1>
          <p>{`Join free. Run your Space with Crew. Sell with Business. Grow together with Collective. On every selling plan your regulars are always ${OWN_AUDIENCE_RATE} ${PLAN_STORY.plusProcessing}.`}</p>
          <div className="ctas">
            <a className="btn fq-iri-btn" href="#plans">
              See the plans
            </a>
            <a className="btn btn-ghost fq-iri-rim" href={CREATOR_CALL_URL}>
              {CREATOR_CALL_LABEL}
            </a>
          </div>
        </div>
      </section>

      <PlanPeriodScope initial={selling ? 'year' : 'month'}>
        <NonprofitScope>
          <section className="sec pb-sec pb-photo" id="plans" data-screen-label="02 Plans">
            <div className="pb-bgph" style={photoBg(PHOTOS.spaces)} aria-hidden="true" />
            <div className="pb-scrim" aria-hidden="true" />
            <div className="fq-grain" aria-hidden="true" />
            <div className="wrap">
              <div className="sh">
                <div className="label">
                  <b>Four steps</b>Tap one to see what it gets you
                </div>
                <h2 className="h-l">Member, Crew, Business or Collective.</h2>
                <p className="pb-note">{PLAN_STORY.selling}</p>
              </div>
              <div className="pl-ctl">
                <PlanPeriodSwitch note={yearlyNote} />
                {nonprofit && <NonprofitSwitch />}
              </div>
              <PlanLadder steps={ladder} initial={opensOn}>
                {ladderPlans.map((o) => {
                  const view = frontView(o, LADDER_HUE[o.id as LadderStepId], selling)
                  const card = <PlanCard view={view} />
                  return (
                    <div
                      key={o.id}
                      className="pl-panel"
                      data-step={o.id}
                      role="tabpanel"
                      id={ladderPanelId(o.id as LadderStepId)}
                      aria-labelledby={ladderTabId(o.id as LadderStepId)}
                    >
                      {o.id === 'business' && nonprofit ? (
                        // Non Profit is the Business toolkit at a verified price (a discount, not a plan), so the
                        // switch swaps it in where Business stands.
                        <>
                          <div className="pb-np" data-np-show="off">
                            {card}
                          </div>
                          <div className="pb-np" data-np-show="on">
                            <PlanCard view={{ ...frontView(nonprofit, LADDER_HUE.business, false), featured: false }} />
                          </div>
                        </>
                      ) : (
                        card
                      )}
                    </div>
                  )
                })}
              </PlanLadder>
              <p className="pb-note">
                Running chapters? <a href="#network">See Network</a>. Need more? <a href="#addons">See add-ons</a>.
              </p>
              {founding && <FoundingLine seatsLeft={founding.seatsLeft} />}
            </div>
          </section>
        </NonprofitScope>

        <section className="sec pb-sec" id="features" data-screen-label="03 Features by plan">
          <span className="st-sig" aria-hidden="true" />
          <div className="fq-aura" style={vars({ '--fq-aura-opacity': 0.22 })} />
          <div className="wrap">
            <div className="sh">
              <div className="label">
                <b>Features</b>By plan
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
            <p className="pb-note">{PLAN_STORY.rate}</p>
          </div>
        </section>

        {network && (
          <section className="sec pb-sec" id="network" data-screen-label="04 Network">
            <div className="fq-aura" style={vars({ '--fq-aura-opacity': 0.22 })} />
            <div className="wrap">
              <div className="sh">
                <div className="label">
                  <b>Running chapters?</b>One organization, many chapters
                </div>
                <h2 className="h-l">Network, for one owner with chapters.</h2>
                <p className="pb-note">
                  One membership that works in every chapter, central admins who see the whole network, and a chapter
                  leader running each one. <Link href="/for/networks">See how a Network works</Link>.
                </p>
              </div>
              <div className="pb-people">
                <figure className="pb-people-ph fq-iri-rim">
                  {/* eslint-disable-next-line @next/next/no-img-element -- optimizer srcset via photoImg; the slot sizes the element */}
                  <img loading="lazy" decoding="async" {...photoImg(PHOTOS.people, '(max-width: 960px) 100vw, 36vw')} alt={PHOTOS.peopleAlt} />
                  <span className="fq-grain" aria-hidden="true" />
                </figure>
                <div className="pb-row">
                  <div className="pb-plans n1">
                    <PlanCard view={offeringView(network, HUES[3]!)} />
                  </div>
                </div>
              </div>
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

      {/* HOW THE PLANS FIT TOGETHER, for the reader who wants the whole story: the Collective or Network
          explainer. Below the questions, so it never stands between a visitor and the ladder. */}
      <PlanPeriodScope>
        <section className="sec pb-sec" id="collective-or-network" data-screen-label="06 Collective or Network">
          <div className="fq-aura" style={vars({ '--fq-aura-opacity': 0.22 })} />
          <div className="wrap">
            <div className="sh">
              <div className="label">
                <b>Which plan</b>One Space to a whole network
              </div>
              <h2 className="h-l">Run one Space, partner with others, or run a whole network.</h2>
              <p className="pb-note">
                Collective is for separate groups that partner: each keeps its own members, payouts and settings, and you
                share a calendar and cross-list each other&apos;s Circles and Journeys. Network is for one organization with
                chapters: one membership works in every chapter, central admins see the whole network, and each chapter
                leader runs their own.
              </p>
            </div>
            <PlanLadderMotion crew={members.find((o) => o.id === 'crew')} spaces={spaces} partnerCap={COLLECTIVE_PARTNER_CAP} />
            <div className="pm-split">
              <div className="sh">
                <div className="label">
                  <b>Collective or Network?</b>Ask who owns the Spaces
                </div>
                <p className="pb-note">
                  Different owners working together is a Collective. One owner with chapters is a Network.
                </p>
              </div>
              <OwnersMotion includedChapters={NETWORK_PLAN.includedChapters} maxChapters={NETWORK_PLAN.maxChapters} />
            </div>
            <MotionLinks />
          </div>
        </section>
      </PlanPeriodScope>

      <KeepGoing
        title="Pick your plan."
        body={`Crew, Business or Collective. On every selling plan your regulars stay at ${OWN_AUDIENCE_RATE} ${PLAN_STORY.plusProcessing}.`}
        primary={{ href: '#plans', label: 'See the plans →' }}
        secondary={{ href: '#features', label: 'Compare features' }}
      />
    </>
  )
}
