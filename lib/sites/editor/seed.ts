import { isAssetRef } from '@/lib/library/asset-ref'
import type { Data, ContentItem } from '@/lib/page-editor/types'
import { siteTheme } from '@/lib/theme/site-style'
import { resolveRows } from '@/lib/entity-blocks/layout'
import { readTypeKeyedGrid } from '@/lib/entity-blocks/node-projection'
import { readSiteHero } from '@/lib/spaces/website'
import { readHeroConfig } from '@/lib/spaces/hero-config'
import type { WebsiteTheme } from './state'
import type { Space } from '@/lib/spaces/types'

const TYPES: Record<string, string> = {
  editorial: 'EditorialSection', cardGrid: 'CardGrid', zigzag: 'Zigzag', features: 'FeatureGrid',
  accentBeat: 'AccentBeat', photoHero: 'PhotoHero', displayHeading: 'DisplayHeading', prose: 'Prose',
  heading: 'Heading', text: 'Text', image: 'Image', gallery: 'Gallery', quote: 'Quote', divider: 'Divider',
  events: 'SpaceEvents', circles: 'SpaceCommunity', practices: 'SpacePractices', faq: 'SpaceFAQ',
  offerings: 'SpaceOfferings', memberships: 'SpaceCTA', contactForm: 'SpaceContact',
  about: 'SpaceAbout', story: 'SpaceAbout', stats: 'SpaceHighlights', booking: 'SpaceBooking',
  journeys: 'SpacePractices', team: 'SpaceTeam', reviews: 'SpaceReviews', contact: 'SpaceContact', business: 'SpaceBusiness',
  callout: 'SpaceCallout', links: 'LinkTree', embed: 'SpotlightEmbed',
}

/** Import original content and original asset URLs once; never the screenshot crops. */
/** What the live site's hero shows before any editor publish (components/sites/house-home.tsx): the Space's
 *  header button. Passed in so the first draft keeps it (LIVE-3134). */
export interface LiveHeroButtons { cta?: { label: string; href: string } | null }

/** The anchor the live house home gives its steps section (lib/sites/house-theme.ts HOUSE_NAV.steps). */
const STEPS_ANCHOR = 'approach'

const plain = (v: unknown): string => (typeof v === 'string' ? v.replace(/\*/g, '').trim() : '')

export function seedWebsiteHome(space: Space, fallback: Data, live: LiveHeroButtons = {}): Data {
  const prefs = (space.preferences ?? {}) as Record<string, unknown>
  const grid = readTypeKeyedGrid(prefs.profileLayout)
  if (!grid) return withWebsiteIds(fallback)
  const name = space.brandName?.trim() || space.name
  const hero = readSiteHero(prefs)
  const profileHero = readHeroConfig(prefs)
  // KEEP THE LIVE HERO (LIVE-3134). Before the first publish the website is the house home, whose hero
  // carries the community pill, the header button and a steps link. A first draft that dropped them lost
  // them from the live site on Publish (Conscious Copper Armory, 2026-12-07), so each one is seeded here,
  // with the same fallbacks the house home uses.
  const blocksOn = new Set(resolveRows(grid, 'site').flatMap((row) => row.cells.flat()))
  const bag = (id: string): Record<string, unknown> => (grid.content?.[id] ?? {}) as Record<string, unknown>
  const pill = blocksOn.has('memberships') || blocksOn.has('circles') ? plain({ ...bag('circles'), ...bag('memberships') }.ctaLabel) : ''
  const stepsLabel = blocksOn.has('cardGrid') ? plain(bag('cardGrid').eyebrow) || plain(bag('cardGrid').title) : ''
  const primary = hero.action ?? (live.cta?.label && live.cta.href ? live.cta : undefined)
  const secondary = hero.secondary ?? (stepsLabel ? { label: stepsLabel, href: `#${STEPS_ANCHOR}` } : undefined)
  const content: ContentItem[] = [{ type: 'PhotoHero', props: {
    id: 'website-hero', content: 'below', variant: 'image', title: hero.heading ?? profileHero.heading ?? name,
    eyebrow: hero.eyebrow ?? profileHero.eyebrow ?? pill,
    subtitle: hero.tagline ?? profileHero.tagline ?? space.tagline ?? '',
    image: space.coverImageUrl ?? '', alt: name,
    actionPrimaryLabel: primary?.label ?? '', actionPrimaryHref: primary?.href ?? '',
    actionSecondaryLabel: secondary?.label ?? '', actionSecondaryHref: secondary?.href ?? '',
  } }]
  // One website block per block TYPE. The legacy Space document keys its authored bags by type, so a
  // type placed twice (legal since E0 task 10) still has exactly one bag to import; emitting it twice
  // would duplicate the copy and the `website-<id>` id.
  const seeded = new Set<string>()
  for (const row of resolveRows(grid, 'site')) for (const id of row.cells.flat()) {
    const type = TYPES[id]
    if (!type || seeded.has(id)) continue
    seeded.add(id)
    const authored = grid.content?.[id]
    const originals = fallback.content.filter((block) => block.type === type)
    if (!authored && originals.length) {
      content.push(...originals.map((block, index) => ({ ...block, props: { ...block.props, id: `website-${id}-${index}` } })))
    } else content.push({ type, props: { ...entityWebsiteProps(id, authored ?? {}), id: `website-${id}` } })
  }
  // The steps section keeps the anchor the hero's steps link points at.
  const root = secondary?.href === `#${STEPS_ANCHOR}` && content.some((b) => b.props.id === 'website-cardGrid')
    ? { props: { websiteLayout: { 'website-cardGrid': { desktop: { anchor: STEPS_ANCHOR } } } } }
    : {}
  return { root, content } as Data
}

