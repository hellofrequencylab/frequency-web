import { spaceCardResponse } from '@/lib/og/space-card'
import { stageCardResponse } from '@/lib/og/stage-card'
import { OG_CONTENT_TYPE } from '@/lib/og/content-type'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { readSpaceSpotlight } from '@/lib/spaces/spotlight'
import { SITE_NAME } from '@/lib/site'

export const runtime = 'nodejs'
export const alt = `A spotlight on ${SITE_NAME}`
export const size = { width: 1200, height: 630 }
export const contentType = OG_CONTENT_TYPE

// The share card for a Space's Spotlight (LIVE-853): the SAME card the Space profile shares (cover, logo,
// name, tagline, with the identity-free fallback for a private Space), so a link-in-bio post previews as
// the Space it opens. The Spotlight route sits outside the (public) group, so it does not inherit that
// segment's card and names it here; one module, so the two cards cannot drift.
//
// WITHDRAWN WITH THE PAGE. The card follows the Spotlight's own publish switch, read the way the page reads it
// (page.tsx, publishedSpace): an unpublished Spotlight, or a Space this route would 404 for, gets the blank
// Spotlight card that names no Space, the same one a hidden personal Spotlight gets. And no shared cache keeps
// either card: every other card sits on the CDN for a day and stale for a week (lib/og/deliver.ts), and
// nothing can expire a CDN copy from the publish switch.
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const space = await getVisibleSpaceBySlug(slug, null).catch(() => null)
  const live = !!space && readSpaceSpotlight(space.preferences).published
  const card = live
    ? await spaceCardResponse(slug)
    : await stageCardResponse({ kicker: 'Spotlight', cta: 'View', title: 'Spotlight', line: `Spotlights on ${SITE_NAME}`, logoUrl: null, initials: null })
  card.headers.set('Cache-Control', 'public, max-age=0, must-revalidate')
  return card
}
