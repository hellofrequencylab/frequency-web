import { mayWearTheme, type SiteStyle } from '@/lib/theme/site-style'
import { alloyMetal } from '@/lib/theme/alloy'
import { loadMensworkLive } from '@/lib/sites/menswork-data'
import { readSiteBooking } from '@/lib/sites/site-booking'
import { listPublicSpaceCatalog } from '@/lib/commerce/products'
import { listMembershipTiers } from '@/lib/spaces/memberships'
import { readProfileData } from '@/lib/spaces/profile-data'
import { getSpaceFaqs, getSpaceReviews } from '@/lib/spaces/content-data'
import { formatDuration } from '@/lib/sites/house-theme'
import { appOrigin } from '@/lib/sites/host'
import { spacePaymentsVerdict } from '@/lib/pricing/payments-gate'
import { readStorefrontConfig } from '@/lib/spaces/storefront'
import type { Space } from '@/lib/spaces/types'
import { COPPER_ARMORY_FONT_CLASS } from './copper-armory-fonts'
import { ALLOY_KIT_CSS } from './alloy-css'
import { AlloySite, type AlloyEvent, type AlloyGroup, type AlloyLibraryItem, type AlloyLink, type AlloyPlan, type AlloyProduct, type AlloyService } from './alloy-site'
import { ALLOY_FEATURE_PAGES, ALLOY_PAGES, alloyHref, type AlloyPage } from './alloy-pages'

// THE PUBLIC ALLOY SITE, SERVER HALF. SitePage hands a page here when the Space wears the public `alloy` theme and the
// address is one of the kit's pages. A feature page (Book, Membership, Groups, Library) draws only while the Space has that
// feature; otherwise, and for any other address, the normal site render answers, so nothing the owner saved is hidden.
// Everything drawn is the Space's own, read with no viewer through the same public readers the Space page uses.

/** The kit page a site address maps to, or null when this Space or address is not the Alloy kit. */
export function alloyPageOf(theme: string, slug: string, pageSlug: string): AlloyPage | null {
  if (theme !== 'alloy' || !mayWearTheme('alloy', slug)) return null
  return (ALLOY_PAGES as readonly string[]).includes(pageSlug) ? (pageSlug as AlloyPage) : null
}

// Stored starts are the wall clock written as UTC parts (lib/time/zone.ts), so they are read back in UTC.
const DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' })
const DATE = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })
const TIME = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' })
const EVENTS_SHOWN = 8
const money = (cents: number) => '$' + (cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100))

const CORNERS = { square: 'sharp', subtle: 'forged', soft: 'soft' } as const
const SPACING = { compact: 'tight', balanced: 'standard', airy: 'roomy' } as const