export function withWebsiteIds(doc: Data): Data {
  const ids = new Set<string>()
  let count = 0
  function normalize(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(normalize)
    if (!value || typeof value !== 'object') return value
    const object = value as Record<string, unknown>
    const next = Object.fromEntries(Object.entries(object).map(([key, child]) => [key, normalize(child)]))
    if (typeof next.type === 'string' && next.props && typeof next.props === 'object' && !Array.isArray(next.props)) {
      const props = next.props as Record<string, unknown>
      let id = typeof props.id === 'string' && props.id.trim() ? props.id : `website-${count++}`
      while (ids.has(id)) id = `website-${count++}`
      ids.add(id); next.props = { ...props, id }
    }
    return next
  }
  return { ...doc, content: normalize(doc.content.filter((b) => b.type !== 'SpaceIdentityHeader')) as ContentItem[] }
}

/** Bridge the existing entity rail's authored field names to registered page blocks. */
export function entityWebsiteProps(id: string, p: Record<string, unknown>): Record<string, unknown> {
  const shared = { ...p }
  if (id === 'heading') return { ...shared, title: p.text ?? p.title ?? '' }
  if (id === 'text') return { ...shared, body: p.text ?? p.body ?? '' }
  if (id === 'image') return { ...shared, image: p.src ?? p.image ?? '' }
  if (id === 'quote') return { ...shared, quote: p.text ?? p.quote ?? '', attribution: p.by ?? p.attribution ?? '' }
  if (id === 'gallery') return { ...shared, items: Array.isArray(p.images) ? p.images.map((image) => typeof image === 'string' || isAssetRef(image) ? { image } : { ...image, image: image.src ?? image.image ?? '' }) : p.items ?? [] }
  if (id === 'editorial' || id === 'zigzag') return { ...shared, lead: p.body ?? p.lead ?? '', body: id === 'editorial' ? 'prose' : 'lead' }
  if (id === 'features') return { ...shared, items: Array.isArray(p.items) ? p.items.map((item) => ({ ...item, body: item.text ?? item.body ?? '', href: item.url ?? item.href ?? '' })) : [] }
  if (id === 'cardGrid') return { ...shared, cards: Array.isArray(p.cards) ? p.cards.map((card) => ({ ...card, body: card.text ?? card.body ?? '' })) : [] }
  if (id === 'photoHero') return { ...shared, display: p.display ?? 'overlay', actionPrimaryLabel: p.buttonOn === false ? '' : p.buttonLabel ?? '', actionPrimaryHref: p.buttonUrl ?? '' }
  if (id === 'accentBeat') return { ...shared, mode: 'cta', ctaLabel: p.buttonOn === false ? '' : p.buttonLabel ?? '', ctaHref: p.buttonUrl ?? '' }
  if (id === 'memberships') return { ...shared, heading: p.title ?? p.heading ?? 'Memberships', ctaLabel: p.ctaLabel ?? 'View memberships', ctaHref: '/book' }
  if (['about', 'story', 'callout', 'events', 'circles', 'practices', 'journeys', 'offerings', 'contactForm', 'reviews', 'faq', 'team'].includes(id)) return { ...shared, heading: p.title ?? p.heading ?? '' }
  return shared
}

export function initialWebsiteTheme(preferences: unknown): WebsiteTheme {
  const p = preferences && typeof preferences === 'object' ? preferences as Record<string, unknown> : {}
  const theme = typeof p.websiteTheme === 'string' ? p.websiteTheme : typeof p.theme === 'string' ? p.theme : ''
  if (theme.toLowerCase() === 'midnight') return 'Midnight'
  if (theme.toLowerCase() === 'designer') return 'Designer'
  if (theme.toLowerCase() === 'dawn') return 'DAWN'
  // Only a SAVED site style reads as Wildheart: nothing applies the theme on its own (owner ruling 2026-10-12).
  if (siteTheme(preferences) === 'wildheart') return 'Wildheart'
  if (siteTheme(preferences) === 'network') return 'Network'
  if (siteTheme(preferences) === 'network-kit') return 'NetworkKit'
  if (siteTheme(preferences) === 'temple') return 'Temple'
  if (siteTheme(preferences) === 'temple-kit') return 'TempleKit'
  if (siteTheme(preferences) === 'midnight') return 'Midnight'
  if (siteTheme(preferences) === 'designer') return 'Designer'
  if (siteTheme(preferences) === 'free-human') return 'FreeHuman'
  return siteTheme(preferences) === 'bold' || theme.toLowerCase() === 'menswork' ? 'Menswork' : 'DAWN'
}
