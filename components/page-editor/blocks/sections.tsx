// Standardised "Sections" block library for the Puck page editor.
// Three blocks: Hero (image / split / minimal variants), CallToAction, Quote (pull / testimonial).
// Every block follows the frozen contract in kit.tsx exactly:
//   fields → defaultProps → render threading blockFields() through <Band> where applicable.
// Full-bleed blocks (Hero image, CTA ink) own their own <section> per the kit spec.

import Image from 'next/image'
import type { ComponentConfig } from '@/lib/page-editor/types'
import { avatarSrc, avatarFocusStyle } from '@/lib/images/avatar-focus'

import {
  Band,
  Eyebrow,
  DisplayHeading,
  Kicker,
  CtaButton,
  blockFields,
  blockLayoutDefaults,
  accentize,
  padClass,
  visClass,
  type LayoutValue,
} from './kit'
import { toneBg, isInk } from '@/lib/page-editor/fields'
import { focalField, focalClass } from '@/lib/page-editor/image-controls'
import {
  imgField,
  emphasisField,
  emphasisDefault,
  emphasisClasses,
  cardStyleField,
  cardStyleDefault,
  cardStyleClass,
  type EmphasisValue,
  type CardStyleValue,
} from '@/lib/page-editor/fields'
import { SiteImage } from '@/components/marketing/site-image'
import { PhotoHero } from '@/components/marketing/marketing-ui'

// ─────────────────────────────────────────────────────────────────────────────
// Hero — three layout variants
// ─────────────────────────────────────────────────────────────────────────────

type HeroVariant = 'image' | 'split' | 'minimal'

type HeroFact = { value?: string; label?: string }

