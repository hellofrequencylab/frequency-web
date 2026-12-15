// Collections block library — repeating-item sections for the Puck page editor.
// All five blocks follow the frozen kit contract: presentational component +
// ComponentConfig with fields → defaultProps → render threading adjust controls
// through <Band>. See components/page-editor/blocks/kit.tsx for the contract.

import Link from 'next/link'
import { Check, Award, Users, MapPin, CalendarDays, Sparkles, Heart, MessageCircle, Compass, Flame, Star, Shield, Coffee, Music, Sun, Leaf, Handshake, Zap } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { ComponentConfig } from '@/lib/page-editor/types'
import { safeHref } from '@/lib/page-editor/richtext'

import {
  Band,
  Eyebrow,
  Kicker,
  blockFields,
  blockLayoutDefaults,
  accentize,
  visClass,
  type LayoutValue,
} from '@/components/page-editor/blocks/kit'
import {
  imgField,
  isInk,
  emphasisField,
  emphasisDefault,
  emphasisClasses,
  cardStyleField,
  cardStyleDefault,
  cardStyleClass,
  densityField,
  densityDefault,
  densityClasses,
  type EmphasisValue,
  type CardStyleValue,
  type DensityValue,
} from '@/lib/page-editor/fields'
import { richParagraphs, richPlainText } from '@/lib/page-editor/richtext'
import { SiteImage } from '@/components/marketing/site-image'
import { FaqList, Marquee, arrowLinkClasses } from '@/components/marketing/marketing-ui'
import { DISPLAY_TYPE } from '@/components/marketing/display-type'
import { Stat } from '@/components/ui/stat'
import { JsonLd } from '@/components/json-ld'
import { faqSchema } from '@/lib/jsonld'
import Image from 'next/image'
import { ArrowRight } from 'lucide-react'

// ─────────────────────────────────────────────────────────────────────────────
// Shared helpers
// ─────────────────────────────────────────────────────────────────────────────

