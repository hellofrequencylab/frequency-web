// The /pricing FAQ and the one fee helper it shares with the fee ladder. Split out of page.tsx so the
// page reads as its sections; every answer is still built from the live model, so no answer can quote a
// stale price (the reasoning lives on `pricingFaq` below).
import { foundingMonthNote } from '@/lib/billing/founding-month'
import { annualDiscountNote, formatCents, trialNote } from '@/lib/pricing/display'
import {
  memberOfferings,
  spaceOfferings,
  type Offering,
  type PricingGridInput,
} from '@/lib/pricing/pricing-grid'
import { MISSION_FRAMING, PLAN_STORY, paidWalls } from '@/lib/pricing/pricing-page'
import { COLLECTIVE_FOUNDING_ENDS_LABEL } from '@/lib/pricing/beta'
import { FOUNDING_YEAR, FOUNDING_YEAR_REFUND_LINE, FOUNDING_YEAR_SETUP_LINE } from '@/lib/billing/founding-year'
import { bocBonusLabel } from '@/lib/courses/boc-offer'
import { BETA_ENDS_DAY_LABEL, BETA_ENDS_ON } from '@/lib/core/launch-dates'

/** The beta's closing year, read off the closing date so no year is typed into an answer. */
const BETA_ENDS_YEAR = BETA_ENDS_ON.slice(0, 4)
import { PLACEHOLDER_METER_LIMITS } from '@/lib/pricing/meter-limits'

/** The seats every plan includes, read off the ONE meter map so the answer can never quote a number the
 *  gate does not use. Seats are included per tier and never sold (ADR-1810). PURE. */
function seatsAnswer(): string {
  const seats = PLACEHOLDER_METER_LIMITS.space_team!
  const n = (tier: string) => String(seats[tier] ?? 0)
  return `Every plan includes its operator seats: ${n('free')} on Crew (the owner), ${n('business')} on Business, ${n('collective')} on Collective plus two per member Space, and ${n('network')} on Network, one per central admin.`
}

/** The finder's fee on an offering that sells, rate and cap together, read off the offering. Never
 *  typed. An offering that pays none says so. */
function feeFigure(offering: Offering): string {
  return offering.findersFee ?? 'no finder’s fee'
}

/** The answer-first FAQ, built from the live model so no answer can quote a stale price. Mirrored into
 *  the FAQPage schema, so the structured data matches the page. The three plans (owner 2026-12-02,
 *  LIVE-2754): every plan name and figure reads off the offerings and the catalog, every argument off
 *  PLAN_STORY. */
