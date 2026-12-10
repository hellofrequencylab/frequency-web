import { getSpaceBySlug, getSpaceVisibility } from '@/lib/spaces/store'
import { readHeroConfig, resolveHero } from '@/lib/spaces/hero-config'
import { defaultPrimaryCtaLabel } from '@/lib/spaces/profile-config'
import { coverPlaceholderFor } from '@/lib/spaces/cover-placeholder'
import { spaceTypeLabel } from '@/components/spaces/space-type'
import { coverPlaceholderDataUrl } from '@/lib/og/local-image'
import { stageCardResponse } from '@/lib/og/stage-card'
import { SITE_NAME } from '@/lib/site'

// ── THE SPACE CARD, for the profile and for every page of it (SCAN-1612) ──────────────────────────
//
// The profile root (app/(public)/spaces/[slug]/opengraph-image.tsx) and its pages (Book, Calendar,
// Shop, Contact, a custom page, all under app/(main)/spaces/[slug]/(profile)) are in different route
// groups, so the root's file card never reached the pages. They shipped the general Frequency card
// instead: 112 of 534 sitemap URLs on 2026-12-10, and /spaces/<slug>/events shipped none at all. Both
// now draw THIS card: the root with the Space type as its kicker, a page with the page's own name.
//
// PRIVACY (unchanged contract): a private, missing or inactive Space gets the neutral card with no name,
// type, cover or logo, whichever page asked.

/** A page's kicker and button. A custom page reads its label from the segment. */
const PAGE_FACES: Record<string, { kicker: string; cta: string }> = {
  book: { kicker: 'Book', cta: 'Book' },
  calendar: { kicker: 'Calendar', cta: 'See dates' },
  events: { kicker: 'Calendar', cta: 'See dates' },
  circles: { kicker: 'Circles', cta: 'Join' },
  community: { kicker: 'Community', cta: 'Join' },
  discussion: { kicker: 'Community', cta: 'Join' },
  people: { kicker: 'People', cta: 'Meet them' },
  collaborators: { kicker: 'Collaborators', cta: 'Meet them' },
  memberships: { kicker: 'Memberships', cta: 'Join' },
  shop: { kicker: 'Shop', cta: 'Shop' },
  contact: { kicker: 'Contact', cta: 'Say hi' },
  reviews: { kicker: 'Reviews', cta: 'Read' },
  program: { kicker: 'Program', cta: 'Join' },
}

/** "creator-lab" -> "Creator Lab". Only letters, digits and dashes reach it (the route checks). */
function labelFromSegment(segment: string): string {
  return segment
    .split('-')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ')
}

/** The kicker and button for one page of a Space, or the profile's own when `segment` is absent. */
function spacePageFace(segment: string | null, typeLabel: string, profileCta: string): { kicker: string; cta: string } {
  if (!segment) return { kicker: typeLabel, cta: profileCta }
  return PAGE_FACES[segment] ?? { kicker: labelFromSegment(segment).slice(0, 24) || typeLabel, cta: 'View' }
}

/** Render a Space's share card. Never throws on a missing image (stageCardResponse falls back). */
export async function spaceCardResponse(slug: string, segment: string | null = null): Promise<Response> {
  const [space, visibility] = await Promise.all([getSpaceBySlug(slug), getSpaceVisibility(slug)])

  const isPublic = !!space && space.status === 'active' && visibility !== 'private'

  if (!isPublic || !space) {
    return stageCardResponse({
      kicker: SITE_NAME,
      title: `A space on ${SITE_NAME}`,
      line: `A community on ${SITE_NAME}`,
    })
  }

  const brandName = space.brandName?.trim() || space.name
  const hero = resolveHero({
    config: readHeroConfig(space.preferences),
    preferences: space.preferences,
    base: `/spaces/${space.slug}`,
    brandName,
    tagline: space.tagline ?? null,
    defaultCtaLabel: defaultPrimaryCtaLabel(space.type),
  })
  const initials = brandName
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()
  const face = spacePageFace(segment, spaceTypeLabel(space.type), 'Join')

  return stageCardResponse({
    kicker: face.kicker,
    // A page leads with the brand: "Book" over a hero heading would name neither.
    title: segment ? brandName : hero.heading,
    line: hero.tagline,
    cta: face.cta,
    coverUrl: space.coverImageUrl,
    coverPlaceholder: await coverPlaceholderDataUrl(coverPlaceholderFor(space.id)),
    logoUrl: space.brandLogoUrl,
    initials,
    accent: space.brandAccent,
  })
}
