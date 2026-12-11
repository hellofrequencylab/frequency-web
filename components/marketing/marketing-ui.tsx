// ─────────────────────────────────────────────────────────────────────────────
// INTENTIONAL marketing-only variant set (DECISION, not drift; Phase 0.5.12).
//
// The `Card` and `Button` exported here are a DELIBERATE parallel to the in-app
// kit (`components/cards/entity-card.tsx` `EntityCard` + `components/ui/button.tsx`
// `Button`). They are NOT a duplicate to consolidate away. They serve the public
// marketing surface only, whose visual language is distinct by design:
//
//   · Editorial scale + the Anton display face, `shadow-pop` "pop" elevation, the
//     warm `bg-marketing-canvas` / `bg-slat` ink bands: the splash/discover look,
//     NOT the calm in-app community canvas.
//   · The marketing `Button` is always a navigation (renders a `<Link>`/`<a>`),
//     never an action button with the in-app variants/states; the marketing `Card`
//     carries marketing tones (`soft`/`feature`/`elevated`), not entity-browse chrome.
//
// All colors are DAWN semantic tokens (no raw hex/palette), so a branded space still
// re-themes these. Keep the two kits SEPARATE: in-app pages compose the kit per
// docs/PAGE-FRAMEWORK.md; only the public marketing pages import from here.
//
// ONE OF EACH FOR THE PUBLIC SITE (ADR-1737, the design switch). This file is the single marketing
// `Button` / `buttonClasses`, the single marketing `Card` / `cardClasses`, and the single text hero
// (`PageHero`) + photo hero (`PhotoHero`). The Puck block kit's `CtaButton`
// (components/page-editor/blocks/kit.tsx) is a thin wrapper over `buttonClasses` here, and the fluid
// display sizes come from `DISPLAY_TYPE` (./display-type.ts). So a design change-over restyles each
// of these once. Why they are not re-exports of the in-app primitives, measured rather than assumed:
//   · ui `Button`: `rounded-control` (14px) + `font-semibold` + `lift-1`, sizes topping out at
//     `px-4 py-2 text-body-sm`. Marketing paints 24px corners, bold, `shadow-pop`, up to `px-10 py-4
//     text-body-lg`. `cn` is a plain join, so the marketing look cannot be passed as overrides.
//   · `EntityCard`: entity-browse chrome (media slot, meta row). Marketing cards are bare surfaces.
//   · templates `PageHero`: a cover band with a measured-tone sensor. Marketing `PageHero` is a
//     coverless centred lockup; `PhotoHero` carries the fact dock and the LED seam.
// ─────────────────────────────────────────────────────────────────────────────

import Link from 'next/link'
import Image from 'next/image'
import { ArrowRight, ChevronDown } from 'lucide-react'
import { BETA_CTA_LABEL, BETA_CTA_HREF } from '@/lib/site'
import { SiteImage } from '@/components/marketing/site-image'
import { Reveal } from '@/components/marketing/motion'
import { DISPLAY_TYPE } from '@/components/marketing/display-type'
import { safeHref } from '@/lib/page-editor/richtext'
import { LAB_HREF, QUEST_HREF } from '@/lib/marketing/merged-routes'