export function pricingFaq(input: PricingGridInput): { q: string; a: string }[] {
  const spaces = spaceOfferings(input)
  const crew = memberOfferings(input).find((o) => o.id === 'crew')
  // The three plans, each read off its own offering: Crew, Business, Collective (owner 2026-12-02).
  const threePlans = [crew, spaces.find((s) => s.id === 'business'), spaces.find((s) => s.id === 'collective')]
    .filter((o): o is Offering => Boolean(o))
    .map((o) => `${o.label} is ${o.monthly}. ${o.tagline}`)
    .join(' ')
  const trial = trialNote(input.values)
  const sellers = spaces.filter((s) => s.sells)
  // ONE finder's fee on every selling plan (ADR-1978), so it is stated once, off the first plan that pays it.
  const finder = sellers.find((s) => s.findersFee)?.findersFee ?? null
  const feeFree = sellers.filter((s) => !s.findersFee).map((s) => s.label).join(' and ')
  const collective = spaces.find((s) => s.id === 'collective')
  const extraSpace = input.catalog.collective_space
  const npCollective = input.catalog.nonprofit_collective
  // The walls are READ off the gate map through the operator's overrides (the same merge the grid
  // does), so the plan each one names is the plan the product enforces, never a typed tier name.
  const walls = paidWalls(input.gateOverrides)

  // The beta answer only exists while there IS a beta rate. Once the window closes every plan has one
  // price, the anchors are gone from the model, and an answer about "the rate you keep" would be
  // describing an offer nobody can take (ADR-880). The question drops out with the offer.
  const betaPlans = spaces.filter((s) => s.listAnchor)
  const betaFaq =
    betaPlans.length > 0
      ? [
          {
            q: 'What is the Founding Year offer?',
            a: `Pay for your first year now and hold one of ${FOUNDING_YEAR.seatCap} numbered Founding Year seats: Business ${formatCents(FOUNDING_YEAR.priceCents.business)} or Collective ${formatCents(FOUNDING_YEAR.priceCents.collective)}, for the year ${FOUNDING_YEAR.yearStartsLabel} to ${FOUNDING_YEAR.yearEndsLabel}. You pay today, with no trial, and the beta stays free until the paid year starts. ${FOUNDING_YEAR_SETUP_LINE}, and there is no finder's fee for the whole year.${bocBonusLabel() ? ` Included: ${bocBonusLabel()}.` : ''} ${FOUNDING_YEAR_REFUND_LINE}, and a refund gives the seat back. Rather pay monthly? ${foundingMonthNote()} It takes the same seats. It closes ${COLLECTIVE_FOUNDING_ENDS_LABEL}, 2027, or sooner if the seats run out. Founding Member is different: free recognition for joining early.`,
          },
        ]
      : []

  const collectiveFaq = collective
    ? [
        {
          q: 'What is Collective?',
          // Price and availability read the catalog. Founding Year eligibility and the close date are separate from free Founding Member recognition.
          a: `${PLAN_STORY.collectiveNow} It is ${collective.monthly}. A Founding Year is a paid first-year offer that closes ${COLLECTIVE_FOUNDING_ENDS_LABEL}, 2027; check /pricing for current availability, eligibility and terms. Its finder’s fee is the same as Business: ${feeFigure(collective)}, on a customer the network introduces. Your own audience costs 0%; card processing still applies. Collectives that already run member Spaces keep them${extraSpace ? `, and a member Space past the ones included stays ${formatCents(extraSpace.month.foundingCents)} a month each` : ''}; one organization with chapters takes Network instead.${npCollective ? ` A network of verified nonprofits can take Non Profit Collective at ${formatCents(npCollective.month.foundingCents)} a month, with no finder’s fee.` : ''}`,
        },
      ]
    : []

  // Network (SCAN-961): one organization with chapters, self-serve once its Stripe price exists. Every
  // figure reads NETWORK_PLAN through the offering.
  const network = spaces.find((s) => s.id === 'network')
  const networkFaq = network
    ? [
        {
          q: 'Collective or Network: which one is mine?',
          a: `Ask who owns the Spaces. If separate groups own their own Spaces and want to work together, that is Collective: you share a calendar and cross-list each other's Circles and Journeys, and each group keeps its own members and payouts. If one organization runs many chapters, that is Network: ${network.forWho} Network is ${network.monthly}. ${network.billing} Its finder’s fee is the same as Business: ${feeFigure(network)}. To set one up, talk to us from the Networks page.`,
        },
      ]
    : []

  return [
    {
      q: 'How does Frequency pricing work?',
      a: `Joining is free. Then there are three plans. ${threePlans} ${PLAN_STORY.everyTool} ${annualDiscountNote(input.values)}`,
    },
    {
      q: 'Do I need Crew to open a Space?',
      a: `A new Space comes with Crew, the plan you fund at whatever amount you choose. The beta runs through ${BETA_ENDS_DAY_LABEL}, ${BETA_ENDS_YEAR}, and until it ends anyone can open a Space without Crew. Spaces opened before then, and creator Spaces you claim, stay free. Crew takes donations and tips, and selling starts at Business. Founding Member recognition is free; Founding Year is a separate paid first-year offer.`,
    },
    {
      q: 'How do selling fees work?',
      a: `Selling starts at Business. Your own people cost 0%, plus card processing, always: a follower, a member, a contact, or anyone who has bought from you before. When Frequency introduces a new customer you pay one finder’s fee on their first purchase${finder ? `, ${finder}` : ''}. After that they are yours, at 0% plus card processing.${feeFree ? ` ${feeFree} pays no finder’s fee.` : ''}`,
    },
    {
      q: 'What actually needs a paid plan?',
      a: walls.length > 0
        ? `A short list, and we name it plainly. ${walls
            .map((w) => `${w.what.charAt(0).toUpperCase()}${w.what.slice(1)}: ${w.plan}, because ${w.why}.`)
            .join(' ')} ${PLAN_STORY.meters}`
        : `${PLAN_STORY.selling} ${PLAN_STORY.meters}`,
    },
    {
      q: 'What is free?',
      a: `Joining Frequency is free. During the beta a Space is free; after ${BETA_ENDS_DAY_LABEL}, ${BETA_ENDS_YEAR}, a new Space comes with Crew, and the Spaces opened before then stay free. Crew takes donations and tips and sells nothing else. Tips carry no platform fee, though card processing still applies. Selling starts at Business.`,
    },
    ...betaFaq,
    {
      q: 'Do you take a cut of my sales?',
      a: `Not on your own people. A sale to someone already yours costs 0%, plus card processing. We earn one finder’s fee, once, on the first purchase from a customer the network introduces${finder ? `: ${finder}` : ''}.${feeFree ? ` ${feeFree} pays none.` : ''}`,
    },
    ...collectiveFaq,
    ...networkFaq,
    {
      q: 'What does Crew get me?',
      a: `${PLAN_STORY.crew} ${crew!.label} is ${crew!.monthly}${crew!.yearly ? `, or ${crew!.yearly} yearly` : ''}, and you start it from your upgrade page. Crew sells nothing; selling starts at Business.`,
    },
    {
      q: 'How do team seats work?',
      a: `${seatsAnswer()} Seats are never sold separately, and the plan price never multiplies by headcount.`,
    },
    {
      // LIVE-3674 (owner ruling 2026-12-12, pricing card 4): niches are free setup presets, never priced packages.
      q: 'Is there a package for my kind of work?',
      a: 'Not a separate package or price. When you open a Space you pick what you do, like a studio, a solo practice, gatherings, a venue, a workshop or music nights, and Frequency switches on the tools that work uses, free. Every other tool stays one switch away, and the plans and prices are the same for everyone.',
    },
    {
      q: 'Is Vera included?',
      a: 'Yes. Vera, the helper inside your tools, comes with every paid plan, fair use, and there is no AI add-on to buy. A free member gets a few Vera messages a day.',
    },
    {
      q: 'Is there a free trial?',
      a: trial
        ? `${trial} on every paid Space plan, card upfront, cancel before it ends and you are not billed. Members need no trial: the free tier is the trial, for as long as you want it.`
        : 'A free membership is open-ended, so the free tier is the trial for as long as you want it.',
    },
    {
      q: 'What does yearly billing save?',
      a: `${annualDiscountNote(input.values)} Check /pricing for current monthly and yearly prices and offer terms.`,
    },
    {
      q: 'What happens if I downgrade?',
      a: 'Nothing disappears. Your contacts, posts, events, and history stay visible and stay yours, and you go back to the Crew limits. Selling stops, because Crew sells nothing; donations and tips keep working while you have Crew. You can export your contacts and your data before, during, or after, anytime.',
    },
    {
      q: 'Can I leave and take my people with me?',
      a: 'Yes. Month to month, and your people are yours. You can export your contacts and your data any time. We earn your stay, we do not trap it.',
    },
    {
      q: 'Where does the money go?',
      a: MISSION_FRAMING,
    },
  ]
}

/** The six questions the page shows (owner 2026-12-02, the three-plan strip-down: "super simple"; cut to six with the plan ladder, LIVE-2951). The
 *  rest stay in pricingFaq for the help center to draw on; the page and its FAQPage schema carry only these,
 *  in this order. A question missing from the model (Founding after it closes) is simply left out. */
const FRONT_QUESTIONS = [
  'How does Frequency pricing work?',
  'What does Crew get me?',
  'How do selling fees work?',
  'What is the Founding Year offer?',
  'What happens if I downgrade?',
  'Can I leave and take my people with me?',
] as const

/** The questions /pricing shows, in FRONT_QUESTIONS order. PURE. */
export function pricingFaqFront(input: PricingGridInput): { q: string; a: string }[] {
  const all = new Map(pricingFaq(input).map((f) => [f.q, f]))
  return FRONT_QUESTIONS.map((q) => all.get(q)).filter((f): f is { q: string; a: string } => Boolean(f))
}
