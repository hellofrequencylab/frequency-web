import Image from 'next/image'
import { Star } from 'lucide-react'
import type { ComponentConfig } from '@/lib/page-editor/types'

import { FaqList } from '@/components/marketing/marketing-ui'
import { DISPLAY_TYPE } from '@/components/marketing/display-type'
import { richParagraphs, richPlainText } from '@/lib/page-editor/richtext'
import { JsonLd } from '@/components/json-ld'
import { faqSchema } from '@/lib/jsonld'
import { focalField, focalClass } from '@/lib/page-editor/image-controls'
import {
  accentize,
  emphasisClasses,
  visClass,
  type LayoutValue,
  type EmphasisValue,
} from '@/components/page-editor/blocks/kit'
import { imgField, emphasisField, emphasisDefault } from '@/lib/page-editor/fields'
import { layoutField, layoutDefault } from '@/lib/page-editor/layout'
// TYPE-ONLY import: the data shapes are erased at build, so this never pulls the server reader
// (createAdminClient) into the client editor bundle. The blocks read these off puck.metadata.space,
// injected by the RSC render path (components/spaces/space-landing.tsx). This is the build-trap
// boundary: a Space content block imports NOTHING server-only.
import type {
  SpaceContentData,
  SpaceReviewsData,
  SpaceFaqItem,
} from '@/lib/spaces/content-data'

// ─────────────────────────────────────────────────────────────────────────────
// SPACE CONTENT BLOCKS (Puck content blocks, Phase 2, ADR-476/472). Three blocks a
// Space operator composes onto their public landing, dual-purpose (editable in
// <Puck>, rendered by <Render>):
//   Cover        - an uploadable full-width banner (media/layout).
//   SpaceReviews - member reviews: average + latest few (DYNAMIC).
//   SpaceFAQ     - operator Q and A rendered as an accordion (DYNAMIC).
// A fourth block, SpaceUpdates (the brand's blog-style posts feed), was retired by
// OWNER RULING (LIVE-062 batch 6, 2026-08-20): its composer died with the C3.4
// wall, 0 rows and 0 published pages carried it. The space_updates table stays
// per C3.5's recorded retention; git history keeps the block.
// The dynamic blocks read the live rows off `puck.metadata.space`
// (SpaceContentData), injected server-side by the Space landing render path -- the
// SAME metadata-injection pattern LiveStats + the Circles index blocks use. With
// nothing to show, each renders a labelled placeholder ON THE EDITOR CANVAS ONLY
// (`puck.isEditing`) and nothing at all on the live page, so the editor never depends
// on live data and a visitor never meets operator scaffolding. This module stays
// client-safe (it imports nothing server-only). Copy is CONTENT-VOICE: plain, no em
// dashes, never invented counts.
// ─────────────────────────────────────────────────────────────────────────────

type PuckArg = { metadata?: Record<string, unknown>; isEditing?: boolean } | undefined
function spaceFrom(puck: PuckArg): SpaceContentData | undefined {
  return puck?.metadata?.space as SpaceContentData | undefined
}

// Shown on the editor canvas ONLY (`puck.isEditing`) so a section with nothing to show yet stays
// visible + draggable there. Never rendered on a live page.
function EditorStub({ label, hint }: { label: string; hint: string }) {
  return (
    <div className="rounded-card border border-dashed border-border bg-surface/60 px-4 py-8 text-center text-body-sm text-muted">
      {label}
      <span className="mt-0.5 block text-2xs text-muted">{hint}</span>
    </div>
  )
}

// The ANCHOR seam for the pre-populated profile menu (matches profile.tsx): each dynamic Space
// section renders inside a <section id> the chrome's derived menu can deep-link to. `scroll-mt`
// clears the app header on jump; `empty:hidden` collapses the wrapper on an honest-empty render.
function AnchorSection({ anchor, children }: { anchor: string; children: React.ReactNode }) {
  return (
    <section id={anchor} className="scroll-mt-28 empty:hidden">
      {children}
    </section>
  )
}