// Full-bleed photo hero — the editorial counterpart to PageHero, for pages that
// open on imagery. Warm ink wash + amber glow + LED light-strip seam, matching
// the splash and the Discover heroes. The one uniform hero across the site.
export function PhotoHero({
  image,
  alt = '',
  eyebrow,
  title,
  subtitle,
  children,
  footer,
  focal = 'object-center',
  minHeight,
  facts,
  named = false,
}: {
  image: string
  alt?: string
  eyebrow?: string
  title: React.ReactNode
  subtitle?: string
  children?: React.ReactNode
  /** Optional slot below the CTA (trust line, scroll cue) — used by the splash. */
  footer?: React.ReactNode
  focal?: string
  /** `'screen'` makes the hero a full-viewport, center-anchored landing beat. */
  minHeight?: 'screen'
  /** The DAWN fact dock: up to three short `[value, label]` figures on a glass panel that
   *  overhangs the hero's bottom edge. Glass earns its cost only over photography, which is
   *  why the dock lives here and nowhere else. The hero tags itself `.mk-hero-dock` so the
   *  next section clears the overhang automatically (globals.css adjacency rule) — no page
   *  has to remember the clearance. */
  facts?: readonly (readonly [string, string])[]
  /** In a page-editor block: the copy column is the layout root and its parts carry their field names (ADR-1998). */
  named?: boolean
}) {
  const isScreen = minHeight === 'screen'
  const el = (name: string) => (named ? name : undefined)
  // The dock overhangs the section's bottom edge by 2rem, so a hero carrying one must not
  // clip its own children; nothing else in the hero can overflow (every layer is inset-0).
  // `.mk-hero` on BOTH arms, not just the dock arm. It is the tag the globals.css adjacency
  // rule keys on (`.mk-hero:not(.mk-hero-dock) + .mk-beat { padding-top: 0 }`) so a beat right
  // after a hero does not add a second gap on top of the room the hero already carries. Until
  // now a dockless PhotoHero emitted neither class, so that rule had never fired for any hero
  // on the site and eight pages had hand-written the `pt-0` it exists to supply.
  // `.mk-hero-photo` on BOTH arms: this hero's vertical padding is measured INSIDE the
  // photograph, so unlike the text `Hero` below it carries no whitespace past its own bottom
  // edge. The globals.css adjacency rule reads that tag to keep the next beat's top padding
  // instead of trading it away for room that is not there — see the note beside the rule.
  const shape = facts
    ? 'mk-hero mk-hero-dock mk-hero-photo'
    : 'mk-hero mk-hero-photo overflow-hidden'
  // The docked hero's `pb-36` is ROOM FOR AN OVERHANG, not a bottom pad — and below `sm` there
  // is no overhang (the dock goes in flow; see the strip below). So on a phone this becomes an
  // ordinary content bottom, 42.5px, and it is the gap between the copy and the strip; the
  // hero's own closing room moves onto the strip as `mb-16`, the same 68px a dockless hero
  // ends with. The `sm:` values are untouched: nothing about the desktop hero moves.
  const padY = isScreen
    ? 'py-16 sm:py-28'
    : facts
      ? 'pt-16 pb-10 sm:pt-32 sm:pb-40'
      : 'py-16 sm:py-32'
  return (
    <section
      className={`relative ${shape} ${
        isScreen ? 'min-h-screen flex flex-col items-center justify-center' : ''
      }`}
    >
      <Image src={image} alt={alt} fill preload sizes="100vw" className={`object-cover ${focal}`} />
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, color-mix(in srgb, var(--color-ink) 80%, transparent) 0%, color-mix(in srgb, var(--color-ink) 62%, transparent) 45%, color-mix(in srgb, var(--color-ink) 95%, transparent) 100%)',
        }}
      />
      <div className="amber-glow absolute inset-0 pointer-events-none" />
      <div
        className={`relative z-10 mx-auto px-6 text-center ${
          isScreen ? 'max-w-5xl' : 'max-w-4xl'
        } ${padY}`}
        data-el-root={named || undefined}
      >
        {eyebrow && (
          <p
            data-el={el('eyebrow')}
            className={`font-bold uppercase tracking-eyebrow text-primary ${
              isScreen ? 'text-body-sm sm:text-body mb-4' : 'text-body-sm mb-5'
            }`}
          >
            {eyebrow}
          </p>
        )}
        <h1
          data-el={el('title')}
          className={`font-display uppercase text-on-ink text-balance leading-display ${
            isScreen ? DISPLAY_TYPE.splash : DISPLAY_TYPE.masthead
          }`}
        >
          {title}
        </h1>
        {subtitle && (
          <p
            data-el={el('subtitle')}
            className={`text-on-ink-muted leading-relaxed mx-auto max-w-2xl ${
              isScreen ? 'mt-5 text-body-lg sm:text-lead' : 'mt-6 text-body sm:text-body-lg'
            }`}
          >
            {subtitle}
          </p>
        )}
        {children && <div className={isScreen ? 'mt-7' : 'mt-9'} data-el-group={named || undefined}>{children}</div>}
        {footer}
      </div>
      {/* ── THE FACT DOCK, and what it does on a phone (DAWN 2026-08-11, Q5) ──────────────
          FROM `sm` it is unchanged: absolute, overhanging by -bottom-8, three facts on ONE
          row. BELOW `sm` it stops being a dock and becomes an in-flow STRIP at the foot of
          the hero. That dissolves the problem rather than retuning it, and it is DAWN's own
          narrow-screen escape (`ui_kits/marketing/operators.html` drops its dock to
          `position: static` under its collapse line) promoted from a per-page override.

          WHY NOT THE THREE OPTIONS THE BRIEF LISTED. Stack is 200px+ of chrome on a 390px
          screen, at which point it is not a dock. Truncate is rejected on VOICE, not layout:
          the facts are a claim, and a phone showing two of three makes a different claim than
          the desktop page. And wrapping — what it did until now — grows the panel UPWARD,
          because the panel was anchored by its bottom edge, so it quietly ate the hero's own
          room and crowded the subtitle.

          THE ARITHMETIC, at this app's 17px root. Overhanging at 390px the panel is
          `max-w-[calc(100vw-2rem)]` = 356px, less px-6 (51) less two gap-6 (51) = 254px for
          three columns, 84.7px each — which a 12-character eyebrow at 0.18em does not fit,
          which is why it wrapped. In flow and full-bleed to the marketing gutter the box is
          339px, and with px-4 (17) and gap-3 (12.75 x 2) each column gets 93.2px. That fits,
          with the label allowed two lines.

          `flex-wrap` is gone in both directions. DAWN's dock is `nowrap`, "three numbers,
          never more" (ui_kits/marketing/sections.jsx); the wrap was a local addition. Below
          `sm` the strip is a GRID, so it cannot grow upward at all. */}
      {facts && (
        <div className="glass-ink lift-3 relative z-20 mx-6 mb-16 grid grid-cols-3 items-start gap-3 rounded-card px-4 py-3 sm:absolute sm:-bottom-8 sm:left-1/2 sm:mx-0 sm:mb-0 sm:flex sm:w-max sm:max-w-[calc(100vw-2rem)] sm:-translate-x-1/2 sm:justify-center sm:gap-10 sm:px-9 sm:py-4">
          {facts.map(([value, label]) => (
            <div key={label} className="min-w-0 text-center">
              {/* A numeral never wraps; the label may take two lines. */}
              <div className="font-display text-lead leading-none whitespace-nowrap text-primary sm:text-stat-sm">
                {value}
              </div>
              <div className="mt-1.5 text-3xs font-bold uppercase tracking-eyebrow-soft text-on-ink-muted sm:tracking-eyebrow">
                {label}
              </div>
            </div>
          ))}
        </div>
      )}
      {/* No z-10 here: the Frequency kit pads `section.mk-hero-photo > .z-10` (the content column) by
          140px + 88px, and a z-10 seam matched it too, grew to ~230px and sat over the hero buttons,
          eating every tap (LIVE-3581). Last in source order, it still paints over the photo. */}
      <div aria-hidden="true" className="light-strip pointer-events-none absolute inset-x-0 bottom-0" />
    </section>
  )
}

// ── Shared building blocks for the public marketing pages ─────────────────────
// Editorial treatment: heavy condensed display headings (.font-display from the
// Anton face), accent-colored keywords, italic kickers. Token-only colors.

export function PageHero({
  eyebrow,
  title,
  subtitle,
  pad,
  vis = '',
}: {
  eyebrow?: string
  title: React.ReactNode
  subtitle?: string
  pad?: string
  vis?: string
}) {
  return (
    // `mk-hero` is the rhythm tag, not a padding: it carries no padding of its own and exists
    // so the section BELOW knows it follows a hero (globals.css zeroes that section's top
    // padding, since the hero already ends with room). It rides alongside `pad`, which still
    // owns this hero's own padding.
    <section className={`mk-hero px-6 ${pad ?? 'pt-20 pb-12 sm:pt-32 sm:pb-20'} ${vis}`}>
      <div className="max-w-3xl mx-auto text-center">
        {eyebrow && (
          <p className="eyebrow text-primary-strong mb-5">
            {eyebrow}
          </p>
        )}
        <h1 className={`font-display uppercase text-text ${DISPLAY_TYPE.masthead}`}>
          {title}
        </h1>
        {subtitle && (
          <p className="mt-7 text-lead text-muted leading-relaxed max-w-2xl mx-auto">
            {subtitle}
          </p>
        )}
      </div>
    </section>
  )
}

