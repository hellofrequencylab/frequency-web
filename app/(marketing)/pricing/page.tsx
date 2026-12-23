import { listPricing } from '@/lib/apps/preview-pricing'
import { LocalPricing, localAnswers } from '@/components/frequency/site/pages/pricing/local-pricing-page'
import type { Metadata } from 'next'
import { JsonLd } from '@/components/json-ld'
import { breadcrumbSchema, faqSchema, productSchema } from '@/lib/jsonld'
import { getPricingValues } from '@/lib/pricing/settings'
import { catalogConfigByKey, loadCatalogConfig } from '@/lib/pricing/catalog-config'
import { COLLECTIVE_FOUNDING_ENDS_AT, COLLECTIVE_FOUNDING_ENDS_LABEL, isBetaPricingActive } from '@/lib/pricing/beta'
import { loadFeatureGateOverrides } from '@/lib/pricing/gates'
import { annualDiscountNote, trialNote } from '@/lib/pricing/display'
import {
  memberOfferings,
  pricingCompareGrid,
  spaceOfferings,
  type Offering,
  type PricingGridInput,
} from '@/lib/pricing/pricing-grid'
import { BlockRender } from '@/lib/page-editor/block-render'
import { BlockDocJsonLd } from '@/lib/page-editor/block-seo'
import { platformConfig } from '@/lib/page-editor/platform-config'
import { getPublishedPage, latestDay } from '@/lib/page-editor/data'
import { isWellFormed } from '@/lib/page-editor/templates/well-formed'
import { getLiveData } from '@/lib/page-editor/live-data'
import { createAdminClient } from '@/lib/supabase/admin'
import { OG_SITE } from '@/lib/site'
import { FRONT_PLANS, FrequencyPricing } from '@/components/frequency/site/pages/pricing/frequency-pricing'
import { pricingAddOns } from '@/lib/pricing/pricing-addons'
import { pricingFaqFront } from './pricing-faq'
import { founderSeatsLeft, foundingYearOpen } from '@/lib/billing/founding-year'
import { founderSeatsTaken } from '@/lib/billing/founder-seats'
import { pacificDay } from '@/lib/core/launch-dates'
import { shareCardImages, twitterCardImages } from '@/lib/og/share-card-url'

// EVERY figure on this page is READ, never written. Prices, the yearly deal, the trial length, the
// per-tier take-rate, the add-on and seat amounts, and every cell of the comparison grid come from
// lib/pricing/pricing-grid.ts, which derives them from the operator-editable pricing config
// (pricing_settings, edited at /admin/pricing) and from the entitlement key sets the product actually
// gates on. So an operator changing a price changes this page with no deploy, and moving a capability
// between tiers moves it in the grid. There is no dollar figure, and no percentage, in this file.
//
// SPEED: the page is ISR (revalidate below). The two config reads are request-cached and happen once per
// revalidation, not per visitor. Every price renders statically at BOTH intervals; the monthly/yearly
// toggle (owner: "keep the billing toggle") is the one page-specific client island, and it holds no
// price data — it flips a data-interval attribute and CSS shows the matching span, exactly the
// pre-rebuild wiring, now scoped across the two DAWN 2 plan bands.
export const revalidate = 3600

/** The page that opens on the calculator (owner 2026-12-23: "put the calculator at the top", then "Everything is
 *  approved. Get it live"). Setting PRICING_PAGE=classic brings the three-card page back without a release. */
const calculatorFirst = process.env.PRICING_PAGE !== 'classic'

/** Resolve the whole pricing model from the operator-editable config. One place, so the metadata, the
 *  JSON-LD, the cards, and the grid can never quote different numbers.
 *
 *  Two resolutions ride along (ADR-880), because a page that resolves either one differently from the
 *  product is a page that lies:
 *   • `betaActive` is the SAME question the checkout asks (isBetaPricingActive()), so on the cutover
 *     instant this table, its JSON-LD Offers, the OG description, and the FAQ all move to the list
 *     price in step with what Stripe starts charging.
 *   • `gateOverrides` are the operator's live feature-gate rows, merged over the code map exactly the
 *     way featureAllowed merges them at enforcement time, so a gate an operator RAISED cannot leave
 *     this page promising a feature the product will refuse. */
async function pricingInput(): Promise<PricingGridInput> {
  const [values, catalog, gateOverrides] = await Promise.all([
    getPricingValues(),
    loadCatalogConfig(),
    loadFeatureGateOverrides(),
  ])
  const input = {
    values,
    catalog: catalogConfigByKey(catalog),
    betaActive: isBetaPricingActive(),
    gateOverrides,
  }
  // The calculator page shows the list price of every plan and says when those prices start, so its table,
  // questions, description and price schema all read the same list prices.
  return calculatorFirst ? listPricing(input) : input
}

