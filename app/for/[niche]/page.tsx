import type { Metadata } from 'next'
import { shareCardImages, twitterCardImages } from '@/lib/og/share-card-url'
import { notFound } from 'next/navigation'
import { JsonLd } from '@/components/json-ld'
import { breadcrumbSchema, faqSchema, productSchema } from '@/lib/jsonld'
import { loadPricingInput } from '@/lib/pricing/pricing-input'
import { getFunnelConfig, funnelSlugs } from '@/lib/marketing/funnel-config'
import { OG_SITE } from '@/lib/site'
import { NicheDoor } from '@/components/frequency/site/pages/funnel/niche/niche-door'
import { getWhatsOn } from '@/components/frequency/site/pages/shared/data'
import { ROUTES as SITE_PATHS } from '@/lib/frequency/site-nav'
import { OutreachStepView } from '@/components/analytics/outreach-step'

// THE OPERATOR FUNNEL DOOR (ADR-591). One conversion template, one config per niche. STATIC:
// generated at build from the funnel registry; `dynamicParams=false` so an unknown niche 404s. ISR: the
// config's prices and rates are built from the OPERATOR'S pricing input (loadPricingInput, the same
// reads /pricing and llms.txt make, once per revalidation), so an /admin/pricing edit moves the doors
// with the rest of the marketing surfaces (SCAN-793).
export const revalidate = 3600
export const dynamicParams = false

export function generateStaticParams(): { niche: string }[] {
  return funnelSlugs().map((niche) => ({ niche }))
}

export async function generateMetadata({ params }: { params: Promise<{ niche: string }> }): Promise<Metadata> {
  const { niche } = await params
  const config = getFunnelConfig(niche, await loadPricingInput())
  if (!config) return {}
  const { hero } = config
  // The <title> leads with the niche keyword (the h1 is a benefit line); OG/Twitter keep the fuller
  // headline. The meta description is answer-first and length-safe, falling back to the hero subhead.
  const pageTitle = hero.seoTitle ?? hero.h1
  const ogTitle = `${hero.h1} ${hero.eyebrow}`
  const description = config.metaDescription ?? hero.subhead
  const path = `/for/${niche}`
  return {
    title: pageTitle,
    description,
    alternates: { canonical: path },
    openGraph: { ...OG_SITE, images: shareCardImages(`for/${niche}`, hero.h1), title: ogTitle, description, url: path, type: 'website' },
    twitter: { card: 'summary_large_image', title: ogTitle, description, images: twitterCardImages(`for/${niche}`) },
  }
}

export default async function FunnelDoorPage({ params }: { params: Promise<{ niche: string }> }) {
  const { niche } = await params
  const input = await loadPricingInput()
  const config = getFunnelConfig(niche, input)
  if (!config) notFound()

  const path = `/for/${niche}`
  // The Offer is Business, where selling starts, at its founding monthly rate from the same resolved catalog
  // the copy interpolates. Non Profit is a switch on Business for verified 501(c)(3) organizations, not a
  // plan (owner 2026-12-02, LIVE-2903), so no door publishes it to search as a product of its own. A nonprofit
  // door shows Business at Non Profit pricing, so its Offer is that price, and the schema matches the page.
  const priceCents = (config.nonprofit ? input.catalog.nonprofit_seat : input.catalog.business_base).month.foundingCents
  // The town's week for the door's calendar strip (hidden when nothing is on). Anonymous read, ISR-safe.
  const week = (await getWhatsOn(3)).events

  return (
    <>
      <JsonLd
        data={[
          breadcrumbSchema([
            { name: 'Frequency', path: '/' },
            // The visible breadcrumb on the Frequency body: Home, For spaces, the door.
            { name: 'For spaces', path: SITE_PATHS.spaces },
            { name: config.hero.eyebrow, path },
          ]),
          faqSchema(config.faq.map((f) => ({ q: f.q, a: f.a }))),
          // The Network door quotes no price (the Network plan's number lives on /pricing), so it carries no
          // Offer: a Business rate on a Network page would be a wrong price in search and AI answers (LIVE-1132).
          ...(config.slug === 'networks'
            ? []
            : [
                productSchema({
                  title: 'Frequency Business',
                  description: config.hero.subhead,
                  priceCents,
                  currency: 'usd',
                  // A founding MONTHLY rate: without the period code the Offer reads as a one-off
                  // purchase — the exact lie productSchema's own doc warns about. /pricing passes it.
                  billingPeriodCode: 'MON',
                  path,
                  sellerName: 'Frequency',
                }),
              ]),
        ]}
      />
      <NicheDoor config={config} week={week} />
      {/* EMAIL-127: a cookie-free first-party count of this door's views, with the outreach tags when a cold email sent them. */}
      <OutreachStepView page="niche" />
    </>
  )
}
