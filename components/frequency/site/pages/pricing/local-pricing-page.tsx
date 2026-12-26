// THE PRICING PAGE (owner rulings 1A to 4A, 2026-12-22; approved for live 2026-12-23, "put the calculator at the
// top"). The calculator opens the page, then the ladder says which plan is mine and what makes me move up, then
// the facts a buyer checks, from the same modules the rest of the site uses.
//
// 🔴 NOTHING HERE IS TYPED MONEY. Prices read the offerings, the catalog through the calculator, and NETWORK_PLAN.
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { businessPrice, businessTop, collectivePrice, direct, partnerSpaces } from '@/lib/apps/plan-preview'
import { notOnSale, previewMessage, previewNetwork } from '@/lib/apps/preview-copy'
import { FOUNDING_YEAR_PLAIN_LINE } from '@/lib/billing/founding-year'
import { NETWORK_PLAN } from '@/lib/pricing/plans'
import { PLAN_STORY } from '@/lib/pricing/plan-story'
import type { AddOnRow } from '@/lib/pricing/pricing-addons'
import type { FeatureGrid, Offering } from '@/lib/pricing/pricing-grid'
import { PlanBuilder } from '../app-studio/plan-builder'
import { PlanFeatureTable, PricingQuestions } from './frequency-pricing'
import './local-pricing-page.css'

const cash = (n: number) => '$' + n.toLocaleString('en-US')

interface Rung {
  id: string
  name: string
  who: string
  price: string
  note?: string
  /** What makes a person take the next rung. */
  up: string
  link: { href: string; label: string }
}

/** The six rungs, lowest first. PURE. */
export function valueLadder(members: readonly Offering[]): Rung[] {
  const member = members.find((o) => o.id === 'member')
  const crew = members.find((o) => o.id === 'crew')
  return [
    {
      id: 'member', name: 'Member', who: 'Find your people, and open a Space.', price: member?.monthly ?? 'Free',
      up: 'You want to take tips or back the work.', link: { href: member?.cta.href ?? '/join', label: 'Join free' },
    },
    {
      id: 'crew', name: 'Crew', who: 'Back the work, and take tips and donations.', price: crew?.monthly ?? 'You choose', note: 'You pick the amount',
      up: 'You need a tool for your own work.', link: { href: crew?.cta.href ?? '/upgrade', label: 'Join Crew' },
    },
    {
      id: 'app', name: 'One app', who: 'One tool, no Space: QR Studio, Events or Bookings.', price: `from ${cash(Math.min(...Object.values(direct)))}/mo`, note: notOnSale,
      up: 'You want to sell, with everything in one place.', link: { href: '#plans', label: 'See the apps' },
    },
    {
      id: 'business', name: 'Business', who: 'Sell what you do, with every tool and your own contacts.', price: `${cash(businessPrice)} to ${cash(businessTop)}/mo`, note: 'By how much you use',
      up: 'You want to partner with other Spaces.', link: { href: '#plans', label: 'Build your plan' },
    },
    {
      id: 'collective', name: 'Collective', who: `Partner with up to ${partnerSpaces} other Spaces and share a calendar.`, price: `${cash(collectivePrice)}/mo`, note: 'One flat price',
      up: 'One organization runs all the locations.', link: { href: '#plans', label: 'See Collective' },
    },
    {
      id: 'network', name: 'Network', who: 'Run one organization with many locations.', price: `from ${cash(NETWORK_PLAN.monthlyCents / 100)}/mo`, note: `${NETWORK_PLAN.includedChapters} locations included`,
      up: `You add locations as you grow, up to ${NETWORK_PLAN.maxChapters}.`, link: { href: '/for/networks', label: 'See Network' },
    },
  ]
}

/** The live answers, with the two that describe the live page's cards said for this one. PURE. */
export function localAnswers(faq: { q: string; a: string }[], crewPrice: string): { q: string; a: string }[] {
  const said: Record<string, string> = {
    'How does Frequency pricing work?': `${previewMessage} ${previewNetwork} ${PLAN_STORY.everyToolFree}`,
    'What does Crew get me?': `${PLAN_STORY.crewSupport} It is ${crewPrice}. It turns on donations and tips. Selling starts at Business.`,
  }
  return faq.map((f) => ({ q: f.q, a: said[f.q] ?? f.a }))
}

export function LocalPricing({ members, spaces, grid, faq, domain, trial, foundingYear }: {
  members: Offering[]
  spaces: Offering[]
  grid: FeatureGrid
  faq: { q: string; a: string }[]
  domain: AddOnRow | null
  trial: string | null
  /** The Founding Year still sells, and it is the better yearly price. */
  foundingYear: boolean
}) {
  const nonprofit = spaces.find((o) => o.id === 'nonprofit')
  const business = spaces.find((o) => o.id === 'business')
  const fee = business?.findersFee
  const facts = [
    nonprofit && { name: 'Non Profit', price: nonprofit.monthly, text: 'Everything in Business for a verified nonprofit, with no finder’s fee.', link: nonprofit.cta },
    domain && { name: 'Your own domain', price: domain.price, text: 'On Business and Non Profit. Included with Collective.' },
    trial && { name: 'Try it first', price: trial.replace(/\.$/, ''), text: 'On every paid Space plan. Add a card, cancel before it ends, and you pay nothing.' },
    fee && { name: 'Finder’s fee', price: fee, text: 'Only on the first purchase from a customer we introduce. Your own people cost nothing beyond card processing.' },
  ].filter((f) => !!f)
  return (
    <>
      <PlanBuilder
        site
        start={business && { ...business.cta, note: foundingYear ? 'Business is free until February 1, 2027.' : '' }}
        lead={foundingYear && (
          <p className="vl-now">
            These prices start February 1, 2027. The Founding Year is the better price until then. {FOUNDING_YEAR_PLAIN_LINE}{' '}
            <Link href="/pricing/founding/business" prefetch={false}>Claim a Founding Year</Link>
          </p>
        )}
      />
      <div className="fq-plans pc-site vl">
        <div className="pc-inner">
          <h2>Start free. Move up when you need to.</h2>
          <ol className="vl-list">
            {valueLadder(members).map((r) => (
              <li key={r.id} data-rung={r.id}>
                <div className="vl-who"><h3>{r.name}</h3><p>{r.who}</p></div>
                <div className="vl-price"><strong>{r.price}</strong>{r.note && <small>{r.note}</small>}</div>
                <p className="vl-up"><small>{r.id === 'network' ? 'Growing' : 'Move up when'}</small>{r.up}</p>
                <Link href={r.link.href} prefetch={false}>{r.link.label}<ArrowRight aria-hidden /></Link>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <div className="fq-plans pc-site vl">
        <div className="pc-inner">
          <h2>Also good to know</h2>
          <ul className="vl-facts">
            {facts.map((f) => (
              <li key={f.name}>
                <h3>{f.name}</h3>
                <strong>{f.price}</strong>
                <p>{f.text}</p>
                {'link' in f && f.link && <Link href={f.link.href} prefetch={false}>{f.link.label}<ArrowRight aria-hidden /></Link>}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <PlanFeatureTable grid={grid} plans={[...members, ...spaces]} quiet />
      <PricingQuestions faq={faq} />
    </>
  )
}