/** The three plans the page opens on (owner 2026-12-02), in card order, from the same offerings the cards
 *  read. The metadata, the price schema and the body name the same three. */
function frontOfferings(input: PricingGridInput): Offering[] {
  const byId = new Map([...memberOfferings(input), ...spaceOfferings(input)].map((o) => [o.id, o]))
  return FRONT_PLANS.map((id) => byId.get(id)).filter((o): o is Offering => Boolean(o))
}

/** The COMPACT ladder for a meta description, where length is the constraint: label + price, no beta
 *  prose, no free rung (the sentence before it already says joining is free). Separate
 *  from `ladderSentence` on purpose — the page has room to explain the beta anchor and a `<meta>` tag
 *  does not, and sharing one string forced the page's fuller phrasing past the SERP cut. */
function ladderCompact(offerings: Offering[]): string {
  return offerings
    .filter((o) => o.monthlyCents > 0)
    .map((o) => `${o.label} ${o.monthly}`)
    .join(', ')
}

// Shared with the Article headline on the published branch so the two cannot drift (SCAN-802).
const TITLE = 'Pricing: your own people are always free'

export async function generateMetadata(): Promise<Metadata> {
  const input = await pricingInput()
  const ladder = ladderCompact(frontOfferings(input))
  // 🔴 THE PAYLOAD HAS TO FIT. This was 372 characters, so every derived figure sat past the ~155-160
  // character SERP cut and truncation began mid-sentence at "A paid plan buys down t…". The one thing
  // the derivation work exists to publish was the part nobody would ever read.
  //
  // Rebuilt around the two facts worth the space: the promise, and the plan ladder. The longer story
  // lives on the page and in the FAQ schema, which have no length limit. Still fully interpolated, so
  // an operator price change moves it.
  // Phrased WITHOUT a literal percentage on purpose. The page-source guard bans any bare `\d{1,2}%`
  // here, and it is right to: a typed figure in this file is exactly the drift the derivation work
  // removed, and "0%" typed by hand is indistinguishable to the guard from "8%" typed by hand. Saying
  // it in words costs nothing and keeps the rule absolute rather than carved with an exception.
  const description = `Three plans. People join free, and you never pay on your own people. ${ladder}.`
  return {
    title: TITLE,
    description,
    alternates: { canonical: '/pricing' },
    openGraph: {
      ...OG_SITE,
      images: shareCardImages('page/pricing'),
      title: 'Frequency pricing: your own people are always free',
      description,
      url: '/pricing',
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      images: twitterCardImages('page/pricing'),
      title: 'Frequency pricing: your own people are always free',
      description,
    },
  }
}

// Article dates (SCAN-781). datePublished is the day this route first shipped (repository history:
// 2026-06-02). The Article is only emitted on the published branch, where the pages row always
// carries a real published_at, so dateModified is that day and no UPDATED literal is needed.
const PUBLISHED = '2026-06-02'