export async function AlloyPublicPage({ space, page, siteBase, siteStyle, cta }: {
  space: Pick<Space, 'id' | 'slug' | 'name' | 'brandName' | 'brandLogoUrl' | 'tagline' | 'about' | 'city' | 'preferences'>
  page: AlloyPage
  siteBase: string
  siteStyle: SiteStyle
  cta: AlloyLink | null
}) {
  const origin = appOrigin()
  const [catalog, live, booking, tiers, payments, faqs, reviews] = await Promise.all([
    listPublicSpaceCatalog(space.id),
    loadMensworkLive(space.id, { events: true, circles: true, journeys: true }),
    readSiteBooking(space.id),
    listMembershipTiers(space.id),
    // The same gate the Market page reads (app/(public)/market/[id]): a piece pays by card only where that page offers Buy.
    spacePaymentsVerdict(space.id, { also: 'space_storefront' }).catch(() => null),
    getSpaceFaqs(space.id),
    getSpaceReviews(space.id),
  ])
  // A piece's own Frequency page serves only while it is in the Market or the Shop tab is published, and it takes a card
  // only while the Space clears the payments gate. Anything else is claimed through the contact door.
  const shopOpen = readStorefrontConfig(space.preferences).published
  const cardsOk = payments?.ok === true
  const products: AlloyProduct[] = catalog.map((p) => ({
    id: p.id,
    name: p.title,
    description: (p.description ?? '').trim(),
    category: p.category?.trim() || 'Shop',
    priceCents: p.priceCents,
    images: p.images.filter((src) => /^https?:\/\//.test(src) || src.startsWith('/')),
    stock: p.stock,
    href: `${origin}/market/${p.id}`,
    payable: cardsOk && (p.marketPublished || shopOpen),
  }))
  const events: AlloyEvent[] = live.events
    .slice()
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .slice(0, EVENTS_SHOWN)
    .map((e) => { const at = new Date(e.startsAt); return { id: e.id, day: DAY.format(at), date: DATE.format(at), time: TIME.format(at), title: e.title, place: e.location ?? '', href: `${origin}/events/${e.slug}` } })
  const plans: AlloyPlan[] = tiers.map((t) => ({
    id: t.id ?? t.name,
    name: t.name,
    price: t.priceCents ? money(t.priceCents) : '$0',
    per: t.priceCents ? '/ month' : 'free',
    blurb: t.description?.trim() ?? '',
    features: t.benefits,
    href: `${origin}/spaces/${space.slug}/memberships`,
  }))
  const groups: AlloyGroup[] = live.circles.map((c) => ({ id: c.id, name: c.name, place: c.neighborhood ?? c.meets ?? '', body: (c.about ?? '').trim().slice(0, 160), image: c.imageUrl, href: `${origin}/circles/${c.slug}` }))
  const library: AlloyLibraryItem[] = live.journeys.map((j) => ({ id: j.id, title: j.title, kind: 'Journey', meta: `${j.phases.length} ${j.phases.length === 1 ? 'part' : 'parts'}`, image: j.coverImage, href: `${origin}/journeys/${j.slug}` }))
  const services: AlloyService[] = booking.takesBookings
    ? booking.services.map((s) => ({ id: s.id, name: s.name, line: (s.description ?? '').trim(), price: s.priceCents ? `${s.priceMode === 'from' ? 'From ' : ''}${money(s.priceCents)}` : 'Free', length: formatDuration(s.durationMinutes) ?? '' }))
    : []

  // A feature page with nothing behind it is not served here; the normal render (and its 404) answers instead.
  const feature = ALLOY_FEATURE_PAGES[page]
  const has = { booking: services.length > 0, plans: plans.length > 0, circles: groups.length > 0, journeys: library.length > 0 }
  if (feature && !has[feature]) return null

  const profile = readProfileData(space.preferences)
  const look = siteStyle.look
  const register = siteStyle.dials?.register === 'day' ? 'day' : 'night'
  const name = space.brandName?.trim() || space.name
  return <div className={COPPER_ARMORY_FONT_CLASS}>
    <style>{ALLOY_KIT_CSS}</style>
    <AlloySite
      page={page}
      slug={space.slug}
      siteBase={siteBase}
      brand={{ name, logo: space.brandLogoUrl ?? null, tagline: space.tagline?.trim() || null, about: (profile.about ?? space.about ?? '').trim() }}
      mode={register}
      metal={alloyMetal(siteStyle.dials?.accent)}
      corners={CORNERS[(look.corners ?? 'subtle') as keyof typeof CORNERS] ?? 'forged'}
      spacing={SPACING[(look.spacing ?? 'balanced') as keyof typeof SPACING] ?? 'standard'}
      header={look.header === 'pill' ? 'pill' : 'bar'}
      footer={look.footer === 'minimal' ? 'minimal' : 'full'}
      products={products}
      events={events}
      plans={plans}
      groups={groups}
      library={library}
      services={services}
      questions={faqs.filter((f) => f.question && f.answer).map((f) => ({ title: f.question, body: f.answer }))}
      reviews={reviews.latest.filter((r) => r.body.trim()).map((r) => ({ id: r.id, quote: r.body.trim(), name: r.author?.displayName ?? 'Member', rating: r.rating }))}
      bookHref={booking.takesBookings ? `${origin}/spaces/${space.slug}/book` : null}
      // The site's default header call is "Become a member"; with no plans it would open a Space page with nothing to join.
      cta={plans.length === 0 && cta && /member/i.test(cta.label) ? { label: 'Explore the Shop', href: alloyHref(siteBase, 'home', 'shop') } : cta}
      join={{ label: 'Join', href: `${origin}/spaces/${space.slug}` }}
      contact={{ place: profile.address?.trim() || space.city?.trim() || null, email: profile.email?.trim() || null, phone: profile.phone?.trim() || null, hours: profile.hours?.trim() || null }}
    />
  </div>
}