export function Section({
  children,
  tone = 'surface',
  className = '',
  pad,
  vis = '',
  width = 'prose',
  role,
  root,
}: {
  children: React.ReactNode
  tone?: 'surface' | 'canvas' | 'ink'
  className?: string
  pad?: string
  vis?: string
  /** In a page-editor block: the measure is the block's layout root (ADR-1998). */
  root?: boolean
  /** `'prose'` (default) is the reading measure. `'wide'` is for a section whose content is a
   *  comparison table or a multi-column grid that a 3xl measure squeezes into a sideways scroll. */
  width?: 'prose' | 'wide'
  /** Explicit vertical-rhythm role (DAWN four-role system, globals.css). Usually derived:
   *  `band` (loose — a tone change) for tone 'ink', `beat` (the workhorse) otherwise.
   *  `cont` continues the section above at the same tone (no top padding); `cont-soft` is the
   *  half-gap version of that (two nearly-identical tones stacked); `tight` is a short
   *  statement/banner beat. An explicit `pad` still opts out entirely.
   *
   *  `cont-soft` is a ROLE, not a `pad` string. It was reachable only through the escape hatch
   *  until now, which made a deliberate declaration read as an opt-out at the call site. */
  role?: 'band' | 'beat' | 'cont' | 'cont-soft' | 'tight'
}) {
  const bg =
    tone === 'canvas'
      ? 'bg-marketing-canvas'
      : tone === 'ink'
        ? 'bg-slat text-on-ink'
        : 'bg-surface'
  // Default padding rides the DAWN four-role rhythm (`.mk-band/.mk-beat/.mk-cont/.mk-tight`,
  // globals.css) instead of literal py-*: a tone change (ink) takes the loose band beat, a
  // standard section the workhorse beat, and a section FOLLOWED by another gives up a third
  // of its bottom padding so two stacked sections stop double-paying for the shared gap
  // (DAWN 2026-08-03 final round — a value that read right at the end of a page read as a
  // hole in the middle). An explicit `pad` opts out and pays exactly what it asks for.
  const roleClass = `mk-${role ?? (tone === 'ink' ? 'band' : 'beat')}`
  // THE TONE TAG, and why it rides alongside `pad` rather than inside `roleClass`.
  // `.mk-cream` / `.mk-ink` are what make the same-tone-halving rule in globals.css fire: two
  // beats of the same tone in a row give up half the gap between them, while a tone CHANGE
  // keeps the full beat — which is the thing that makes a tone change read as a change. Both
  // classes shipped with ZERO adopters, so the rule had never fired once and the whole
  // four-role rhythm was running on the uncorrected numbers.
  //
  // `Section` is the majority of marketing call sites, so tagging it is the adoption; tagging
  // only the hand-rolled sections would make the correction fire on some seams and not others,
  // which reads as a bug rather than as no rule at all.
  //
  // It is emitted even when `pad` opts out of the ROLE, because tone is not padding: a section
  // that pays its own py-* is still cream or ink to the section under it. The halving rule's
  // `:where(:not(.mk-cont, .mk-cont-soft, .mk-arc))` guard is what keeps a deliberate
  // declaration winning over this inference, so the two cannot collide.
  const toneClass = tone === 'ink' ? 'mk-ink' : 'mk-cream'
  return (
    <section className={`px-6 ${toneClass} ${pad ?? roleClass} ${bg} ${vis} ${className}`}>
      <div className={`${width === 'wide' ? 'max-w-5xl' : 'max-w-3xl'} mx-auto`} data-el-root={root || undefined}>{children}</div>
    </section>
  )
}

export function SectionHeading({
  eyebrow,
  title,
  kicker,
  tone = 'light',
  align = 'left',
  named = false,
}: {
  eyebrow?: string
  title: React.ReactNode
  kicker?: string
  /** In a page-editor block: eyebrow, title and kicker each move on the section grid (ADR-1998). */
  named?: boolean
  /** `'ink'` for a heading sitting on a dark band (bg-slat / PhotoBeat). */
  tone?: 'light' | 'ink'
  /** DAWN centers a heading that opens a full-width band; the default stays left. */
  align?: 'left' | 'center'
}) {
  const isInk = tone === 'ink'
  const centered = align === 'center'
  return (
    // `mk-section-heading` is a HOOK, not a style: it carries no rules of its own. globals.css
    // uses it to restore this block's closing gap when a page adds its own <p> straight after
    // the heading — see the adjacency rule there. Removing the class silently re-opens that bug.
    <div className={`mk-section-heading mb-9 ${centered ? 'text-center' : ''}`} data-el-group={named || undefined}>
      {eyebrow && (
        <p
          data-el={named ? 'eyebrow' : undefined}
          className={`eyebrow mb-4 ${
            isInk ? 'text-primary' : 'text-primary-strong'
          }`}
        >
          {eyebrow}
        </p>
      )}
      <h2
        data-el={named ? 'title' : undefined}
        className={`font-display uppercase ${DISPLAY_TYPE.section} ${
          isInk ? 'text-on-ink' : 'text-text'
        }`}
      >
        {title}
      </h2>
      {kicker && (
        <p
          data-el={named ? 'kicker' : undefined}
          className={`mt-4 text-body-lg sm:text-lead italic ${isInk ? 'text-on-ink-muted' : 'text-muted'} ${
            centered ? 'mx-auto max-w-2xl' : ''
          }`}
        >
          {kicker}
        </p>
      )}
    </div>
  )
}

// The sub-section heading. SectionHeading is the h2 band that opens a Section; this is the h3 that
// opens ONE BLOCK inside it (a ladder, a comparison table). It exists because three blocks on the
// pricing page had each hand-stacked the same display-h3 + muted kicker pair.
export function BlockHeading({ title, kicker }: { title: React.ReactNode; kicker?: string }) {
  return (
    <div className="mb-5">
      <h3 className="font-display uppercase text-text text-page-title">{title}</h3>
      {kicker && <p className="mt-1 text-body-sm leading-relaxed text-muted">{kicker}</p>}
    </div>
  )
}

// Editorial pull-quote — a centered, oversized display blockquote with an
// uppercase attribution. Wrap accent words in a <span>.
//   ACCENT WORDS take the band: `text-primary` on an INK band, `text-primary-strong` on a
//   LIGHT one. `-strong` is #965C12 in the light states, so on ink it paints brown on
//   near-black; `text-primary` is 2.18-2.86:1 on light, under even the 3:1 large-text floor.
//   `accentize()` in lib/page-editor/fields.tsx applies the same conditional (ADR-929).
// Distinct from Statement (no attribution; this carries a voice).
export function PullQuote({
  children,
  cite,
  tone = 'canvas',
}: {
  children: React.ReactNode
  cite?: string
  tone?: 'surface' | 'canvas' | 'ink'
}) {
  const isInk = tone === 'ink'
  const bg = tone === 'canvas' ? 'bg-marketing-canvas' : isInk ? 'bg-slat' : 'bg-surface'
  return (
    <section className={`${bg} px-6 py-14 sm:py-24`}>
      <figure className="max-w-3xl mx-auto text-center">
        <blockquote
          className={`font-display uppercase ${DISPLAY_TYPE.quote} text-balance ${
            isInk ? 'text-on-ink' : 'text-text'
          }`}
        >
          {children}
        </blockquote>
        {cite && (
          <figcaption
            className={`mt-7 eyebrow ${
              isInk ? 'text-on-ink-subtle' : 'text-subtle'
            }`}
          >
            {cite}
          </figcaption>
        )}
      </figure>
    </section>
  )
}

