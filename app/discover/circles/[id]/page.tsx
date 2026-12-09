import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { cache } from 'react'
import { createPublicClient } from '@/lib/supabase/public'
import { getPublicCircle, getPublicCircles } from '@/lib/discover'
import { localSearchTitle, searchDescription } from '@/lib/discover-search-copy'
import { retiredSpaceCircleHome } from '@/lib/circles/retired-space-circle'
import { resolveDetailHero } from '@/lib/layout/detail-hero'
import { loadCirclePulse } from '@/lib/circles/index-pulse'
import { meetupWhen } from '@/lib/circles/meetup-when'
import { loadCircleProgram } from '@/lib/programs/circle-program'
import { OG_SITE, SITE_NAME } from '@/lib/site'
import { JsonLd } from '@/components/json-ld'
import { breadcrumbSchema, circleSchema } from '@/lib/jsonld'
import { FrequencyCircle } from '@/components/frequency/site/pages/discover/circles'

export const revalidate = 3600

const readCircle = cache(async (key: string) => {
  const circle = await getPublicCircle(key)
  if (!circle) return null
  const { data } = await createPublicClient().from('circles').select('unlisted').eq('id', circle.id).maybeSingle()
  return { circle, listed: data?.unlisted === false }
})

// Pre-render the public circles the discover layer already lists (the same
// redaction-safe RPC the index and the sitemap read, capped at 200 server-side and
// ordered by member_count, so the set is bounded and the busiest circles are the
// ones that land in the prerender manifest). Without this the route never enters
// that manifest and `revalidate` above is inert. Newer circles still render on
// demand (dynamicParams defaults true) and join the set on revalidate.
// Falls back to [] when Supabase credentials are absent (CI / preview without env vars).
export async function generateStaticParams() {
  const circles = await getPublicCircles(200).catch(() => [])
  // The SLUG, not the id (LIVE-182): the prerendered param has to be the URL the sitemap
  // advertises and the canonical points at, or the manifest holds a set nothing links to.
  return circles.map((c) => ({ id: c.slug ?? c.id }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const result = await readCircle(id)
  if (!result) return { title: 'Circle not found' }
  const { circle, listed } = result

  // SCAN-1597: the page says it is a Circle, so its title never matches the Program or Space of the same name.
  const named = /\bcircle\b/i.test(circle.name) ? circle.name : `${circle.name} Circle`
  const title = localSearchTitle(named, circle.type === 'online' ? null : circle.city)
  const description = searchDescription(
    circle.about,
    `Explore ${title}, a Frequency Circle. See what the group is about and how to join.`,
  )
  return {
    title,
    description,
    ...(listed
      ? { alternates: { canonical: `/discover/circles/${circle.slug ?? circle.id}` } }
      : { robots: { index: false, follow: true } }),
    openGraph: {
      ...OG_SITE,
      title: `${title} · ${SITE_NAME}`,
      description,
      url: `/discover/circles/${circle.slug ?? circle.id}`,
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} · ${SITE_NAME}`,
      description,
    },
  }
}

export default async function CirclePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const result = await readCircle(id)
  if (!result) {
    // A retired Space Circle (archived by the cutover, ADR-1938) forwards to its Space's page.
    const home = await retiredSpaceCircleHome(id)
    if (home) permanentRedirect(home)
    notFound()
  }

  const { circle, listed } = result

  // 🔴 THE UUID FORM 308s TO THE SLUG (LIVE-182). Both resolve — a printed QR code, a pasted link
  // and an existing citation must all keep working — but exactly one of them is the URL, and a
  // page reachable at two addresses splits its own crawl signal. The canonical below says which;
  // the redirect makes the browser agree. Guarded on the slug actually differing, so this can
  // never loop, and issued only for the legacy form because a slug request is already correct.
  if (id !== circle.slug && circle.slug) permanentRedirect(`/discover/circles/${circle.slug}`)

  // The standard entity cover (PROG-P5, ADR-1117). This is the RUNG-3 case in production: the
  // public Circle read (`public_circle_by_id`) exposes no image at all, so the section default in
  // DETAIL_HERO_DEFAULTS is the only thing that can give this page a band. An operator who sets a
  // header image on /discover/circles in Settings replaces it for every public Circle at once.
  const hero = await resolveDetailHero(`/discover/circles/${circle.slug ?? circle.id}`)
  // The next PUBLIC meetup, if one is on the calendar. The read fails safe to nothing.
  const now = new Date()
  const nextAt = (await loadCirclePulse('public', [circle.id], now)).get(circle.id)?.nextAt
  const next = nextAt ? meetupWhen(nextAt, now) : null
  // The house Program this Circle belongs to, if any: the page then offers "Start a [Program] Circle".
  const program = await loadCircleProgram(createPublicClient() as never, circle.id)
  const schema = [
    breadcrumbSchema([
      { name: 'Discover', path: '/discover' },
      { name: 'Circles', path: '/discover/circles' },
      { name: circle.name, path: `/discover/circles/${circle.slug ?? circle.id}` },
    ]),
    // A circle as schema.org/Organization (a small local group) — the tested
    // helper so it stays consistent with every other /discover entity schema.
    circleSchema(circle),
  ]
  return (
    <>
      {listed && <JsonLd data={schema} />}
      <FrequencyCircle circle={circle} image={hero.coverImage} next={next} program={program} />
    </>
  )
}
