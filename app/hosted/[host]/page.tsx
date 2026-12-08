import type { Metadata } from 'next'
import { markAnonymousRender } from '@/lib/core/anonymous-render'
import { notFound } from 'next/navigation'
import { SitePage, siteMetadata } from '@/components/sites/site-page'
import { redirectChapterToSpacePage, redirectMovedSubdomain, redirectSubdomainToLiveDomain, resolveHostedSpace } from '@/lib/sites/hosted'

// A Space website's HOME page on the Space's own domain (PROG-E10 phase 2). proxy.ts rewrites
// `https://<domain>/` here; the render is the same SitePage /sites/<slug> uses, with links off the
// domain root.
// CACHED PER SPACE (PROG-E10 phase 5, LIVE-784): ISR, the app/(public) pattern. The empty
// generateStaticParams renders each site on its first visit and caches it; the `site:<slug>` tag its
// Space read carries (lib/sites/site-cache.ts) is expired by the owner's saves and the publish switch.
// markAnonymousRender keeps every viewer read on the render from reaching for cookies.
export const revalidate = 3600

export function generateStaticParams(): { host: string }[] {
  return []
}

export async function generateMetadata({ params }: { params: Promise<{ host: string }> }): Promise<Metadata> {
  const { host } = await params
  const space = await resolveHostedSpace(host)
  if (!space) return { title: 'Site', robots: { index: false } }
  return siteMetadata(space.slug)
}

export default async function HostedSiteHome({ params }: { params: Promise<{ host: string }> }) {
  markAnonymousRender()
  const { host } = await params
  const space = await resolveHostedSpace(host)
  if (!space) {
    // A Space that changed its handle (LIVE-3145): its old subdomain goes to the new one.
    await redirectMovedSubdomain(host, '/')
    notFound()
  }
  // SCAN-896: a subdomain whose site lives on its own domain sends the visitor there.
  await redirectSubdomainToLiveDomain(host, space, '/')
  // A chapter's address is its Space page until it publishes a website of its own.
  await redirectChapterToSpacePage(host, space, '/')
  return <SitePage slug={space.slug} base="" />
}