// Big display stat — RETIRED FROM THIS FILE (2026-08-05), and deliberately not re-exported.
//
// This was the one marketing "variant" that was not a variant. Unlike `Card` and `Button`
// above — which differ from the in-app kit on purpose (editorial scale, the Anton face,
// `shadow-pop`, the warm bands) — the stat exported here was the SAME component as
// `components/ui/stat.tsx` twice: same `<div><p>value</p><p>label</p></div>` anatomy, same
// two tone pairs, same `text-meta font-bold uppercase tracking-eyebrow mt-3` caption. Its
// only real difference was the defect: the numeral was pinned to a literal `text-6xl
// sm:text-7xl` pair, which stops responding the moment a member turns the type scale up,
// while the kit primitive takes the `text-stat` ROLE (--text-stat, scaled by --type-scale).
//
// The three importers (app/page.tsx and the two /discover city hubs) now import `Stat` from
// '@/components/ui/stat' directly. No re-export is left here on purpose: a barrel alias would
// keep two import paths alive for one component, which is how the twin got written in the
// first place. If you reached for a marketing stat and landed on this comment, that is the
// intended outcome — the kit primitive is prop-compatible, `tone="ink"` included.

// The one FAQ disclosure for marketing. Native <details>/<summary> so the
// section stays a Server Component (no client JS), with the ChevronDown rotate
// as the single canonical indicator (retires pricing's `+` and home's copy).
export function Faq({ q, children }: { q: string; children: React.ReactNode }) {
  return (
    // rounded-control (was rounded-2xl, the same 1rem at :root): inside a Space subtree the page theme
    // shapes the FAQ card (ADR-578); everywhere else the token resolves exactly as before.
    <details className="group rounded-card border border-border bg-surface px-6 py-5 lift-1 [&_summary]:list-none">
      {/* THE TEXT STYLING LIVES ON THE SUMMARY, NOT ON THE QUESTION, and that is deliberate.
          The <h3> below takes its weight and leading by INHERITANCE because it cannot take them
          from utilities: app/globals.css styles `h1..h6` unlayered, which beats `@layer utilities`
          outright, so `font-semibold`/`leading-snug` on a heading are silently dropped. See the
          note beside `.heading-as-text` there. */}
      <summary className="flex cursor-pointer items-center justify-between gap-4 text-left select-none text-body-lg font-semibold text-text leading-snug">
        {/* <h3>, not <span>. Ten pages emit FAQPage JSON-LD over this markup, and the questions
            ARE the document's headings — CONTENT-VOICE §8a: "H2s are the literal questions people
            ask". As a span they were invisible to a heading-outline scan, to a screen reader's
            heading rotor, and to the answer engines the FAQPage block exists to feed. h3 because
            every caller renders this list beneath the Section's <h2>, so the outline stays
            contiguous; the retired `Steps` primitive had already settled on the same level.
            `heading-as-text` keeps it LOOKING exactly like the span it replaced: without it the
            global heading rule renders the question at weight 800 / 1.2 with tightened tracking,
            which re-wraps the questions and moved /pricing and /the-quest 46px on mobile. */}
        <h3 className="heading-as-text">{q}</h3>
        <ChevronDown
          className="h-5 w-5 shrink-0 text-subtle transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="mt-4 text-body leading-relaxed text-muted">{children}</div>
    </details>
  )
}

// Stacked FAQ list from a {q, a} array, at the shared vertical rhythm.
export function FaqList({ items, el }: { items: readonly { q: string; a: React.ReactNode }[]; el?: string }) {
  return (
    <div className="space-y-3" data-el={el}>
      {/* Index in the key: an operator's live FAQ can repeat a question word for word, and a
          question-only key then collided (React's duplicate-key warning on the Space page). */}
      {items.map((f, i) => (
        <Faq key={`${i}:${f.q}`} q={f.q}>
          {f.a}
        </Faq>
      ))}
    </div>
  )
}

// The one marketing button. Retires the ~12 hand-rolled `<Link>` CTAs whose
// padding/radius/shadow wobbled page to page. `primary` is the amber action;
// `secondary` is the quiet outline; `ghost` is the inline text link. Renders an
// <a>/<Link> (every marketing CTA is a navigation).
// The Puck block kit's `CtaButton` used to carry its own copy of this look; it is a wrapper over
// `buttonClasses` now, which is why `outline` and the two `*Ink` variants live here.
export type MarketingButtonVariant =
  | 'primary'
  | 'secondary'
  | 'ghost'
  /** The hairline outline the block kit's secondary CTA paints on a light band. */
  | 'outline'
  /** `outline` on an ink band or a photo scrim. */
  | 'outlineInk'
  /** `ghost` on an ink band or a photo scrim. */
  | 'ghostInk'
type ButtonVariant = MarketingButtonVariant
type ButtonSize = 'sm' | 'md' | 'lg'

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'px-5 py-2.5 text-body-sm gap-1.5',
  md: 'px-8 py-3.5 text-body gap-2',
  lg: 'px-10 py-4 text-body-lg gap-2',
}
const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-on-primary hover:bg-primary-hover shadow-pop',
  secondary: 'border border-border bg-surface text-text hover:bg-surface-elevated',
  ghost: 'text-primary-strong hover:underline',
  outline: 'border border-border-strong text-text hover:bg-surface-elevated',
  outlineInk: 'border border-on-ink/30 text-on-ink hover:bg-on-ink/10 hover:border-on-ink/50',
  ghostInk: 'text-on-ink/80 hover:text-on-ink',
}
// `shadow-pop` is the primary's elevation. A primary that sits INSIDE a form card (the subscribe
// form) never carried it, so `flat` drops it rather than the caller fighting it with a className.
const BUTTON_PRIMARY_FLAT = 'bg-primary text-on-primary hover:bg-primary-hover'