export default async function PricingPage() {
  // ── OPERATOR-PUBLISHED CONTENT WINS (owner directive, ADR-916) ─────────────────────────────
  //
  // `pricing` has been a row in EDITABLE_PAGES all along, so a janitor could open /edit/pricing,
  // rewrite the whole page, hit Publish, and see it saved. A visitor saw NONE of it, because this
  // route never read the published document the way the six other Puck-backed marketing pages do. An
  // operator control that silently does nothing is worse than no control: it invites someone to spend
  // an afternoon on copy that will never ship, and gives them no signal that it did not.
  //
  // 🔴 THE FALLBACK IS THE CODED PAGE, NOT getTemplate('pricing'). Every other route falls back
  // published -> template -> legacy, because their coded page is a last-resort relic. Here the
  // relationship is inverted: the coded page below is the DERIVED one, reading live prices, live
  // rates, and the real gate map, with no dollar figure or percentage typed anywhere in it. The Puck
  // template is a static document. Slotting it in as a middle rung would mean any deploy where nobody
  // has published silently downgrades /pricing from live figures to a snapshot. So there are two
  // rungs, not three, and the ordering says exactly what it means: a human's published words beat the
  // generated page, and nothing else does.
  const [input, page, live] = await Promise.all([
    pricingInput(),
    getPublishedPage('pricing'),
    getLiveData(createAdminClient()).catch(() => null),
  ])
  const published = page?.doc ?? null
  const members = memberOfferings(input)
  const spaces = spaceOfferings(input)

  // 🔴 THE PRICE SCHEMA IS EMITTED ON BOTH BRANCHES, and hoisting it here is the whole point.
  //
  // One Product/Offer per PAID offering. A free tier is not an Offer (a zero-price Product reads as
  // spam to answer engines; the FAQ carries the free story instead). Built from the same model the
  // page renders, so the schema can never drift from the table.
  //
  // It sits ABOVE the published-document branch because these are pure DERIVED PRICE FACTS: they come
  // from the offering model, not from anybody's copy, so they are equally true whichever body renders.
  // Leaving them below meant one Publish at /edit/pricing silently deleted every price node from the
  // highest-value answer-engine surface on the site — the exact asset this work exists to build, taken
  // out by an operator editing a paragraph and having no way to know.
  const priceSchema = frontOfferings(input)
    .filter((o) => o.monthlyCents > 0)
    .map((o) =>
      productSchema({
        title: `Frequency ${o.label}`,
        description: o.forWho,
        priceCents: o.monthlyCents,
        currency: 'usd',
        // Every plan here is a MONTHLY subscription. Without this the Offer publishes a bare price and
        // a $19/mo plan reads as a flat $19 purchase.
        billingPeriodCode: 'MON',
        path: '/pricing',
        sellerName: 'Frequency',
      }),
    )

  // The page stays editable (ADR-916): a document an operator published wins. Until one exists the
  // body is the Frequency pricing page, which reads the same live model, so nothing set in
  // /admin/pricing is lost. The FAQPage schema is carried by the generated body only, never over a
  // rewritten document.
  if (isWellFormed(published)) {
    return (
      <>
        <JsonLd data={[breadcrumbSchema([{ name: 'Pricing', path: '/pricing' }]), ...priceSchema]} />
        {/* Article schema for the published doc, the same way every other Puck-backed marketing route
            emits it (about, the-community, the-lab, the-quest). Without it a published /pricing ships
            strictly less structured data than the generated one it replaces.
            ⚠️ The FAQPage schema is deliberately NOT carried over: it is generated from the coded
            page's own FAQ copy, and asserting those answers over a body an operator has rewritten
            would publish text no visitor can see. The published document carries its own. */}
        <BlockDocJsonLd
          data={published}
          path="/pricing"
          title={TITLE}
          published={PUBLISHED}
          updated={latestDay(PUBLISHED, page?.published_at)}
        />
        <BlockRender config={platformConfig} data={published} metadata={live ? { live } : {}} />
      </>
    )
  }

  const faq = calculatorFirst
    ? localAnswers(pricingFaqFront(input), members.find((o) => o.id === 'crew')?.monthly ?? 'pay what you want')
    : pricingFaqFront(input)
  // The Crew amounts on the Member card's Crew side (owner 2026-12-14), read from the stored catalog.pwyw, never typed.
  const { pwyw } = await loadCatalogConfig()
  const crewAmounts = { cents: pwyw.presetCents, suggested: pwyw.suggestedCents, minCents: pwyw.minCents }
  // THE FOUNDING YEAR, IN PUBLIC (owner 2026-12-01, beta launch audit). Shown while it sells and a Founder
  // seat is left; the seat count is read at revalidation, and an unreadable count keeps the section up
  // without a number, the same way the checkout keeps selling.
  const taken = foundingYearOpen() ? await founderSeatsTaken() : null
  const founding =
    foundingYearOpen() && (taken === null || founderSeatsLeft(taken) > 0)
      ? { seatsLeft: taken === null ? null : founderSeatsLeft(taken) }
      : null
  // THE FOUNDING CLOCK (owner 2026-12-03 card: "Founding seats close Jan 31"). Counts whole Pacific days to the
  // last day a Founder seat can be claimed, read off COLLECTIVE_FOUNDING_ENDS_AT at revalidation, today counted.
  // Shown only while the Founding offer sells.
  const closesOn = pacificDay(new Date(Date.parse(COLLECTIVE_FOUNDING_ENDS_AT) - 1))
  const daysLeft = Math.round((Date.parse(closesOn) - Date.parse(pacificDay(new Date()))) / 86_400_000) + 1
  const beta = founding && daysLeft > 0 ? { endsLabel: COLLECTIVE_FOUNDING_ENDS_LABEL, daysLeft } : null
  return (
    <>
      {/* The breadcrumb is the trail the design's hero shows: Home / For spaces / Pricing. */}
      <JsonLd
        data={[
          breadcrumbSchema([
            { name: 'For spaces', path: '/spaces' },
            { name: 'Pricing', path: '/pricing' },
          ]),
          faqSchema(faq),
          ...priceSchema,
        ]}
      />
      {calculatorFirst ? (
        <LocalPricing
          members={members}
          spaces={spaces}
          grid={pricingCompareGrid(input)}
          faq={faq}
          domain={pricingAddOns(input).paid.find((row) => row.key === 'custom_domain') ?? null}
          trial={trialNote(input.values)}
          foundingYear={foundingYearOpen()}
        />
      ) : (
        <FrequencyPricing
          members={members}
          spaces={spaces}
          grid={pricingCompareGrid(input)}
          faq={faq}
          yearlyNote={annualDiscountNote(input.values)}
          addOns={pricingAddOns(input)}
          founding={founding}
          beta={beta}
          crewAmounts={crewAmounts}
        />
      )}
    </>
  )
}