const GRID_COLS: Record<string, string> = {
  '2': 'sm:grid-cols-2',
  '3': 'sm:grid-cols-2 lg:grid-cols-3',
  '4': 'sm:grid-cols-2 lg:grid-cols-4',
}
function gridCols(cols?: string): string {
  return GRID_COLS[cols ?? '3'] ?? GRID_COLS['3']
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. FeatureGrid
// ─────────────────────────────────────────────────────────────────────────────

// Curated icon map — 16 lucide icons available in the editor select.
const ICON_MAP: Record<string, LucideIcon> = {
  Users,
  MapPin,
  CalendarDays,
  Sparkles,
  Heart,
  MessageCircle,
  Compass,
  Flame,
  Star,
  Shield,
  Coffee,
  Music,
  Sun,
  Leaf,
  Handshake,
  Zap,
}

type FeatureItem = {
  icon?: string
  image?: string
  title?: string
  body?: string
  href?: string
}

export function FeatureGridBlock({
  eyebrow,
  title,
  style,
  columns,
  items,
  ink,
  emphasis,
  cardStyle,
  density,
}: {
  eyebrow?: string
  title?: React.ReactNode
  style?: 'icon' | 'image' | 'number'
  columns?: string
  items?: FeatureItem[]
  ink?: boolean
  emphasis?: EmphasisValue
  cardStyle?: CardStyleValue
  density?: DensityValue
}) {
  const cols = gridCols(columns)
  const { scale, accent } = emphasisClasses(emphasis)
  const { gap, pad } = densityClasses(density)
  // Card surface (treatment + radius) comes from the shared card-style builder so
  // editors can pick border / elevated / plain and the radius. overflow-hidden is
  // kept for the image style so the media clips to the chosen corner radius.
  const cardBase = `${cardStyleClass(cardStyle, ink)} overflow-hidden`
  const headingColor = ink ? 'text-on-ink' : 'text-text'
  const bodyColor = ink ? 'text-on-ink-muted' : 'text-muted'

  return (
    <div data-el-root>
      {(eyebrow || title) && (
        <div className="mb-10" data-el-group>
          {eyebrow && <Eyebrow ink={ink} el="eyebrow">{eyebrow}</Eyebrow>}
          {title && (
            <h2 className={`font-display uppercase text-balance ${scale} ${accent || (ink ? 'text-on-ink' : 'text-text')}`} data-el="title">
              {title}
            </h2>
          )}
        </div>
      )}
      <div className={`grid grid-cols-1 ${cols} ${gap}`} data-el-group>
        {(items || []).map((item, i) => {
          const IconComp = item.icon ? ICON_MAP[item.icon] : null

          if (style === 'image') {
            return (
              <article key={i} className={cardBase} data-el={`items.${i}`}>
                {item.image && (
                  <SiteImage
                    src={item.image}
                    alt={item.title || ''}
                    aspect="16/9"
                    sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                  />
                )}
                <div className={pad}>
                  {item.title && <h3 className={`text-lead font-bold mb-2 ${headingColor}`}>{item.title}</h3>}
                  {item.body && <div className={`text-body leading-relaxed space-y-3 ${bodyColor}`}>{richParagraphs(item.body)}</div>}
                  {item.href && (
                    <Link href={safeHref(item.href) ?? '#'} className={arrowLinkClasses({ ink, className: 'mt-4' })}>
                      Learn more <ArrowRight className="w-3.5 h-3.5" aria-hidden />
                    </Link>
                  )}
                </div>
              </article>
            )
          }

          if (style === 'number') {
            const num = String(i + 1).padStart(2, '0')
            return (
              <article key={i} className={`${cardBase} ${pad}`} data-el={`items.${i}`}>
                <p
                  aria-hidden="true"
                  className={`font-display text-5xl mb-5 ${ink ? 'text-on-ink-subtle' : 'text-muted'}`}
                >
                  {num}
                </p>
                {item.title && <h3 className={`text-lead font-bold mb-2 ${headingColor}`}>{item.title}</h3>}
                {item.body && <div className={`text-body leading-relaxed space-y-3 ${bodyColor}`}>{richParagraphs(item.body)}</div>}
                {item.href && (
                  <Link href={safeHref(item.href) ?? '#'} className={arrowLinkClasses({ ink, className: 'mt-4' })}>
                    Learn more <ArrowRight className="w-3.5 h-3.5" aria-hidden />
                  </Link>
                )}
              </article>
            )
          }

          // Default: icon style
          return (
            <article key={i} className={`${cardBase} ${pad}`} data-el={`items.${i}`}>
              {IconComp && (
                <div className="w-11 h-11 rounded-2xl bg-primary-bg text-primary-strong flex items-center justify-center mb-5">
                  <IconComp className="w-5 h-5" aria-hidden />
                </div>
              )}
              {item.title && <h3 className={`text-lead font-bold mb-2 ${headingColor}`}>{item.title}</h3>}
              {item.body && <div className={`text-body leading-relaxed space-y-3 ${bodyColor}`}>{richParagraphs(item.body)}</div>}
              {item.href && (
                <Link href={safeHref(item.href) ?? '#'} className={arrowLinkClasses({ ink, className: 'mt-4' })}>
                  Learn more <ArrowRight className="w-3.5 h-3.5" aria-hidden />
                </Link>
              )}
            </article>
          )
        })}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. StatRow
// ─────────────────────────────────────────────────────────────────────────────

type StatItem = { value?: string; label?: string }

export function StatRowBlock({
  eyebrow,
  title,
  columns,
  items,
  ink,
  emphasis,
  density,
}: {
  eyebrow?: string
  title?: React.ReactNode
  columns?: string
  items?: StatItem[]
  ink?: boolean
  emphasis?: EmphasisValue
  density?: DensityValue
}) {
  const cols = gridCols(columns)
  const { scale, accent } = emphasisClasses(emphasis)
  const { gap } = densityClasses(density)
  return (
    <div data-el-root>
      {(eyebrow || title) && (
        <div className="mb-10" data-el-group>
          {eyebrow && <Eyebrow ink={ink} el="eyebrow">{eyebrow}</Eyebrow>}
          {title && (
            <h2 className={`font-display uppercase text-balance ${scale} ${accent || (ink ? 'text-on-ink' : 'text-text')}`} data-el="title">
              {title}
            </h2>
          )}
        </div>
      )}
      <div className={`grid grid-cols-1 ${cols} ${gap}`} data-el-group>
        {(items || []).map((item, i) => (
          <div key={i} data-el={`items.${i}`}><Stat value={item.value ?? ''} label={item.label ?? ''} tone={ink ? 'ink' : 'light'} /></div>
        ))}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Accordion
// ─────────────────────────────────────────────────────────────────────────────

type AccordionItem = { q?: string; a?: string }

export function AccordionBlock({
  eyebrow,
  title,
  items,
  ink,
  emphasis,
}: {
  eyebrow?: string
  title?: React.ReactNode
  items?: AccordionItem[]
  ink?: boolean
  emphasis?: EmphasisValue
}) {
  const { scale, accent } = emphasisClasses(emphasis)
  const faqItems = (items || []).map((item) => ({
    q: item.q ?? '',
    a: richParagraphs(item.a),
  }))

  // FAQPage structured data, built from THIS block's own items, so a Puck-published
  // page keeps the FAQ schema the coded page used to emit (the <Render> path bypasses
  // the coded <JsonLd>). Plain-text answers (schema can't hold React nodes) so the
  // structured data mirrors the visible copy. Only well-formed Q/A pairs are emitted
  // (Google requires both), and the node is omitted entirely when none qualify.
  const schemaQas = (items || [])
    .map((item) => ({ q: (item.q ?? '').trim(), a: richPlainText(item.a) }))
    .filter((qa) => qa.q && qa.a)

  return (
    <div data-el-root>
      {schemaQas.length > 0 && <JsonLd data={faqSchema(schemaQas)} />}
      {(eyebrow || title) && (
        <div className="mb-10" data-el-group>
          {eyebrow && <Eyebrow ink={ink} el="eyebrow">{eyebrow}</Eyebrow>}
          {title && (
            <h2 className={`font-display uppercase text-balance ${scale} ${accent || (ink ? 'text-on-ink' : 'text-text')}`} data-el="title">
              {title}
            </h2>
          )}
        </div>
      )}
      <FaqList items={faqItems} el="items" />
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Checklist
// ─────────────────────────────────────────────────────────────────────────────

type CheckItem = { text?: string }

export function ChecklistBlock({
  title,
  columns,
  items,
  ink,
  emphasis,
  density,
}: {
  title?: React.ReactNode
  columns?: string
  items?: CheckItem[]
  ink?: boolean
  emphasis?: EmphasisValue
  density?: DensityValue
}) {
  const cols = columns === '2' ? 'sm:grid-cols-2' : 'grid-cols-1'
  const textColor = ink ? 'text-on-ink' : 'text-text'
  const { scale, accent } = emphasisClasses(emphasis)
  const { gap } = densityClasses(density)

  return (
    <div data-el-root>
      {title && (
        <div className="mb-8" data-el-group>
          <h2 className={`font-display uppercase text-balance ${scale} ${accent || (ink ? 'text-on-ink' : 'text-text')}`} data-el="title">
            {title}
          </h2>
        </div>
      )}
      <ul className={`grid grid-cols-1 ${cols} ${gap}`} data-el-group>
        {(items || []).map((item, i) => (
          <li key={i} className="flex items-start gap-3" data-el={`items.${i}`}>
            <span className="mt-0.5 shrink-0 w-6 h-6 rounded-control bg-primary-bg text-primary-strong flex items-center justify-center">
              <Check className="w-3.5 h-3.5" aria-hidden />
            </span>
            <span className={`text-body leading-relaxed ${textColor}`}>{item.text}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Showcase  (replaces the content-named "Pillars" block)
// ─────────────────────────────────────────────────────────────────────────────

type ShowcaseItem = {
  image?: string
  title?: string
  body?: string
  href?: string
  side?: 'left' | 'right'
}

export function ShowcaseBlock({
  marqueeItems,
  items,
}: {
  marqueeItems?: { text?: string }[]
  items?: ShowcaseItem[]
}) {
  const marqueeTxts = (marqueeItems || []).map((m) => m.text || '').filter(Boolean)

  // Genuinely ink-only: this block has no tone prop — the section always sets its own bg-slat
  // (an ink surface), so the unconditional on-ink classes below are correct, not a missed ternary.
  return (
    <section className="relative bg-slat">
      <div className="light-strip absolute inset-x-0 top-0 z-10" />
      {marqueeTxts.length > 0 && <Marquee items={marqueeTxts} />}
      <div className="max-w-5xl mx-auto px-6 py-24 sm:py-28 space-y-24 sm:space-y-28" data-el-root>
        {(items || []).map((p, i) => {
          const reverse = p.side === 'right'
          return (
            <div
              key={i}
              data-el={`items.${i}`}
              className={`flex flex-col items-center sm:items-stretch sm:flex-row ${reverse ? 'sm:flex-row-reverse' : ''}`}
            >
              <div className="relative w-80 h-80 sm:w-[32rem] sm:h-[32rem] rounded-pill overflow-hidden border-4 border-on-ink/10 shrink-0">
                <Image
                  src={p.image || '/images/site/lab-storefront.jpg'}
                  alt={p.title || ''}
                  fill
                  sizes="(min-width: 640px) 32rem, 20rem"
                  className="object-cover"
                />
              </div>
              <div className={`relative z-10 flex flex-col justify-center max-w-md -mt-12 sm:mt-0 ${reverse ? 'sm:-mr-20' : 'sm:-ml-20'}`}>
                <h3 className={`font-display uppercase text-on-ink ${DISPLAY_TYPE.section} mb-5 px-2 text-center sm:text-left`}>
                  {p.title}
                </h3>
                <div className="bg-surface rounded-3xl p-8 shadow-pop">
                  <div className="text-body text-muted leading-relaxed space-y-3">{richParagraphs(p.body)}</div>
                  {p.href && (
                    <Link href={safeHref(p.href) ?? '#'} className={arrowLinkClasses({ className: 'mt-5' })}>
                      Learn more <ArrowRight className="w-4 h-4" aria-hidden />
                    </Link>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
      <div className="light-strip absolute inset-x-0 bottom-0 z-10" />
    </section>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. Tiers  (pricing / membership cards)
// ─────────────────────────────────────────────────────────────────────────────

type TierItem = {
  name?: string
  /**
   * Bind this card to a LIVE offering (ADR-918). When set and the offering resolves, `price`,
   * `strikePrice` and the rate come from the pricing config instead of the typed text below, so a
   * published document can never freeze a figure.
   *
   * 🔴 WHY THIS EXISTS. Everything under it is free text a janitor types, and Publish writes that text
   * into a jsonb document. Without a binding, the first Publish of a pricing page turns every price on
   * it into a snapshot, and an operator editing a rate at /admin/pricing moves the generated page
   * while the published one keeps quoting the old number. That is the nine-disagreeing-sources problem
   * this codebase spent a phase removing, reintroduced somewhere far harder to see.
   *
   * Empty is valid and common: an add-on, or a card like "Space Memberships: Owner-set", has no
   * offering behind it and stays fully editorial.
   */
  livePriceKey?: string
  /** The big display price, e.g. "Free", "$10", "$25+". */
  price?: string
  /** Optional struck-through original price shown before `price` (beta-free look). */
  strikePrice?: string
  /** Small unit beside the price, e.g. "/mo", "forever", "during beta". */
  cadence?: string
  /** Small line under the price, e.g. "$10/mo when paid memberships launch". */
  priceNote?: string
  tagline?: string
  /** Featured tier: lifts, rings, and shows a "Most popular" ribbon. */
  highlight?: 'featured' | 'normal'
  /** Small badge by the name: a Founder marker, a "Coming Soon" marker for tiers that
   *  are listed and detailed but not yet purchasable, or an "Invite only" marker. */
  badge?: 'none' | 'founder' | 'comingSoon' | 'inviteOnly'
  features?: { text?: string }[]
  ctaLabel?: string
  ctaHref?: string
  /** "disabled" renders a non-clickable, muted button for not-yet-purchasable tiers. */
  ctaStyle?: 'primary' | 'secondary' | 'disabled'
}

export function TiersBlock({
  eyebrow,
  title,
  kicker,
  items,
  footnote,
  ink,
  emphasis,
  cardStyle,
  density,
  livePricing,
}: {
  eyebrow?: string
  title?: React.ReactNode
  kicker?: string
  items?: TierItem[]
  footnote?: string
  ink?: boolean
  emphasis?: EmphasisValue
  cardStyle?: CardStyleValue
  density?: DensityValue
  /** Resolved live figures keyed by offering id (ADR-918), threaded from page metadata. */
  livePricing?: Record<string, { price: string; strikePrice: string | null; takeRate: string }>
}) {
  const { scale, accent } = emphasisClasses(emphasis)
  const { gap, pad } = densityClasses(density)
  // Non-featured tiers take the shared card-style treatment (treatment + radius);
  // the featured tier keeps its strong "Most popular" lift/ring so the editor's
  // card-style choice never flattens the emphasis the layout depends on. Tier card
  // internals (name, price, features) are authored light-on-light, so the card
  // surface stays light even on a dark band to preserve contrast.
  const baseCard = cardStyleClass(cardStyle, false)
  return (
    <div data-el-root>
      {(eyebrow || title || kicker) && (
        <div className="text-center mb-12" data-el-group>
          {eyebrow && <Eyebrow ink={ink} el="eyebrow">{eyebrow}</Eyebrow>}
          {title && (
            <h2 className={`font-display uppercase text-balance ${scale} ${accent || (ink ? 'text-on-ink' : 'text-text')}`} data-el="title">
              {title}
            </h2>
          )}
          {kicker && <Kicker ink={ink} el="kicker">{kicker}</Kicker>}
        </div>
      )}
      <div className={`grid lg:grid-cols-3 items-start ${gap}`} data-el-group>
        {(items || []).map((raw, i) => {
          // A bound card takes its figures from live config; an unbound one keeps the janitor's text.
          // Fail-safe in the editorial direction: if the key does not resolve (a renamed offering, a
          // failed config read), the typed text still renders rather than the card going blank.
          const live = raw.livePriceKey ? livePricing?.[raw.livePriceKey] : undefined
          const tier: TierItem = live
            ? { ...raw, price: live.price, strikePrice: live.strikePrice ?? undefined }
            : raw
          const featured = tier.highlight === 'featured'
          const cardTone = featured
            ? 'rounded-card bg-surface-elevated border-2 border-primary ring-4 ring-primary-bg lg:-translate-y-3 lg:scale-[1.02] shadow-pop'
            : baseCard
          return (
            <article key={i} className={`relative flex flex-col h-full ${pad} ${cardTone}`} data-el={`items.${i}`}>
              {featured && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-pill bg-primary text-on-primary px-4 py-1 text-meta font-black uppercase tracking-widest shadow-md">
                  <Star className="w-3.5 h-3.5 fill-current" aria-hidden /> Most popular
                </span>
              )}

              <div className="flex flex-wrap items-center gap-2 mb-1">
                <h3 className="font-display uppercase text-text text-page-title">{tier.name}</h3>
                {tier.badge === 'founder' && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-signal-bg px-2 py-0.5 text-3xs font-bold uppercase tracking-wider text-signal-strong">
                    <Award className="w-3 h-3" aria-hidden /> Founder
                  </span>
                )}
                {tier.badge === 'comingSoon' && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-surface-elevated border border-border px-2 py-0.5 text-3xs font-bold uppercase tracking-wider text-muted">
                    <Sparkles className="w-3 h-3" aria-hidden /> Coming soon
                  </span>
                )}
                {tier.badge === 'inviteOnly' && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-surface-elevated border border-border px-2 py-0.5 text-3xs font-bold uppercase tracking-wider text-muted">
                    <Shield className="w-3 h-3" aria-hidden /> Invite only
                  </span>
                )}
              </div>

              {tier.tagline && (
                <p className="text-body-sm text-muted leading-relaxed mb-5 min-h-[2.5rem]">{tier.tagline}</p>
              )}

              {/* Price block */}
              <div className="mb-6">
                <div className="flex items-baseline gap-2 flex-wrap">
                  {tier.strikePrice && (
                    <span className="text-page-title font-black text-subtle line-through">{tier.strikePrice}</span>
                  )}
                  <span className="font-display uppercase text-text text-4xl leading-none">{tier.price}</span>
                  {tier.cadence && (
                    <span className="text-body text-muted">{tier.cadence}</span>
                  )}
                </div>
                {tier.priceNote && <p className="mt-1.5 text-meta text-subtle">{tier.priceNote}</p>}
              </div>

              {/* Features */}
              <ul className="space-y-3 mb-8 flex-1">
                {(tier.features || []).map((f, fi) => (
                  <li key={fi} className="flex items-start gap-3">
                    <span className={`shrink-0 w-6 h-6 mt-0.5 rounded-control flex items-center justify-center ${featured ? 'bg-primary-bg/60' : 'bg-success-bg/30'}`}>
                      <Check className={`w-3.5 h-3.5 ${featured ? 'text-primary-strong' : 'text-success'}`} aria-hidden />
                    </span>
                    <span className="text-body-sm text-text leading-snug">{f.text}</span>
                  </li>
                ))}
              </ul>

              {/* CTA. A "disabled" tier (not yet purchasable) renders a non-clickable,
                  muted button rather than a dead link, so the card stays honest. */}
              {tier.ctaLabel &&
                (tier.ctaStyle === 'disabled' ? (
                  <span
                    aria-disabled="true"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-card px-6 py-3.5 text-body font-bold border border-border bg-surface-elevated text-subtle cursor-default select-none"
                  >
                    {tier.ctaLabel}
                  </span>
                ) : (
                  <Link
                    href={safeHref(tier.ctaHref) ?? '#'}
                    className={`inline-flex w-full items-center justify-center gap-2 rounded-control px-6 py-3.5 text-body font-bold transition-colors ${
                      tier.ctaStyle === 'primary'
                        ? 'bg-primary text-on-primary hover:bg-primary-hover shadow-pop'
                        : 'border border-border-strong text-text hover:bg-surface-elevated'
                    }`}
                  >
                    {tier.ctaLabel}
                    {tier.ctaStyle === 'primary' && <ArrowRight className="w-4 h-4" aria-hidden />}
                  </Link>
                ))}
            </article>
          )
        })}
      </div>
      {footnote && (
        <p data-el="footnote" className={`mt-8 text-center text-body-sm leading-relaxed max-w-xl mx-auto ${ink ? 'text-on-ink-muted' : 'text-subtle'}`}>
          {footnote}
        </p>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// ComponentConfig exports — the full Puck editor palette for Collections
// ─────────────────────────────────────────────────────────────────────────────

export const collectionsComponents: Record<string, ComponentConfig> = {

  // ── FeatureGrid ─────────────────────────────────────────────────────────────
  FeatureGrid: {
    label: 'Feature grid',
    fields: {
      eyebrow: { type: 'textarea', label: 'Eyebrow (optional)' },
      title: { type: 'textarea', label: 'Heading (optional)' },
      titleAccent: { type: 'text', label: 'Accent word (optional)' },
      style: {
        type: 'select',
        label: 'Card style',
        options: [
          { label: 'Icon', value: 'icon' },
          { label: 'Image', value: 'image' },
          { label: 'Numbered steps', value: 'number' },
        ],
      },
      columns: {
        type: 'select',
        label: 'Columns',
        options: [
          { label: '2', value: '2' },
          { label: '3', value: '3' },
          { label: '4', value: '4' },
        ],
      },
      items: {
        type: 'array',
        label: 'Cards',
        arrayFields: {
          icon: {
            type: 'select',
            label: 'Icon',
            options: [
              { label: 'Users', value: 'Users' },
              { label: 'Map Pin', value: 'MapPin' },
              { label: 'Calendar', value: 'CalendarDays' },
              { label: 'Sparkles', value: 'Sparkles' },
              { label: 'Heart', value: 'Heart' },
              { label: 'Message Circle', value: 'MessageCircle' },
              { label: 'Compass', value: 'Compass' },
              { label: 'Flame', value: 'Flame' },
              { label: 'Star', value: 'Star' },
              { label: 'Shield', value: 'Shield' },
              { label: 'Coffee', value: 'Coffee' },
              { label: 'Music', value: 'Music' },
              { label: 'Sun', value: 'Sun' },
              { label: 'Leaf', value: 'Leaf' },
              { label: 'Handshake', value: 'Handshake' },
              { label: 'Zap', value: 'Zap' },
            ],
          },
          image: imgField,
          title: { type: 'textarea', label: 'Title' },
          body: { type: 'textarea', label: 'Body (**bold**, *italic*, [link](/path))' },
          href: { type: 'text', label: 'Link (optional)' },
        },
        getItemSummary: (item: FeatureItem) => item.title || 'Card',
      },
      emphasis: emphasisField,
      cardStyle: cardStyleField,
      density: densityField,
      ...blockFields(),
    },
    defaultProps: {
      eyebrow: 'What we offer',
      title: 'Everything you need',
      titleAccent: '',
      style: 'icon',
      columns: '3',
      items: [
        { icon: 'Users', image: '', title: 'Community', body: 'Real people, real connections.', href: '' },
        { icon: 'CalendarDays', image: '', title: 'Events', body: 'Something happening near you.', href: '' },
        { icon: 'Compass', image: '', title: 'Discover', body: 'Find your next circle.', href: '' },
      ],
      emphasis: emphasisDefault,
      cardStyle: cardStyleDefault,
      density: densityDefault,
      ...blockLayoutDefaults,
    },
    render: ({ eyebrow, title, titleAccent, style, columns, items, emphasis, cardStyle, density, tone, width, align, layout }) => (
      <Band tone={tone} width={width} align={align} layout={layout as LayoutValue}>
        <FeatureGridBlock
          eyebrow={eyebrow || undefined}
          title={accentize(title, titleAccent, isInk(tone)) || undefined}
          style={style as 'icon' | 'image' | 'number'}
          columns={columns}
          items={items}
          ink={isInk(tone)}
          emphasis={emphasis as EmphasisValue}
          cardStyle={cardStyle as CardStyleValue}
          density={density as DensityValue}
        />
      </Band>
    ),
  },

  // ── StatRow ──────────────────────────────────────────────────────────────────
  StatRow: {
    label: 'Stat row',
    fields: {
      eyebrow: { type: 'textarea', label: 'Eyebrow (optional)' },
      title: { type: 'textarea', label: 'Heading (optional)' },
      titleAccent: { type: 'text', label: 'Accent word (optional)' },
      columns: {
        type: 'select',
        label: 'Columns',
        options: [
          { label: '2', value: '2' },
          { label: '3', value: '3' },
          { label: '4', value: '4' },
        ],
      },
      items: {
        type: 'array',
        label: 'Stats',
        arrayFields: {
          value: { type: 'text', label: 'Value (e.g. 10k+)' },
          label: { type: 'text', label: 'Label (e.g. Members)' },
        },
        getItemSummary: (item: StatItem) => item.value ? `${item.value} · ${item.label ?? ''}` : 'Stat',
      },
      emphasis: emphasisField,
      density: densityField,
      ...blockFields(),
    },
    defaultProps: {
      eyebrow: '',
      title: 'By the numbers',
      titleAccent: '',
      columns: '3',
      items: [
        { value: '10k+', label: 'Members' },
        { value: '200+', label: 'Circles' },
        { value: '50+', label: 'Events monthly' },
      ],
      emphasis: emphasisDefault,
      density: densityDefault,
      ...blockLayoutDefaults,
    },
    render: ({ eyebrow, title, titleAccent, columns, items, emphasis, density, tone, width, align, layout }) => (
      <Band tone={tone} width={width} align={align} layout={layout as LayoutValue}>
        <StatRowBlock
          eyebrow={eyebrow || undefined}
          title={accentize(title, titleAccent, isInk(tone)) || undefined}
          columns={columns}
          items={items}
          ink={isInk(tone)}
          emphasis={emphasis as EmphasisValue}
          density={density as DensityValue}
        />
      </Band>
    ),
  },

  // ── Accordion ────────────────────────────────────────────────────────────────
  Accordion: {
    label: 'Accordion / FAQ',
    fields: {
      eyebrow: { type: 'textarea', label: 'Eyebrow (optional)' },
      title: { type: 'textarea', label: 'Heading (optional)' },
      titleAccent: { type: 'text', label: 'Accent word (optional)' },
      items: {
        type: 'array',
        label: 'Questions',
        arrayFields: {
          q: { type: 'textarea', label: 'Question' },
          a: { type: 'textarea', label: 'Answer (**bold**, *italic*, [link](/path))' },
        },
        getItemSummary: (item: AccordionItem) => item.q || 'Question',
      },
      emphasis: emphasisField,
      ...blockFields(),
    },
    defaultProps: {
      eyebrow: 'FAQ',
      title: 'Common questions',
      titleAccent: '',
      items: [
        { q: 'What is Frequency?', a: 'Frequency is a platform for real-world community.' },
        { q: 'How do I join?', a: 'Sign up and request access to the beta.' },
      ],
      emphasis: emphasisDefault,
      ...blockLayoutDefaults,
    },
    render: ({ eyebrow, title, titleAccent, items, emphasis, tone, width, align, layout }) => (
      <Band tone={tone} width={width} align={align} layout={layout as LayoutValue}>
        <AccordionBlock
          eyebrow={eyebrow || undefined}
          title={accentize(title, titleAccent, isInk(tone)) || undefined}
          items={items}
          ink={isInk(tone)}
          emphasis={emphasis as EmphasisValue}
        />
      </Band>
    ),
  },

  // ── Checklist ────────────────────────────────────────────────────────────────
  Checklist: {
    label: 'Checklist',
    fields: {
      title: { type: 'textarea', label: 'Heading (optional)' },
      titleAccent: { type: 'text', label: 'Accent word (optional)' },
      columns: {
        type: 'select',
        label: 'Columns',
        options: [
          { label: '1', value: '1' },
          { label: '2', value: '2' },
        ],
      },
      items: {
        type: 'array',
        label: 'Items',
        arrayFields: {
          text: { type: 'textarea', label: 'Item text' },
        },
        getItemSummary: (item: CheckItem) => item.text || 'Item',
      },
      emphasis: emphasisField,
      density: densityField,
      ...blockFields(),
    },
    defaultProps: {
      title: 'What you get',
      titleAccent: '',
      columns: '1',
      items: [
        { text: 'Access to all circles' },
        { text: 'Weekly events in your city' },
        { text: 'Real connections, no algorithm' },
      ],
      emphasis: emphasisDefault,
      density: densityDefault,
      ...blockLayoutDefaults,
    },
    render: ({ title, titleAccent, columns, items, emphasis, density, tone, width, align, layout }) => (
      <Band tone={tone} width={width} align={align} layout={layout as LayoutValue}>
        <ChecklistBlock
          title={accentize(title, titleAccent, isInk(tone)) || undefined}
          columns={columns}
          items={items}
          ink={isInk(tone)}
          emphasis={emphasis as EmphasisValue}
          density={density as DensityValue}
        />
      </Band>
    ),
  },

  // ── Showcase ─────────────────────────────────────────────────────────────────
  Showcase: {
    label: 'Showcase (alternating media + text)',
    fields: {
      marqueeItems: {
        type: 'array',
        label: 'Marquee strip (optional)',
        arrayFields: {
          text: { type: 'textarea', label: 'Text' },
        },
        getItemSummary: (item: { text?: string }) => item.text || 'Item',
      },
      items: {
        type: 'array',
        label: 'Rows',
        arrayFields: {
          image: imgField,
          title: { type: 'textarea', label: 'Title' },
          body: { type: 'textarea', label: 'Body (**bold**, *italic*, [link](/path))' },
          href: { type: 'text', label: 'Link (optional)' },
          side: {
            type: 'radio',
            label: 'Image side',
            options: [
              { label: 'Left', value: 'left' },
              { label: 'Right', value: 'right' },
            ],
          },
        },
        getItemSummary: (item: ShowcaseItem) => item.title || 'Row',
      },
      layout: {
        type: 'object',
        label: 'Layout',
        objectFields: {
          visibility: {
            type: 'select' as const,
            label: 'Show on',
            options: [
              { label: 'Everywhere', value: 'all' },
              { label: 'Desktop only', value: 'desktop' },
              { label: 'Mobile only', value: 'mobile' },
            ],
          },
          spaceTop: {
            type: 'select' as const,
            label: 'Space above',
            options: [
              { label: 'Default', value: 'default' },
              { label: 'None', value: 'none' },
              { label: 'Extra small', value: 'xs' },
              { label: 'Small', value: 'sm' },
              { label: 'Medium', value: 'md' },
              { label: 'Large', value: 'lg' },
              { label: 'Extra large', value: 'xl' },
            ],
          },
          spaceBottom: {
            type: 'select' as const,
            label: 'Space below',
            options: [
              { label: 'Default', value: 'default' },
              { label: 'None', value: 'none' },
              { label: 'Extra small', value: 'xs' },
              { label: 'Small', value: 'sm' },
              { label: 'Medium', value: 'md' },
              { label: 'Large', value: 'lg' },
              { label: 'Extra large', value: 'xl' },
            ],
          },
        },
      },
    },
    defaultProps: {
      marqueeItems: [{ text: 'What we\'re building' }],
      items: [
        { image: '', title: 'The Third Space', body: 'A place to gather, connect, and belong.', href: '', side: 'left' },
        { image: '', title: 'Real Community', body: 'No algorithm, just people who show up.', href: '', side: 'right' },
      ],
      layout: { spaceTop: 'default', spaceBottom: 'default', visibility: 'all' },
    },
    render: ({ marqueeItems, items, layout }) => (
      <div className={visClass(layout as LayoutValue)}>
        <ShowcaseBlock marqueeItems={marqueeItems} items={items} />
      </div>
    ),
  },

  // ── Tiers ────────────────────────────────────────────────────────────────────
  Tiers: {
    label: 'Tiers (pricing cards)',
    fields: {
      eyebrow: { type: 'textarea', label: 'Eyebrow (optional)' },
      title: { type: 'textarea', label: 'Heading (optional)' },
      titleAccent: { type: 'text', label: 'Accent word (optional)' },
      kicker: { type: 'textarea', label: 'Italic kicker (optional)' },
      items: {
        type: 'array',
        label: 'Tiers',
        arrayFields: {
          name: { type: 'text', label: 'Name' },
          livePriceKey: {
            type: 'text',
            label: 'Live price key (optional: member, crew, free, business, collective, nonprofit, independent)',
          },
          price: { type: 'text', label: 'Price (ignored when a live price key is set)' },
          strikePrice: { type: 'text', label: 'Struck price (optional, e.g. $10)' },
          cadence: { type: 'text', label: 'Cadence (e.g. /mo, forever, during beta)' },
          priceNote: { type: 'textarea', label: 'Note under price (optional)' },
          tagline: { type: 'textarea', label: 'Tagline' },
          highlight: {
            type: 'radio',
            label: 'Highlight',
            options: [
              { label: 'Normal', value: 'normal' },
              { label: 'Featured (Most popular)', value: 'featured' },
            ],
          },
          badge: {
            type: 'select',
            label: 'Badge',
            options: [
              { label: 'None', value: 'none' },
              { label: 'Founder', value: 'founder' },
              { label: 'Coming soon', value: 'comingSoon' },
              { label: 'Invite only', value: 'inviteOnly' },
            ],
          },
          features: {
            type: 'array',
            label: 'Features',
            arrayFields: { text: { type: 'textarea', label: 'Feature' } },
            getItemSummary: (item: { text?: string }) => item.text || 'Feature',
          },
          ctaLabel: { type: 'text', label: 'Button label' },
          ctaHref: { type: 'text', label: 'Button link' },
          ctaStyle: {
            type: 'select',
            label: 'Button style',
            options: [
              { label: 'Primary', value: 'primary' },
              { label: 'Secondary', value: 'secondary' },
              { label: 'Disabled (not yet purchasable)', value: 'disabled' },
            ],
          },
        },
        getItemSummary: (item: TierItem) => item.name || 'Tier',
      },
      footnote: { type: 'textarea', label: 'Footnote (optional)' },
      emphasis: emphasisField,
      cardStyle: cardStyleField,
      density: densityField,
      ...blockFields(),
    },
    defaultProps: {
      eyebrow: 'Choose how you belong',
      title: 'One community. Three ways in.',
      titleAccent: '',
      kicker: 'Start free. Upgrade when you’re ready.',
      items: [
        {
          name: 'Member', price: 'Free', strikePrice: '', cadence: 'forever', priceNote: '',
          tagline: 'For the curious. Come see what’s here.', highlight: 'normal', badge: 'none',
          features: [{ text: 'Browse circles, events, and topics near you' }, { text: 'Attend open gatherings' }],
          ctaLabel: 'Start free', ctaHref: '/sign-in', ctaStyle: 'secondary',
        },
        {
          // Crew is contribute what you want (ADR-1084, ADR-1709), and it backs the work (owner 2026-12-14,
          // ADR-2021). No figure is typed here: a block default is outside the catalog, so the amount lives on
          // /upgrade, which reads it.
          name: 'Crew', price: 'Your pick', strikePrice: '', cadence: '/mo',
          priceNote: 'Contribute what you want. Every amount buys the same Crew.',
          tagline: 'Back the work, at any amount you like.', highlight: 'normal', badge: 'none',
          features: [{ text: 'Back the people and the work behind Frequency' }, { text: 'Donations and tips on your Space' }, { text: 'A Crew mark on your profile' }],
          ctaLabel: 'Join Crew', ctaHref: '/upgrade', ctaStyle: 'secondary',
        },
        {
          // Business is where selling starts (ADR-1709), and the featured card. It replaced a free "Space" card
          // when the free Space rung was retired (LIVE-2754). The live key reads the price from the catalog.
          name: 'Business', livePriceKey: 'business', price: '', strikePrice: '', cadence: '/mo',
          priceNote: 'Selling starts here.',
          tagline: 'Paid tickets, memberships, a shop and booking deposits.', highlight: 'featured', badge: 'none',
          features: [{ text: 'Everything in Crew, with the limits lifted' }, { text: 'Paid tickets, memberships and a shop' }],
          ctaLabel: 'Choose Business', ctaHref: '/pricing', ctaStyle: 'primary',
        },
      ],
      footnote: '',
      emphasis: emphasisDefault,
      cardStyle: cardStyleDefault,
      density: densityDefault,
      ...blockLayoutDefaults,
    },
    render: ({ eyebrow, title, titleAccent, kicker, items, footnote, emphasis, cardStyle, density, tone, width, align, layout, puck }) => (
      <Band tone={tone} width={width} align={align} layout={layout as LayoutValue}>
        <TiersBlock
          livePricing={
            (puck?.metadata?.live as { pricing?: Record<string, { price: string; strikePrice: string | null; takeRate: string }> } | undefined)
              ?.pricing
          }
          eyebrow={eyebrow || undefined}
          title={accentize(title, titleAccent, isInk(tone)) || undefined}
          kicker={kicker || undefined}
          items={items}
          footnote={footnote || undefined}
          ink={isInk(tone)}
          emphasis={emphasis as EmphasisValue}
          cardStyle={cardStyle as CardStyleValue}
          density={density as DensityValue}
        />
      </Band>
    ),
  },
}
