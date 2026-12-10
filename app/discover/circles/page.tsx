import type { Metadata } from 'next'
import { shareCardImages, twitterCardImages } from '@/lib/og/share-card-url'
import { getPublicCircles } from '@/lib/discover'
import { loadCirclePulse } from '@/lib/circles/index-pulse'
import { honestCircleOrder } from '@/lib/circles/index-order'
import { meetupWhen } from '@/lib/circles/meetup-when'
import { getActiveTemplates, templatesEnabled } from '@/lib/circles/templates-data'
import { getPublicCircleKinds } from '@/lib/circles/public-kinds'
import { JsonLd } from '@/components/json-ld'
import { breadcrumbSchema, circleListSchema } from '@/lib/jsonld'
import { OG_SITE, SITE_NAME } from '@/lib/site'
import { FrequencyCircles } from '@/components/frequency/site/pages/discover/circles'

export const metadata: Metadata = {
  title: 'Community groups in North County San Diego',
  description:
    'Community groups in North County San Diego that meet around a shared activity. Check each Circle for meeting times, the town and how to join.',
  alternates: { canonical: '/discover/circles' },
  openGraph: {
    ...OG_SITE,
    images: shareCardImages('page/discover-circles'),
    title: `Community groups in North County San Diego · ${SITE_NAME}`,
    description: 'Community groups in North County San Diego that meet around a shared activity. Check each Circle for meeting times, the town and how to join.',
    url: '/discover/circles',
  },
  twitter: {
    card: 'summary_large_image', images: twitterCardImages('page/discover-circles'),
    title: `Community groups in North County San Diego · ${SITE_NAME}`,
    description: 'Community groups in North County San Diego that meet around a shared activity. Check each Circle for meeting times, the town and how to join.',
  },
}

export const revalidate = 3600

export default async function DiscoverCirclesPage() {
  const listed = await getPublicCircles(200)
  const [kinds, pulse] = await Promise.all([
    getPublicCircleKinds(listed.map((c) => c.id)),
    loadCirclePulse('public', listed.map((c) => c.id)),
  ])
  // The honest order (SCAN-1582): a meetup coming up first, then one held lately. The RPC hands the
  // list by member count, which with a handful of Circles only ranks the Host's own seat. A stable
  // sort, so Circles with nothing to tell apart keep the order they arrived in.
  const now = new Date()
  const order = honestCircleOrder(now)
  // Starter Circles as ideas to start from. A failed read or a closed gallery leaves the list empty.
  const starters = (await templatesEnabled().catch(() => false))
    ? (await getActiveTemplates().catch(() => [])).map((t) => ({ slug: t.slug, name: t.name, card: t.card, imageUrl: t.imageUrl }))
    : []
  // Each Circle's next public meetup, worded once here so the card prints a fact or nothing.
  const next = new Map<string, string>()
  for (const [id, p] of pulse) if (p.nextAt) next.set(id, meetupWhen(p.nextAt, now))
  const facts = (c: (typeof listed)[number]) => ({
    name: '',
    kind: kinds?.get(c.id) ?? ('business' as const),
    nextAt: pulse.get(c.id)?.nextAt,
    lastAt: pulse.get(c.id)?.lastAt,
    createdAt: '',
  })
  const circles = [...listed].sort((a, b) => order(facts(a), facts(b)))
  const schema = [
    breadcrumbSchema([
      { name: 'Discover', path: '/discover' },
      { name: 'Circles', path: '/discover/circles' },
    ]),
    circleListSchema(circles, 'Community groups in North County San Diego on Frequency'),
  ]
  return (
    <>
      <JsonLd data={schema} />
      <FrequencyCircles circles={circles} kinds={kinds} starters={starters} next={next} />
    </>
  )
}