/** The button LOOK, without the element. `Button` is always a navigation, but a few marketing
 *  surfaces need the identical chrome on a real `<button>` that fires a server action (the
 *  double-opt-in confirm, the RSVP submit). Those call this instead of re-typing the classes,
 *  which is how the padding/radius drifted the first time.
 *
 *  `rounded-card`, not a radius step: at the DAWN base it IS the 24px `rounded-2xl` this used to
 *  name, and as a ROLE it re-resolves under a Space page theme and a design switch, which is the
 *  shape the block kit's CTA already took (ADR-578). */
export function buttonClasses({
  variant = 'primary',
  size = 'md',
  flat = false,
  className = '',
}: { variant?: ButtonVariant; size?: ButtonSize; flat?: boolean; className?: string } = {}) {
  const paint = flat && variant === 'primary' ? BUTTON_PRIMARY_FLAT : BUTTON_VARIANTS[variant]
  return `inline-flex items-center justify-center rounded-card font-bold transition-colors ${BUTTON_SIZES[size]} ${paint} ${className}`
}

export function Button({
  href,
  children,
  variant = 'primary',
  size = 'md',
  className = '',
}: {
  href: string
  children: React.ReactNode
  variant?: ButtonVariant
  size?: ButtonSize
  className?: string
}) {
  return (
    <Link href={href} className={buttonClasses({ variant, size, className })}>
      {children}
    </Link>
  )
}

// ── The arrow link: the uppercase "read more →" text CTA ──────────────────────────────────────────
// Seven call sites hand-typed this string (ZigZag here, four collection cards, two design blocks) in two
// registers that had drifted apart: `inline` (tight tracking, the card/zigzag link) and `band` (the
// eyebrow's tracking, the design blocks' browse link). Both registers are kept exactly; what changes is
// that each is typed once.
const ARROW_LINK = {
  inline: 'inline-flex items-center gap-1.5 text-body-sm font-bold uppercase tracking-wide hover:underline',
  band: 'inline-flex items-center gap-2 eyebrow hover:underline',
} as const

export function arrowLinkClasses({
  ink = false,
  register = 'inline',
  className = '',
}: { ink?: boolean; register?: keyof typeof ARROW_LINK; className?: string } = {}) {
  // The accent takes the band (ADR-929): `text-primary` on ink, `-strong` on a light one.
  return `${className} ${ARROW_LINK[register]} ${ink ? 'text-primary' : 'text-primary-strong'}`.trim()
}

// ── The outcome panel: one block for every "this worked / this did not" surface ───────────────
// The confirm, RSVP, and double-opt-in landings each hand-stacked the same lockup (a tinted status
// disc, a display heading, a muted line, one CTA) in five places, and they had already drifted in
// icon size, CTA classes, and vertical rhythm. This is that lockup, once.

type OutcomeTone = 'success' | 'danger' | 'primary' | 'neutral'

const OUTCOME_TONES: Record<OutcomeTone, string> = {
  success: 'bg-success-bg text-success',
  danger: 'bg-danger-bg text-danger',
  primary: 'bg-primary-bg text-primary-strong',
  neutral: 'bg-surface-elevated text-subtle',
}

interface OutcomeProps {
  /** Which status disc to draw. Omit `icon` and no disc renders at all (the pre-action state). */
  tone?: OutcomeTone
  /** A lucide icon component. The panel owns its size and stroke so the disc never drifts. */
  icon?: React.ComponentType<{ className?: string; strokeWidth?: number }>
  title: React.ReactNode
  /** `h1` when this IS the page (a confirm landing); `h2` when it replaces a block inside one. */
  as?: 'h1' | 'h2'
  children?: React.ReactNode
  /** The one CTA. A `<Button>`, or a real `<button>` wearing `buttonClasses()`. */
  action?: React.ReactNode
  /** Pass `'status'` when the panel appears in place of a form the visitor just submitted. */
  role?: string
}

/** The panel alone, for a surface that already owns its section (an in-page success state). */
export function OutcomePanel({
  tone = 'neutral',
  icon: Icon,
  title,
  as = 'h1',
  children,
  action,
  role,
}: OutcomeProps) {
  const Heading = as
  return (
    <div role={role} className="text-center">
      {Icon && (
        <div
          aria-hidden
          className={`mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-pill ${OUTCOME_TONES[tone]}`}
        >
          <Icon className="h-7 w-7" strokeWidth={2.5} />
        </div>
      )}
      <Heading
        className={`font-display uppercase text-text ${
          as === 'h1' ? 'text-display-h2' : 'text-display-h3'
        }`}
      >
        {title}
      </Heading>
      {children && <div className="mt-4 text-body-lg leading-relaxed text-muted">{children}</div>}
      {action && <div className="mt-8">{action}</div>}
    </div>
  )
}

/** The whole page: the panel, centered on the standard single-decision measure. */
export function Outcome(props: OutcomeProps) {
  return (
    <section className="px-6 py-24 sm:py-32">
      <div className="mx-auto max-w-md">
        <OutcomePanel {...props} />
      </div>
    </section>
  )
}

/** The Suspense fallback for an Outcome that has to wait on a round-trip (the confirm landings, the
 *  RSVP capture). DIMENSION-MATCHED to the panel above — same section padding, same measure, same
 *  disc, heading, body, and CTA heights — so the streamed result lands without shifting the page
 *  (PAGE-FRAMEWORK §5.4). Lives beside `Outcome` precisely so the two cannot drift apart. */
export function OutcomeSkeleton() {
  return (
    <section className="px-6 py-24 sm:py-32">
      <div className="mx-auto max-w-md animate-pulse text-center" aria-hidden>
        <div className="mx-auto mb-6 h-14 w-14 rounded-pill bg-surface-elevated" />
        <div className="mx-auto h-10 w-4/5 rounded-lg bg-surface-elevated sm:h-12" />
        <div className="mt-4 space-y-2">
          <div className="mx-auto h-5 w-full rounded bg-surface-elevated" />
          <div className="mx-auto h-5 w-3/4 rounded bg-surface-elevated" />
        </div>
        <div className="mx-auto mt-8 h-12 w-48 rounded-card bg-surface-elevated" />
      </div>
    </section>
  )
}

// The one marketing surface card. Soft by default; pass `feature` for a hairline
// box and `elevated` for the pop shadow. Replaces the 6+ bespoke card shapes that
// drifted in padding/radius across the splash + discover pages.
export function Card({
  children,
  tone = 'soft',
  pad = 'p-6',
  className = '',
}: {
  children: React.ReactNode
  tone?: MarketingCardTone
  /**
   * The card's own padding, as a prop rather than a className override — for exactly the reason
   * the `highlight` tone below is a tone.
   *
   * 🔴 It used to be a hardcoded `p-6` inside the template, and three callers tried to override it
   * from `className`. Both land on one element and `className` is a plain join, not `cn`, so the
   * winner was whichever utility Tailwind emitted LAST — i.e. the larger step, every time.
   * `p-8` therefore worked and `p-5` silently did not: the two browse cards in
   * components/discover/cards.tsx asked for p-5 and painted p-6, which is how axe came to report
   * their contents under the selector `.p-5.p-6`. Passing it here removes the race.
   */
  pad?: string
  className?: string
}) {
  return <div className={cardClasses({ tone, pad, className })}>{children}</div>
}