// The PROFILE section-title lockup (eyebrow + plain bold heading), matching profile.tsx's CardTitle.
// These blocks render on a Space PROFILE, not a marketing landing, so the headings are calm bold
// text, never the full-bleed display type they carried before (which towered over the page).
// `font-section` / `font-eyebrow`: the page theme's per-role treatment hooks (ADR-578) -- both resolve
// to exactly these computed styles for a `bold` (default) Space, so only the five styled themes shift.
function SectionTitle({ eyebrow, heading, ink, accent }: { eyebrow?: string; heading?: React.ReactNode; ink?: boolean; accent?: string }) {
  if (!eyebrow && !heading) return null
  return (
    <div className="mb-6" data-el-group>
      {eyebrow && (
        <p data-el="eyebrow" className={`font-eyebrow text-2xs font-bold uppercase tracking-eyebrow ${ink ? 'text-primary' : 'text-primary-strong'}`}>
          {eyebrow}
        </p>
      )}
      {heading && (
        <h2 data-el="heading" className={`font-section mt-1.5 text-lead font-bold tracking-tight sm:text-page-title ${accent || (ink ? 'text-on-ink' : 'text-text')}`}>
          {heading}
        </h2>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Cover -- an uploadable full-width banner image with focal + height controls.
// Full-bleed, so it owns its own <section> (like the Hero image variant).
// ─────────────────────────────────────────────────────────────────────────────

const COVER_HEIGHT: Record<string, string> = {
  short: 'h-56 sm:h-64',
  medium: 'h-72 sm:h-96',
  tall: 'h-96 sm:h-[32rem]',
}
function coverHeight(h?: string): string {
  return COVER_HEIGHT[h ?? 'medium'] ?? COVER_HEIGHT.medium
}

export function CoverBlock({
  image,
  alt,
  focal,
  height,
  eyebrow,
  title,
  vis,
}: {
  image?: string
  alt?: string
  focal?: string
  height?: string
  eyebrow?: string
  title?: string
  vis?: string
}) {
  return (
    <section className={`relative w-full overflow-hidden ${coverHeight(height)} ${vis ?? ''}`}>
      <Image
        src={image || '/images/site/lab-storefront.jpg'}
        alt={alt || ''}
        fill
        sizes="100vw"
        className={`object-cover ${focalClass(focal)}`}
      />
      {/* A soft scrim keeps overlaid text legible on any photo (no hardcoded hex; a
          neutral black/40 overlay is the one exception the kit already uses on heroes). */}
      {(eyebrow || title) && <div className="absolute inset-0 bg-ink/35" aria-hidden />}
      {/* The words' layer is the layout root even when empty, so the block always has one (ADR-1998). */}
      <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center" data-el-root>
        {eyebrow && (
          <p className="text-body-sm font-bold uppercase tracking-eyebrow text-on-ink/80 mb-3" data-el="eyebrow">{eyebrow}</p>
        )}
        {title && (
          <h1 className={`font-display uppercase text-balance text-on-ink ${DISPLAY_TYPE.cover}`} data-el="title">
            {title}
          </h1>
        )}
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. SpaceReviews -- member reviews: average + latest few.
// ─────────────────────────────────────────────────────────────────────────────

function Stars({ rating, ink }: { rating: number; ink?: boolean }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`h-4 w-4 ${n <= Math.round(rating) ? 'fill-primary text-primary' : ink ? 'text-on-ink/25' : 'text-border-strong'}`}
          aria-hidden
        />
      ))}
    </span>
  )
}

export function SpaceReviewsBlock({
  eyebrow,
  heading,
  reviews,
  limit,
  ink,
}: {
  eyebrow?: string
  heading?: string
  reviews: SpaceReviewsData
  limit: number
  ink?: boolean
}) {
  // Honest at day zero: with no reviews the block renders nothing (never a fake average).
  if (reviews.count === 0) return null
  const shown = reviews.latest.slice(0, Math.max(1, limit))
  return (
    <div data-el-root>
      <SectionTitle eyebrow={eyebrow} heading={heading} ink={ink} />
      {reviews.average !== null && (
        <div className="mb-6 flex items-center gap-3" data-el="average">
          <span className={`text-3xl font-bold tracking-tight ${ink ? 'text-on-ink' : 'text-text'}`}>
            {reviews.average.toFixed(1)}
          </span>
          <Stars rating={reviews.average} ink={ink} />
          <span className={`text-body-sm ${ink ? 'text-on-ink-muted' : 'text-subtle'}`}>
            {reviews.count === 1 ? '1 review' : `${reviews.count} reviews`}
          </span>
        </div>
      )}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2" data-el-group>
        {shown.map((r, i) => (
          <article
            key={r.id}
            data-el={`reviews.${i}`}
            className={`rounded-card border p-6 ${ink ? 'border-on-ink/10 bg-on-ink/5' : 'border-border bg-surface shadow-sm'}`}
          >
            <Stars rating={r.rating} ink={ink} />
            {r.body && (
              <p className={`mt-3 text-body leading-relaxed ${ink ? 'text-on-ink-muted' : 'text-text'}`}>{r.body}</p>
            )}
            <p className={`mt-3 text-body-sm font-semibold ${ink ? 'text-on-ink' : 'text-muted'}`}>
              {r.author?.displayName ?? 'Member'}
            </p>
          </article>
        ))}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. SpaceFAQ -- operator Q and A as an accordion (reuses the FaqList look).
// ─────────────────────────────────────────────────────────────────────────────

export function SpaceFaqBlock({
  eyebrow,
  heading,
  faqs,
  ink,
  emphasis,
  schema = true,
}: {
  eyebrow?: string
  heading?: React.ReactNode
  faqs: SpaceFaqItem[]
  ink?: boolean
  emphasis?: EmphasisValue
  /** False for a starter kit's sample questions: they are not the operator's, so they carry no FAQPage data. */
  schema?: boolean
}) {
  if (faqs.length === 0) return null
  const { accent } = emphasisClasses(emphasis)
  const items = faqs.map((f) => ({ q: f.question, a: richParagraphs(f.answer) }))
  // FAQPage structured data from the operator's LIVE Q&A, so a Puck-published Space page
  // keeps the FAQ schema a coded page would emit (the <BlockRender> path bypasses any
  // coded <JsonLd>). Mirrors the Accordion block: plain-text answers (schema can't hold
  // React nodes), only well-formed Q/A pairs, node omitted when none qualify.
  const schemaQas = faqs
    .map((f) => ({ q: (f.question ?? '').trim(), a: richPlainText(f.answer) }))
    .filter((qa) => qa.q && qa.a)
  return (
    <div data-el-root>
      {schema && schemaQas.length > 0 && <JsonLd data={faqSchema(schemaQas)} />}
      <SectionTitle eyebrow={eyebrow} heading={heading} ink={ink} accent={accent} />
      <FaqList items={items} el="items" />
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// ComponentConfig map -- exported as spacesComponents
// ─────────────────────────────────────────────────────────────────────────────

export const spacesComponents: Record<string, ComponentConfig> = {
  Cover: {
    label: 'Cover banner',
    fields: {
      image: imgField,
      alt: { type: 'text', label: 'Alt text' },
      focal: focalField,
      height: {
        type: 'select',
        label: 'Height',
        options: [
          { label: 'Short', value: 'short' },
          { label: 'Medium', value: 'medium' },
          { label: 'Tall', value: 'tall' },
        ],
      },
      eyebrow: { type: 'text', label: 'Overlay eyebrow (optional)' },
      title: { type: 'textarea', label: 'Overlay title (optional)' },
      layout: layoutField,
    },
    defaultProps: {
      image: '',
      alt: '',
      focal: 'center',
      height: 'medium',
      eyebrow: '',
      title: '',
      layout: layoutDefault,
    },
    render: ({ image, alt, focal, height, eyebrow, title, layout }) => (
      <CoverBlock
        image={image as string}
        alt={alt as string}
        focal={focal as string}
        height={height as string}
        eyebrow={(eyebrow as string) || undefined}
        title={(title as string) || undefined}
        vis={visClass(layout as LayoutValue)}
      />
    ),
  },

  SpaceReviews: {
    label: 'Space reviews (live)',
    fields: {
      eyebrow: { type: 'textarea', label: 'Eyebrow (optional)' },
      heading: { type: 'textarea', label: 'Heading (optional)' },
      limit: {
        type: 'select',
        label: 'How many to show',
        options: [
          { label: '2', value: '2' },
          { label: '4', value: '4' },
          { label: '6', value: '6' },
        ],
      },
    },
    defaultProps: {
      eyebrow: 'What members say',
      heading: 'Reviews',
      limit: '4',
    },
    render: ({ eyebrow, heading, limit, puck }) => {
      const d = spaceFrom(puck)
      if (!d || d.reviews.count === 0) {
        if (!puck?.isEditing) return <></>
        return <EditorStub label="Space reviews" hint="Member reviews show on the live page" />
      }
      return (
        <AnchorSection anchor="reviews">
          <SpaceReviewsBlock
            eyebrow={(eyebrow as string) || undefined}
            heading={(heading as string) || undefined}
            reviews={d.reviews}
            limit={Number(limit) || 4}
          />
        </AnchorSection>
      )
    },
  },

  SpaceFAQ: {
    label: 'Space FAQ (live)',
    fields: {
      eyebrow: { type: 'textarea', label: 'Eyebrow (optional)' },
      heading: { type: 'textarea', label: 'Heading (optional)' },
      titleAccent: { type: 'text', label: 'Accent word (optional)' },
      items: {
        type: 'array',
        label: 'Starter questions (shown until your own are saved)',
        arrayFields: { q: { type: 'text', label: 'Question' }, a: { type: 'textarea', label: 'Answer' } },
      },
      emphasis: emphasisField,
    },
    defaultProps: {
      eyebrow: 'FAQ',
      heading: 'Common questions',
      titleAccent: '',
      items: [],
      emphasis: emphasisDefault,
    },
    render: ({ eyebrow, heading, titleAccent, items, emphasis, puck }) => {
      const d = spaceFrom(puck)
      // The operator's own questions win; a starter kit's sample questions fill in until there are some.
      const own = d?.faqs ?? []
      const starter: SpaceFaqItem[] = (Array.isArray(items) ? (items as { q?: unknown; a?: unknown }[]) : [])
        .map((f, i) => ({ id: `starter-${i}`, question: typeof f?.q === 'string' ? f.q.trim() : '', answer: typeof f?.a === 'string' ? f.a.trim() : '' }))
        .filter((f) => f.question && f.answer)
      const faqs = own.length > 0 ? own : starter
      if (faqs.length === 0) {
        if (!puck?.isEditing) return <></>
        return <EditorStub label="Space FAQ" hint="Your questions show on the live page" />
      }
      return (
        <AnchorSection anchor="faq">
          <SpaceFaqBlock
            eyebrow={(eyebrow as string) || undefined}
            // Light on purpose: SpaceFaqBlock takes an `ink` prop but no caller sets it,
            // and this block exposes no tone control, so the band is always light.
            heading={heading ? accentize(heading as string, titleAccent as string) : undefined}
            faqs={faqs}
            schema={own.length > 0}
            emphasis={emphasis as EmphasisValue}
          />
        </AnchorSection>
      )
    },
  },
}