export function HeroSection({
  variant,
  eyebrow,
  title,
  subtitle,
  image,
  alt,
  focal,
  minHeight,
  facts,
  ctaPrimaryLabel,
  ctaPrimaryHref,
  ctaSecondaryLabel,
  ctaSecondaryHref,
  note,
  tone,
  align,
  width,
  layout,
}: {
  variant: HeroVariant
  eyebrow?: string
  title: React.ReactNode
  subtitle?: string
  image?: string
  /** The photo's alt text (image variant). Empty keeps the photo decorative, as every hero was before. */
  alt?: string
  focal?: string
  minHeight?: 'auto' | 'screen'
  /** The DAWN glass fact dock (image variant only): up to three short value/label figures. */
  facts?: HeroFact[]
  ctaPrimaryLabel?: string
  ctaPrimaryHref?: string
  ctaSecondaryLabel?: string
  ctaSecondaryHref?: string
  note?: string
  tone?: string
  align?: string
  width?: string
  layout?: LayoutValue
}) {
  // ── image variant ──────────────────────────────────────────────────────────
  if (variant === 'image') {
    // The fact dock: well-formed [value, label] pairs only, capped at three (the
    // glass panel's grammar — PhotoHero owns the styling + the mk-hero-dock seam).
    const dock = (facts ?? [])
      .filter((f) => f.value && f.label)
      .slice(0, 3)
      .map((f) => [f.value!, f.label!] as const)
    const ctas = (
      <div className="flex items-center gap-3 flex-wrap justify-center" data-el-group>
        {ctaPrimaryLabel && ctaPrimaryHref && (
          <CtaButton href={ctaPrimaryHref} el="ctaPrimaryLabel" label={ctaPrimaryLabel} variant="primary" onInk />
        )}
        {ctaSecondaryLabel && ctaSecondaryHref && (
          <CtaButton href={ctaSecondaryHref} el="ctaSecondaryLabel" label={ctaSecondaryLabel} variant="secondary" onInk />
        )}
      </div>
    )
    return (
      <PhotoHero
        image={image || '/images/site/lab-thermal.jpg'}
        alt={image ? alt ?? '' : ''}
        eyebrow={eyebrow}
        title={title}
        subtitle={subtitle}
        focal={focalClass(focal)}
        minHeight={minHeight === 'screen' ? 'screen' : undefined}
        facts={dock.length > 0 ? dock : undefined}
        footer={note ? <p className="mx-auto mt-7 max-w-xl text-body-sm leading-relaxed text-on-ink/60" data-el="note">{note}</p> : undefined}
        named
      >
        {(ctaPrimaryLabel && ctaPrimaryHref) || (ctaSecondaryLabel && ctaSecondaryHref)
          ? ctas
          : null}
      </PhotoHero>
    )
  }

  // ── split variant ──────────────────────────────────────────────────────────
  if (variant === 'split') {
    const ink2 = isInk(tone)
    return (
      <section
        className={`px-6 ${padClass(layout) ?? 'py-16 sm:py-20'} ${toneBg(tone)} ${visClass(layout)}`}
      >
        <div className="max-w-5xl mx-auto grid md:grid-cols-2 gap-10 items-center" data-el-root>
          {/* Text column */}
          <div className={align === 'center' ? 'text-center' : ''} data-el-group>
            {eyebrow && <Eyebrow ink={ink2} el="eyebrow">{eyebrow}</Eyebrow>}
            <DisplayHeading ink={ink2} size="lg" as="h1" el="title">
              {title}
            </DisplayHeading>
            {subtitle && <Kicker ink={ink2} el="subtitle">{subtitle}</Kicker>}
            {((ctaPrimaryLabel && ctaPrimaryHref) ||
              (ctaSecondaryLabel && ctaSecondaryHref)) && (
              <div
                className={`mt-8 flex flex-wrap gap-3 ${
                  align === 'center' ? 'justify-center' : ''
                }`}
                data-el-group
              >
                {ctaPrimaryLabel && ctaPrimaryHref && (
                  <CtaButton
                    el="ctaPrimaryLabel"
                    href={ctaPrimaryHref}
                    label={ctaPrimaryLabel}
                    variant="primary"
                    onInk={ink2}
                  />
                )}
                {ctaSecondaryLabel && ctaSecondaryHref && (
                  <CtaButton
                    el="ctaSecondaryLabel"
                    href={ctaSecondaryHref}
                    label={ctaSecondaryLabel}
                    variant="secondary"
                    onInk={ink2}
                  />
                )}
              </div>
            )}
            {note && (
              <p className={`mt-6 text-body-sm ${ink2 ? 'text-on-ink-subtle' : 'text-subtle'}`} data-el="note">
                {note}
              </p>
            )}
          </div>
          {/* Photo column */}
          <div
            className={`w-full rounded-3xl overflow-hidden border ${
              ink2 ? 'border-on-ink/10 shadow-pop' : 'border-border shadow-md'
            }`}
            data-el="image"
          >
            <SiteImage
              src={image || '/images/site/lab-thermal.jpg'}
              alt={image ? alt ?? '' : ''}
              aspect="4/3"
              focal={focalClass(focal)}
              sizes="(min-width: 768px) 40rem, 100vw"
            />
          </div>
        </div>
      </section>
    )
  }

  // ── minimal variant ────────────────────────────────────────────────────────
  const ink3 = isInk(tone)
  return (
    <Band tone={tone} width={width} align={align} layout={layout} defaultPad="py-24 sm:py-32" root>
      {eyebrow && <Eyebrow ink={ink3} el="eyebrow">{eyebrow}</Eyebrow>}
      <DisplayHeading ink={ink3} size="lg" as="h1" el="title">
        {title}
      </DisplayHeading>
      {subtitle && <Kicker ink={ink3} el="subtitle">{subtitle}</Kicker>}
      {((ctaPrimaryLabel && ctaPrimaryHref) ||
        (ctaSecondaryLabel && ctaSecondaryHref)) && (
        <div
          className={`mt-8 flex flex-wrap gap-3 ${align === 'center' ? 'justify-center' : ''}`}
          data-el-group
        >
          {ctaPrimaryLabel && ctaPrimaryHref && (
            <CtaButton
              el="ctaPrimaryLabel"
              href={ctaPrimaryHref}
              label={ctaPrimaryLabel}
              variant="primary"
              onInk={ink3}
            />
          )}
          {ctaSecondaryLabel && ctaSecondaryHref && (
            <CtaButton
              el="ctaSecondaryLabel"
              href={ctaSecondaryHref}
              label={ctaSecondaryLabel}
              variant="secondary"
              onInk={ink3}
            />
          )}
        </div>
      )}
      {note && (
        <p className={`mt-6 text-body-sm ${ink3 ? 'text-on-ink-subtle' : 'text-subtle'}`} data-el="note">{note}</p>
      )}
    </Band>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// CallToAction — conversion band
// ─────────────────────────────────────────────────────────────────────────────

export function CallToActionSection({
  eyebrow,
  heading,
  body,
  ctaPrimaryLabel,
  ctaPrimaryHref,
  ctaSecondaryLabel,
  ctaSecondaryHref,
  tone,
  align,
  layout,
  emphasis,
}: {
  eyebrow?: string
  heading: React.ReactNode
  body?: string
  ctaPrimaryLabel?: string
  ctaPrimaryHref?: string
  ctaSecondaryLabel?: string
  ctaSecondaryHref?: string
  tone?: string
  align?: string
  layout?: LayoutValue
  emphasis?: EmphasisValue
}) {
  const ink = isInk(tone)
  const centered = align === 'center'
  const { scale: emphScale, accent: emphAccent } = emphasisClasses(emphasis)

  // Dark ink variant: full-bleed with light-strip seams + amber glow (matches BetaCTA).
  if (ink) {
    return (
      <section
        className={`relative bg-slat px-6 ${padClass(layout) ?? 'py-24 sm:py-28'} overflow-hidden ${visClass(layout)}`}
      >
        <div className="light-strip absolute inset-x-0 top-0" />
        <div className="light-strip absolute inset-x-0 bottom-0" />
        <div className="amber-glow absolute inset-0 pointer-events-none" />
        <div className={`relative max-w-2xl mx-auto ${centered ? 'text-center' : ''}`} data-el-root>
          {eyebrow && <Eyebrow ink el="eyebrow">{eyebrow}</Eyebrow>}
          <h2 className={`font-display uppercase mb-6 ${emphScale} ${emphAccent || 'text-on-ink'}`} data-el="heading">
            {heading}
          </h2>
          {body && (
            <p className="text-lead text-on-ink-muted mb-9 leading-relaxed" data-el="body">{body}</p>
          )}
          <div
            className={`flex flex-wrap gap-3 ${centered ? 'justify-center' : ''}`}
            data-el-group
          >
            {ctaPrimaryLabel && ctaPrimaryHref && (
              <CtaButton href={ctaPrimaryHref} el="ctaPrimaryLabel" label={ctaPrimaryLabel} variant="primary" onInk />
            )}
            {ctaSecondaryLabel && ctaSecondaryHref && (
              <CtaButton
                el="ctaSecondaryLabel"
                href={ctaSecondaryHref}
                label={ctaSecondaryLabel}
                variant="secondary"
                onInk
              />
            )}
          </div>
        </div>
      </section>
    )
  }

  // Light variants (surface / canvas).
  return (
    <section
      className={`px-6 ${padClass(layout) ?? 'py-24 sm:py-28'} ${toneBg(tone)} ${visClass(layout)}`}
    >
      <div className={`max-w-2xl mx-auto ${centered ? 'text-center' : ''}`} data-el-root>
        {eyebrow && <Eyebrow el="eyebrow">{eyebrow}</Eyebrow>}
        <h2 className={`font-display uppercase mb-6 ${emphScale} ${emphAccent || 'text-text'}`} data-el="heading">{heading}</h2>
        {body && <p className="text-lead text-muted mb-9 leading-relaxed" data-el="body">{body}</p>}
        <div className={`flex flex-wrap gap-3 ${centered ? 'justify-center' : ''}`} data-el-group>
          {ctaPrimaryLabel && ctaPrimaryHref && (
            <CtaButton href={ctaPrimaryHref} el="ctaPrimaryLabel" label={ctaPrimaryLabel} variant="primary" />
          )}
          {ctaSecondaryLabel && ctaSecondaryHref && (
            <CtaButton
              el="ctaSecondaryLabel"
              href={ctaSecondaryHref}
              label={ctaSecondaryLabel}
              variant="secondary"
            />
          )}
        </div>
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Quote — pull + testimonial variants
// ─────────────────────────────────────────────────────────────────────────────

type QuoteVariant = 'pull' | 'testimonial'

export function QuoteSection({
  variant,
  quote,
  accentWord,
  attribution,
  role,
  avatar,
  tone,
  align,
  width,
  layout,
  cardStyle,
}: {
  variant: QuoteVariant
  quote?: string
  accentWord?: string
  attribution?: string
  role?: string
  avatar?: string
  tone?: string
  align?: string
  width?: string
  layout?: LayoutValue
  cardStyle?: CardStyleValue
}) {
  const ink = isInk(tone)
  const centered = align !== 'left'

  // ── pull variant — reuses PullQuote's visual style inline ─────────────────
  if (variant === 'pull') {
    const bg =
      tone === 'canvas'
        ? 'bg-marketing-canvas'
        : ink
          ? 'bg-slat'
          : 'bg-surface'
    return (
      <section
        className={`${bg} px-6 ${padClass(layout) ?? 'py-20 sm:py-28'} ${visClass(layout)}`}
      >
        <figure className={`max-w-4xl mx-auto ${centered ? 'text-center' : ''}`} data-el-root>
          <blockquote
            data-el="quote"
            className={`font-display uppercase text-display-h2 leading-[1.08] text-balance ${
              ink ? 'text-on-ink' : 'text-text'
            }`}
          >
            {accentize(quote, accentWord, ink)}
          </blockquote>
          {attribution && (
            <figcaption
              data-el="attribution"
              className={`mt-7 eyebrow ${
                ink ? 'text-on-ink-subtle' : 'text-subtle'
              }`}
            >
              {attribution}
            </figcaption>
          )}
        </figure>
      </section>
    )
  }

  // ── testimonial variant ────────────────────────────────────────────────────
  return (
    <Band tone={tone} width={width} align={align} layout={layout} root>
      <figure
        data-el="quote"
        className={`flex flex-col gap-6 p-8 sm:p-10 ${cardStyleClass(cardStyle, ink)} ${
          centered ? 'items-center text-center' : ''
        }`}
      >
        <blockquote
          className={`font-display uppercase text-display-h3 leading-[1.1] text-balance ${
            ink ? 'text-on-ink' : 'text-text'
          }`}
        >
          {accentize(quote, accentWord, ink)}
        </blockquote>
        <figcaption className={`flex items-center gap-4 ${centered ? 'flex-col' : ''}`}>
          {avatar && (
            <div className="relative w-12 h-12 rounded-pill overflow-hidden shrink-0 border border-border">
              <Image src={avatarSrc(avatar)} alt={attribution ?? ''} fill sizes="48px" className="object-cover" style={avatarFocusStyle(avatar)} />
            </div>
          )}
          <div>
            {attribution && (
              <p
                className={`text-body font-bold ${ink ? 'text-on-ink' : 'text-text'}`}
              >
                {attribution}
              </p>
            )}
            {role && (
              <p className={`text-body-sm ${ink ? 'text-on-ink-muted' : 'text-muted'}`}>{role}</p>
            )}
          </div>
        </figcaption>
      </figure>
    </Band>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// ComponentConfig registrations
// ─────────────────────────────────────────────────────────────────────────────

export const sectionsComponents: Record<string, ComponentConfig> = {
  // ── Hero ──────────────────────────────────────────────────────────────────
  Hero: {
    label: 'Hero',
    fields: {
      variant: {
        type: 'select',
        label: 'Variant',
        options: [
          { label: 'Image (full-bleed)', value: 'image' },
          { label: 'Split (text + photo)', value: 'split' },
          { label: 'Minimal (text only)', value: 'minimal' },
        ],
      },
      eyebrow: { type: 'textarea', label: 'Eyebrow (optional)' },
      title: { type: 'textarea', label: 'Title' },
      titleAccent: { type: 'text', label: 'Accent word (optional)' },
      subtitle: { type: 'textarea', label: 'Subtitle / kicker (optional)' },
      image: imgField,
      alt: { type: 'text', label: 'Alt text (image variant, optional)' },
      focal: focalField,
      minHeight: {
        type: 'select',
        label: 'Min height (image variant)',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Full screen', value: 'screen' },
        ],
      },
      facts: {
        type: 'array',
        label: 'Fact dock (image variant, up to 3)',
        arrayFields: {
          value: { type: 'text', label: 'Value (e.g. 2020)' },
          label: { type: 'text', label: 'Label (e.g. A cliff at dawn)' },
        },
        getItemSummary: (item: HeroFact) => (item.value ? `${item.value} · ${item.label ?? ''}` : 'Fact'),
      },
      ctaPrimaryLabel: { type: 'text', label: 'Primary CTA label' },
      ctaPrimaryHref: { type: 'text', label: 'Primary CTA URL' },
      ctaSecondaryLabel: { type: 'text', label: 'Secondary CTA label (optional)' },
      ctaSecondaryHref: { type: 'text', label: 'Secondary CTA URL (optional)' },
      note: { type: 'textarea', label: 'Fine-print note (optional)' },
      ...blockFields(),
    },
    defaultProps: {
      variant: 'image',
      eyebrow: 'Welcome',
      title: 'A community that moves at your frequency',
      titleAccent: 'frequency',
      subtitle: 'Join us and make something real.',
      image: '/images/site/lab-thermal.jpg',
      alt: '',
      focal: 'center',
      minHeight: 'screen',
      facts: [],
      ctaPrimaryLabel: 'Get early access',
      ctaPrimaryHref: '/beta',
      ctaSecondaryLabel: 'Learn more',
      ctaSecondaryHref: '/about',
      note: '',
      ...blockLayoutDefaults,
    },
    render: ({
      variant,
      eyebrow,
      title,
      titleAccent,
      subtitle,
      image,
      alt,
      focal,
      minHeight,
      facts,
      ctaPrimaryLabel,
      ctaPrimaryHref,
      ctaSecondaryLabel,
      ctaSecondaryHref,
      note,
      tone,
      align,
      width,
      layout,
    }) => (
      <HeroSection
        variant={(variant as HeroVariant) ?? 'image'}
        eyebrow={eyebrow || undefined}
        // The `image` variant always lays its copy on a photo scrim (it hardcodes
        // on-ink CTAs and note text), so it is ink regardless of the tone control;
        // split and minimal follow the band the operator picked.
        title={accentize(title, titleAccent, variant === 'image' || isInk(tone))}
        subtitle={subtitle || undefined}
        image={image || undefined}
        alt={(alt as string) || undefined}
        focal={focal}
        minHeight={(minHeight as 'auto' | 'screen') ?? 'screen'}
        facts={(facts as HeroFact[]) || undefined}
        ctaPrimaryLabel={ctaPrimaryLabel || undefined}
        ctaPrimaryHref={ctaPrimaryHref || undefined}
        ctaSecondaryLabel={ctaSecondaryLabel || undefined}
        ctaSecondaryHref={ctaSecondaryHref || undefined}
        note={note || undefined}
        tone={tone}
        align={align}
        width={width}
        layout={layout as LayoutValue}
      />
    ),
  },

  // ── CallToAction ───────────────────────────────────────────────────────────
  CallToAction: {
    label: 'Call to Action',
    fields: {
      eyebrow: { type: 'textarea', label: 'Eyebrow (optional)' },
      heading: { type: 'textarea', label: 'Heading' },
      headingAccent: { type: 'text', label: 'Accent word (optional)' },
      body: { type: 'textarea', label: 'Body (optional)' },
      ctaPrimaryLabel: { type: 'text', label: 'Primary CTA label' },
      ctaPrimaryHref: { type: 'text', label: 'Primary CTA URL' },
      ctaSecondaryLabel: { type: 'text', label: 'Secondary CTA label (optional)' },
      ctaSecondaryHref: { type: 'text', label: 'Secondary CTA URL (optional)' },
      emphasis: emphasisField,
      ...blockFields(),
    },
    defaultProps: {
      eyebrow: '',
      heading: 'Ready to join the community?',
      headingAccent: 'community',
      body: 'Frequency is in early access. Get in now.',
      ctaPrimaryLabel: 'Get early access',
      ctaPrimaryHref: '/beta',
      ctaSecondaryLabel: '',
      ctaSecondaryHref: '',
      emphasis: emphasisDefault,
      ...blockLayoutDefaults,
      tone: 'ink',
      align: 'center',
    },
    render: ({
      eyebrow,
      heading,
      headingAccent,
      body,
      ctaPrimaryLabel,
      ctaPrimaryHref,
      ctaSecondaryLabel,
      ctaSecondaryHref,
      tone,
      align,
      layout,
      emphasis,
    }) => (
      <CallToActionSection
        eyebrow={eyebrow || undefined}
        heading={accentize(heading, headingAccent, isInk(tone))}
        body={body || undefined}
        ctaPrimaryLabel={ctaPrimaryLabel || undefined}
        ctaPrimaryHref={ctaPrimaryHref || undefined}
        ctaSecondaryLabel={ctaSecondaryLabel || undefined}
        ctaSecondaryHref={ctaSecondaryHref || undefined}
        tone={tone}
        align={align}
        layout={layout as LayoutValue}
        emphasis={emphasis as EmphasisValue}
      />
    ),
  },

  // ── Quote ──────────────────────────────────────────────────────────────────
  Quote: {
    label: 'Quote',
    fields: {
      variant: {
        type: 'select',
        label: 'Variant',
        options: [
          { label: 'Pull quote', value: 'pull' },
          { label: 'Testimonial', value: 'testimonial' },
        ],
      },
      quote: { type: 'textarea', label: 'Quote text' },
      accentWord: { type: 'text', label: 'Accent word (optional)' },
      attribution: { type: 'text', label: 'Attribution / name' },
      role: { type: 'text', label: 'Role / title (testimonial only)' },
      avatar: { ...imgField, label: 'Avatar photo (testimonial only)' },
      cardStyle: cardStyleField,
      ...blockFields(),
    },
    defaultProps: {
      variant: 'pull',
      quote: 'The best communities don\'t just talk, they make.',
      accentWord: 'make',
      attribution: 'Community member',
      role: '',
      avatar: '',
      cardStyle: cardStyleDefault,
      ...blockLayoutDefaults,
      tone: 'canvas',
      align: 'center',
    },
    render: ({
      variant,
      quote,
      accentWord,
      attribution,
      role,
      avatar,
      tone,
      align,
      width,
      layout,
      cardStyle,
    }) => (
      <QuoteSection
        variant={(variant as QuoteVariant) ?? 'pull'}
        quote={quote || undefined}
        accentWord={accentWord || undefined}
        attribution={attribution || undefined}
        role={role || undefined}
        avatar={avatar || undefined}
        tone={tone}
        align={align}
        width={width}
        layout={layout as LayoutValue}
        cardStyle={cardStyle as CardStyleValue}
      />
    ),
  },
}