export type MarketingCardTone = 'soft' | 'feature' | 'elevated' | 'highlight'

const CARD_TONES: Record<MarketingCardTone, string> = {
  soft: 'bg-surface-elevated/60',
  feature: 'border border-border bg-surface lift-1',
  elevated: 'border border-border bg-surface shadow-pop',
  // The one CHOSEN card in a set (the featured plan). A tone rather than a className override, so
  // the border width cannot depend on which utility Tailwind happened to emit last.
  highlight: 'border-2 border-primary bg-surface shadow-pop ring-4 ring-primary-bg',
}

/** The card LOOK, without the element — for a surface that has to be an `<article>`, a `<figure>`
 *  or a `<Link>` and still wear the one marketing card. `rounded-card` is the 24px `rounded-2xl`
 *  this used to name at the DAWN base, as a role a design switch can retune. */
export function cardClasses({
  tone = 'soft',
  pad = 'p-6',
  className = '',
}: { tone?: MarketingCardTone; pad?: string; className?: string } = {}) {
  return `rounded-card ${pad} ${CARD_TONES[tone]} ${className}`
}

// ── The plan card shell + its ribbon ──────────────────────────────────────────────────────────────
// The coded /pricing page and the Puck Tiers block (components/page-editor/blocks/dawn.tsx) each drew
// the same plan card: the featured card floats (lift-2, primary border, taller via the negative block
// margin, the ribbon), the rest rest on the page (lift-1). Both read their shell and ribbon from here,
// so the two plan rows cannot drift and a design switch restyles them once. The CONTENT of each card
// stays with its caller, because the two read different models (the live offering vs a block's props).

/** The plan card's outer chrome. Pair it with `relative flex flex-col` on the element. */
export function planCardClasses({ featured, ink = false }: { featured: boolean; ink?: boolean }) {
  const shell = featured
    ? `lift-2 border-2 border-primary p-7 sm:p-8 lg:-my-4 ${
        ink ? 'bg-on-ink/5' : 'bg-surface ring-4 ring-primary-bg'
      }`
    : `lift-1 border p-6 ${ink ? 'border-on-ink/10 bg-on-ink/5' : 'border-border bg-surface'}`
  return `relative flex flex-col rounded-card ${shell}`
}

/** The featured plan's corner ribbon ("Recommended", "Most chosen"). Sits on the card's top edge. */
export function PlanRibbon({ children }: { children: React.ReactNode }) {
  return (
    <span className="absolute -top-3 left-6 rounded-md bg-primary px-2 py-0.5 text-3xs font-black uppercase tracking-wider text-on-primary">
      {children}
    </span>
  )
}

export function Lead({ children, el }: { children: React.ReactNode; el?: string }) {
  return <p data-el={el} className="text-lead text-text/85 leading-relaxed mb-6">{children}</p>
}

// `Steps` — numbered how-it-works steps, big display numerals — was RETIRED with the coded home
// splash when `/` went template-only (Lift 5c, ADR-1068). Its comment said "used on the home +
// how-it-works"; /how-it-works became a redirect stub long ago, so the splash was its last caller
// and it had none left. `git log -p` on this file is the only remaining copy. The block that draws
// numbered steps today is `BuildTimeline` (components/page-editor/blocks/dawn.tsx) — put new
// ordered-step structure THERE, not back here.


export function Body({ children, el }: { children: React.ReactNode; el?: string }) {
  return <p data-el={el} className="text-body-lg text-muted leading-relaxed mb-6">{children}</p>
}

// Big full-width typographic interstitial. Wrap accent words in a <span> inside children.
// This one takes BOTH bands (`tone="ink"` vs `"canvas"`), so the rule below is not optional.
//   ACCENT WORDS take the band: `text-primary` on an INK band, `text-primary-strong` on a
//   LIGHT one. `-strong` is #965C12 in the light states, so on ink it paints brown on
//   near-black; `text-primary` is 2.18-2.86:1 on light, under even the 3:1 large-text floor.
//   `accentize()` in lib/page-editor/fields.tsx applies the same conditional (ADR-929).
export function Statement({
  children,
  tone = 'canvas',
  pad,
  vis = '',
  el,
}: {
  children: React.ReactNode
  tone?: 'surface' | 'canvas' | 'ink'
  pad?: string
  vis?: string
  /** In a page-editor block: the statement's element name, and the section becomes the block's layout root (ADR-1998). */
  el?: string
}) {
  const isInk = tone === 'ink'
  const bg = tone === 'canvas' ? 'bg-marketing-canvas' : isInk ? 'bg-slat' : 'bg-surface'
  // A Statement IS the four-role system's `tight` beat — "a statement or a banner: short, so it
  // does not need the full beat" is the role's own definition in globals.css. It had been paying
  // `py-14 sm:py-24` by hand, which is the same shape as the token but frozen at two breakpoints
  // instead of fluid, and invisible to the double-count correction that discounts a section
  // followed by another. The tone tag comes with it for the same reason it does on `Section`.
  return (
    <section className={`${bg} ${isInk ? 'mk-ink' : 'mk-cream'} px-6 ${pad ?? 'mk-tight'} ${vis}`} data-el-root={el ? true : undefined}>
      <p
        data-el={el}
        className={`font-display uppercase max-w-3xl mx-auto text-center ${
          isInk ? 'text-on-ink' : 'text-text'
        } ${DISPLAY_TYPE.statement}`}
      >
        {children}
      </p>
    </section>
  )
}

