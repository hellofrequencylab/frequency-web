import type { Metadata } from 'next'
import { markAnonymousRender } from '@/lib/core/anonymous-render'
import { notFound } from 'next/navigation'
import { SitePage, siteEventMetadata } from '@/components/sites/site-page'
import { redirectMovedSubdomain, redirectSubdomainToLiveDomain, resolveHostedSpace } from '@/lib/sites/hosted'
import { SITE_EVENTS_SEGMENT } from '@/lib/sites/host'

// An event on a Space website (LIVE-3879). proxy.ts rewrites `https://<site>/events/<slug>` here, and the site draws
// the event with its own RSVP and ticket door inside its chrome. Only `events` has a second segment today; any other
// pair is not a page of the site. ISR like every site page; the join door's counts are read fresh by its own reads.
export const revalidate = 300

export function generateStaticParams(): { host: string; page: string; item: string }[] {
  return []
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ host: string; page: string; item: string }>
}): Promise<Metadata> {
  const { host, page, item } = await params
  if (page !== SITE_EVENTS_SEGMENT) return { title: 'Not found', robots: { index: false } }
  const space = await resolveHostedSpace(host)
  if (!space) return { title: 'Site', robots: { index: false } }
  return siteEventMetadata(space.slug, item)
}

export default async function HostedSiteEventPage({
  params,
}: {
  params: Promise<{ host: string; page: string; item: string }>
}) {
  markAnonymousRender()
  const { host, page, item } = await params
  if (page !== SITE_EVENTS_SEGMENT) notFound()
  const path = `/${SITE_EVENTS_SEGMENT}/${item}`
  const space = await resolveHostedSpace(host)
  if (!space) {
    await redirectMovedSubdomain(host, path)
    notFound()
  }
  await redirectSubdomainToLiveDomain(host, space, path)
  return <SitePage slug={space.slug} pageSlug={SITE_EVENTS_SEGMENT} eventSlug={item} base="" />
}