// ── PhotoBeat — a full-bleed photograph carrying one sentence (DAWN) ──────────
// The rhythm alternative to the slat Statement: same job in the page's heartbeat,
// but the picture is the argument. Ink scrim + light-strip seams top and bottom so
// it reads as one printed thing against the cream around it. Accent a phrase in `line` with
// <span className="text-primary"> -- correct here and ONLY here, because PhotoBeat is always
// an ink scrim. On a light band the same span needs `text-primary-strong`; see PullQuote above.
export function PhotoBeat({
  image,
  alt = '',
  eyebrow,
  line,
  note,
  focal = 'object-center',
  named = false,
}: {
  image: string
  alt?: string
  eyebrow?: string
  line: React.ReactNode
  note?: React.ReactNode
  focal?: string
  /** In a page-editor block: the band is the layout root and the photo and each line move on its grid (ADR-1998). */
  named?: boolean
}) {
  const el = (name: string) => (named ? name : undefined)
  return (
    <section className="mk-band relative grid min-h-[58vh] place-items-center overflow-hidden" data-el-root={named || undefined}>
      <Image src={image} alt={alt} fill sizes="100vw" className={`object-cover ${focal}`} data-el={el('image')} />
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, color-mix(in srgb, var(--color-ink) 82%, transparent), color-mix(in srgb, var(--color-ink) 58%, transparent) 45%, color-mix(in srgb, var(--color-ink) 86%, transparent))',
        }}
      />
      <div className="relative z-10 mx-auto max-w-4xl text-center" data-el-group={named || undefined}>
        {eyebrow && (
          <p data-el={el('eyebrow')} className="eyebrow text-primary">{eyebrow}</p>
        )}
        <p data-el={el('line')} className={`mt-4 font-display uppercase text-on-ink text-balance ${DISPLAY_TYPE.beat}`}>
          {line}
        </p>
        {note && (
          <p data-el={el('note')} className="mx-auto mt-5 max-w-2xl text-body-lg leading-relaxed text-on-ink-muted">{note}</p>
        )}
      </div>
      <div aria-hidden="true" className="light-strip absolute inset-x-0 top-0 z-10" />
      <div aria-hidden="true" className="light-strip absolute inset-x-0 bottom-0 z-10" />
    </section>
  )
}

// ── PhotoTrio — three framed photographs with a caption each (DAWN) ───────────
// The figure row. lift-1, because a figure rests on the page rather than floating
// off it; children reveal in sequence via the positional `.stagger` delays.
export function PhotoTrio({
  items,
  named = false,
}: {
  items: readonly { img: string; alt?: string; title: string; caption: string }[]
  /** In a page-editor block: each figure moves on the section grid as items.N (ADR-1998). */
  named?: boolean
}) {
  return (
    <div className="stagger mt-10 grid gap-5 sm:grid-cols-3" data-el-group={named || undefined}>
      {items.map((item, i) => (
        <Reveal
          as="figure"
          key={item.title}
          el={named ? `items.${i}` : undefined}
          className={cardClasses({ tone: 'feature', pad: '', className: 'overflow-hidden' })}
        >
          <SiteImage
            src={item.img}
            alt={item.alt ?? ''}
            aspect="4/3"
            sizes="(min-width: 640px) 22rem, 100vw"
          />
          <figcaption className="p-5">
            <h3 className="text-body font-bold text-text">{item.title}</h3>
            <p className="mt-1.5 text-body-sm leading-relaxed text-muted">{item.caption}</p>
          </figcaption>
        </Reveal>
      ))}
    </div>
  )
}

// Alternating image / text row. `reverse` flips the image to the right.
// imgAspect 'natural' shows the whole photo uncropped (good for group shots).
export function ZigZag({
  img,
  alt,
  eyebrow,
  title,
  kicker,
  children,
  cta,
  reverse = false,
  tone = 'surface',
  imgAspect = 'landscape',
  imgPosition = 'center',
  pad,
  vis = '',
  named = false,
}: {
  img: string
  alt: string
  eyebrow?: string
  title: React.ReactNode
  kicker?: string
  children: React.ReactNode
  cta?: { label: string; href: string }
  reverse?: boolean
  tone?: 'surface' | 'canvas' | 'ink'
  imgAspect?: 'square' | 'portrait' | 'landscape' | 'natural'
  imgPosition?: 'top' | 'center' | 'bottom' | 'left' | 'right'
  pad?: string
  vis?: string
  /** In a page-editor block: the grid is the layout root and its parts carry their field names (ADR-1998). */
  named?: boolean
}) {
  const isInk = tone === 'ink'
  const bg = tone === 'canvas' ? 'bg-marketing-canvas' : isInk ? 'bg-slat' : 'bg-surface'
  const el = (name: string) => (named ? name : undefined)
  const cssAspect =
    imgAspect === 'portrait'
      ? '4/5'
      : imgAspect === 'square'
        ? '1/1'
        : imgAspect === 'natural'
          ? undefined
          : '4/3'
  const objectPos =
    imgPosition === 'top'
      ? 'object-top'
      : imgPosition === 'bottom'
        ? 'object-bottom'
        : imgPosition === 'left'
          ? 'object-left'
          : imgPosition === 'right'
            ? 'object-right'
            : 'object-center'
  // Tall (portrait/square) images get capped width so they don't tower over the
  // text column and leave a big empty gap below the section.
  const wrapMax = imgAspect === 'portrait' || imgAspect === 'square' ? 'max-w-sm mx-auto' : ''
  return (
    <section className={`${bg} px-6 ${pad ?? 'py-20 sm:py-24'} ${vis}`}>
      <div className="max-w-5xl mx-auto grid md:grid-cols-2 gap-10 md:gap-16 items-center" data-el-root={named || undefined}>
        <div
          data-el={el('image')}
          className={`w-full ${wrapMax} rounded-card overflow-hidden border ${
            isInk ? 'border-ink-border shadow-pop' : 'border-border lift-1'
          } ${reverse ? 'md:order-last' : ''}`}
        >
          <SiteImage
            src={img}
            alt={alt}
            aspect={cssAspect}
            focal={objectPos}
            sizes="(min-width: 768px) 40rem, 100vw"
          />
        </div>
        <div className="max-w-prose" data-el-group={named || undefined}>
          {eyebrow && (
            <p
              data-el={el('eyebrow')}
              className={`eyebrow mb-4 ${
                isInk ? 'text-primary' : 'text-primary-strong'
              }`}
            >
              {eyebrow}
            </p>
          )}
          <h2
            data-el={el('title')}
            className={`font-display uppercase text-display-h2 ${
              isInk ? 'text-on-ink' : 'text-text'
            }`}
          >
            {title}
          </h2>
          {kicker && (
            <p
              data-el={el('kicker')}
              className={`mt-3 mb-6 text-lead italic ${isInk ? 'text-on-ink-muted' : 'text-muted'}`}
            >
              {kicker}
            </p>
          )}
          <div
            data-el={el('body')}
            className={`text-body-lg leading-relaxed space-y-4 ${kicker ? '' : 'mt-6'} ${
              isInk ? 'text-on-ink-muted' : 'text-muted'
            }`}
          >
            {children}
          </div>
          {cta && (
            <Link
              data-el={el('ctaLabel')}
              href={safeHref(cta.href) ?? '#'}
              className={arrowLinkClasses({ ink: isInk, className: 'mt-6' })}
            >
              {cta.label} <ArrowRight className="w-4 h-4" />
            </Link>
          )}
        </div>
      </div>
    </section>
  )
}

// Pure-CSS marquee strip (see .animate-marquee in globals.css). Items duplicated
// once so the -50% translate loops seamlessly.
export function Marquee({ items, el }: { items: string[]; el?: string }) {
  const row = [...items, ...items]
  return (
    <div className="overflow-hidden border-y border-on-ink/10 py-5 select-none" data-el={el}>
      <div className="flex w-max animate-marquee items-center whitespace-nowrap">
        {row.map((t, i) => (
          <span key={i} className="flex items-center font-display uppercase text-stat-sm text-on-ink/15">
            <span className="px-7">{t}</span>
            <span className="text-primary text-lead">&bull;</span>
          </span>
        ))}
      </div>
    </div>
  )
}

// Cross-link at the foot of the story pages. LIVE-254: The Quest is not a third
// peer of The Lab and The Community. The two story pages sit as a pair; The Quest
// rides underneath as the side thing we all do together. Place near the bottom of
// each of those pages, above the BetaCTA. Token-only; Server Component.
// `key` is the block's stored `current` value (an identifier in published documents, so it keeps the
// old path); `href` is where the link lands now (/the-lab merged into /vision, 2026-10-14).
const STORY_PAGES = [
  { n: '1', label: 'The Lab', key: '/the-lab', href: LAB_HREF, tag: 'The place' },
  { n: '2', label: 'The Community', key: '/the-community', href: '/the-community', tag: 'The people' },
] as const

export function PillarNav({
  current,
  tone = 'canvas',
  named = false,
}: {
  current: '/the-lab' | '/the-community' | '/the-quest'
  tone?: 'surface' | 'canvas' | 'ink'
  /** In a page-editor block: the label, the page cards and the Quest line each move on the section grid (ADR-1998). */
  named?: boolean
}) {
  const isInk = tone === 'ink'
  const bg = tone === 'canvas' ? 'bg-marketing-canvas' : isInk ? 'bg-slat' : 'bg-surface'
  const questHere = current === '/the-quest'
  return (
    <section className={`${bg} px-6 py-16 sm:py-20`}>
      <div className="max-w-5xl mx-auto" data-el-root={named || undefined}>
        <p
          data-el={named ? 'eyebrow' : undefined}
          className={`text-center eyebrow mb-8 ${
            isInk ? 'text-primary' : 'text-primary-strong'
          }`}
        >
          Keep reading
        </p>
        <ol className="grid gap-4 sm:grid-cols-2" data-el={named ? 'pages' : undefined}>
          {STORY_PAGES.map((p) => {
            const active = p.key === current
            return (
              <li key={p.key}>
                {active ? (
                  <div
                    aria-current="page"
                    className={`block h-full rounded-3xl border px-6 py-6 ${
                      isInk
                        ? 'border-primary bg-primary/10'
                        : 'border-primary bg-primary-bg/50'
                    }`}
                  >
                    <PillarFace n={p.n} label={p.label} tag={p.tag} active isInk={isInk} />
                  </div>
                ) : (
                  <Link
                    href={p.href}
                    className={`block h-full rounded-3xl border px-6 py-6 transition-colors ${
                      isInk
                        ? 'border-ink-border hover:border-primary'
                        : 'border-border hover:border-border-strong'
                    }`}
                  >
                    <PillarFace n={p.n} label={p.label} tag={p.tag} isInk={isInk} />
                  </Link>
                )}
              </li>
            )
          })}
        </ol>
        <p
          data-el={named ? 'note' : undefined}
          className={`mt-8 text-center text-meta ${
            isInk ? 'text-on-ink-subtle' : 'text-subtle'
          }`}
        >
          {questHere ? (
            <span aria-current="page">The Quest is the light game everyone plays alongside their Circle.</span>
          ) : (
            <>
              The Quest is the light game everyone plays alongside their Circle.{' '}
              <Link
                href={QUEST_HREF}
                className={isInk ? 'text-primary underline underline-offset-2' : 'text-primary-strong underline underline-offset-2'}
              >
                How it works
              </Link>
            </>
          )}
        </p>
      </div>
    </section>
  )
}

function PillarFace({
  n,
  label,
  tag,
  active = false,
  isInk = false,
}: {
  n: string
  label: string
  tag: string
  active?: boolean
  isInk?: boolean
}) {
  const accent = isInk ? 'text-primary' : 'text-primary-strong'
  const head = active ? accent : isInk ? 'text-on-ink' : 'text-text'
  const sub = isInk ? 'text-on-ink-subtle' : 'text-subtle'
  return (
    <div className="flex items-baseline gap-3">
      <span className={`font-display text-stat-md leading-none ${active ? accent : isInk ? 'text-ink-border' : 'text-border-strong'}`}>
        {n}
      </span>
      <div>
        <p className={`font-display uppercase text-page-title leading-none ${head}`}>{label}</p>
        <p className={`mt-1.5 eyebrow ${active ? accent : sub}`}>
          {active ? 'You are here' : tag}
        </p>
      </div>
    </div>
  )
}

export function BetaCTA({
  heading,
  body,
  pad,
  vis = '',
}: {
  heading: React.ReactNode
  body?: string
  pad?: string
  vis?: string
}) {
  return (
    // `mk-band` + `mk-ink`: the close is a tone change, which is the band role's definition, and
    // every marketing page ends here — so this is the single highest-leverage row of the rhythm.
    // The hand-rolled `py-24 sm:py-28` was within a few px of the token at both breakpoints but
    // could not participate in the double-count correction or the same-tone halving above it.
    <section className={`relative bg-slat mk-ink px-6 ${pad ?? 'mk-band'} text-center overflow-hidden ${vis}`}>
      {/* Warm LED seam at the top edge + amber glow behind the CTA. */}
      <div className="light-strip absolute inset-x-0 top-0" />
      <div className="amber-glow absolute inset-0 pointer-events-none" />
      <div className="relative max-w-2xl mx-auto">
        <h2 className="font-display uppercase text-on-ink text-display-h2 mb-6">{heading}</h2>
        {body && <p className="text-lead text-on-ink-muted mb-9 leading-relaxed">{body}</p>}
        <Button href={BETA_CTA_HREF} size="lg">
          {BETA_CTA_LABEL} <ArrowRight className="w-5 h-5" />
        </Button>
      </div>
    </section>
  )
}
