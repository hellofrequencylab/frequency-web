'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, ChevronDown, Loader2, PanelTop, Sparkles, Type } from 'lucide-react'
import { cn } from '@/lib/utils'
import { isError, type ActionResult } from '@/lib/action-result'
import { SectionHeader } from '@/components/ui/section-header'
import { Input, Textarea, Label, labelClasses } from '@/components/ui/field'
import { Checkbox } from '@/components/ui/checkbox'
import { choiceTileClasses } from '@/components/ui/choice-tile'
import { ImageUpload } from '@/components/ui/image-upload'
import { HeaderImageField } from '@/components/ui/header-image-field'
import { DEFAULT_OBJECT_POSITION } from '@/lib/images/focal-point'
import { AccentPicker } from '@/components/spaces/space-form'
import { updateSpaceProfile } from '@/lib/spaces/profile-settings'
import { SPACE_THEMES, type SpaceThemeId } from '@/lib/theme/space-themes'
import { SITE_LOOK_OPTIONS, THEME_LOOK, themesForSpace, siteLook, type SiteLookKey, type SiteStyle } from '@/lib/theme/site-style'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { DEFAULT_SPACE_LOOK, SPACE_LOOKS, THEME_SPACE_LOOK, spaceLookRegister, type SpaceLookId } from '@/lib/theme/space-looks'
import { suggestTaglineAction } from '@/app/(main)/spaces/copilot-actions'
import type { CoverScrim, LogoBackdrop } from '@/app/(main)/spaces/[slug]/manage/layout/preferences'
import {
  setSpaceImages,
  uploadSpaceImage,
  setSpaceCoverScrim,
  setSpaceLogoBackdrop,
  setSpaceCoverFocus,
  setSpaceAccent,
  setSpaceHeaderCta,
  setSpaceHeroLook,
} from '@/app/(main)/spaces/[slug]/manage/layout/actions'
import {
  HEADER_CTA_FUNCTIONS,
  headerCtaFunctionLabel,
  isValidCtaUrl,
  type HeaderCtaFunction,
  type HeaderCtaPreference,
} from '@/lib/spaces/header-cta'
import { heroAspect, type HeroHeight, type HeroButtonOrientation } from '@/lib/spaces/hero-config'
import { COVER_HEIGHT_OPTIONS, COVER_HEIGHT_DEFAULT } from '@/lib/layout/cover-height'

// The hero LOOK controls that moved into Identity & Branding (item 5): Short/Standard/Tall height + the
// button orientation. Compact segmented buttons, matching Cover style / Page style. Each saves the moment
// it is picked (no Save button). Height options come from the ONE shared cover ladder (Space + Event share
// it), so there is no third copy to drift.
const HERO_HEIGHTS: { value: HeroHeight; label: string }[] = [...COVER_HEIGHT_OPTIONS]
const HERO_BUTTONS: { value: HeroButtonOrientation; label: string }[] = [
  { value: 'row', label: 'In a row' },
  { value: 'stacked', label: 'Stacked' },
]

// THE IDENTITY & BRANDING FORM (Space rail Section 1 — the standardized rail, ADR-535). The ONE place an
// operator sets everything that shows in the header HERO: brand name, tagline, header (cover) image, logo /
// profile image, the Hero cover style, and the brand accent. The name + tagline save on BLUR; the images,
// cover, and accent each save the moment they resolve — so there is no Save button. Copy runs CONTENT-VOICE:
// plain, no em dashes.

// The two Hero cover-scrim treatments (a Space profile is always Hero, ADR-526). Compact buttons.
// The two logo backdrops. Copy runs CONTENT-VOICE: say what the reader will see, never narrate their
// feelings, no em dashes. "Transparent logo" is the words an operator uses for the file they exported;
// the code calls it 'none' because what it removes is the plate, not the logo.
const LOGO_BACKDROPS: { value: LogoBackdrop; label: string; tagline: string }[] = [
  { value: 'plate', label: 'On a card', tagline: 'Your logo sits on a white card. Safe on any photo.' },
  { value: 'none', label: 'No card', tagline: 'Your logo sits straight on the photo. Best for a transparent PNG or WEBP.' },
]

const COVER_SCRIMS: { value: CoverScrim; label: string; tagline: string }[] = [
  { value: 'none', label: 'None', tagline: 'A clean photo with no overlay.' },
  { value: 'shade', label: 'Shade', tagline: 'A soft dark fade so your name stays readable on any photo.' },
  { value: 'blend', label: 'Blend', tagline: 'The photo melts into the page. Best with a calm image.' },
]

export function SpaceBrandingForm({
  spaceId,
  slug,
  brandName: initialBrandName,
  tagline: initialTagline,
  coverImageUrl = null,
  brandLogoUrl = null,
  coverScrim,
  logoBackdrop = 'plate',
  coverFocus = DEFAULT_OBJECT_POSITION,
  accent,
  headerCta = null,
  defaultCtaLabel,
  pageTheme,
  siteStyle,
  spaceLook = null,
  themeLook = DEFAULT_SPACE_LOOK,
  heroHeight = COVER_HEIGHT_DEFAULT,
  heroButtonOrientation = 'row',
  readOnly = false,
}: {
  spaceId: string
  slug: string
  brandName: string
  tagline: string
  coverImageUrl?: string | null
  brandLogoUrl?: string | null
  coverScrim: CoverScrim
  /** Whether the brand logo chip keeps its white plate. Defaults to 'plate' (today's look). */
  logoBackdrop?: LogoBackdrop
  /** The saved hero cover FOCAL POINT (CSS object-position "x% y%"). Defaults to centered. */
  coverFocus?: string
  accent: string
  headerCta?: HeaderCtaPreference | null
  defaultCtaLabel: string
  /** The current Space PAGE STYLE (ADR-578) — the selected one of the six TYPOGRAPHY themes. A theme no
   *  longer carries shape: every Space renders one radius (2026-09-01, see globals.css). */
  pageTheme: SpaceThemeId
  /** The site style (ADR-1726): theme, sync and the Space page's own fonts. */
  siteStyle?: SiteStyle
  /** The Space page look the owner picked (ADR-2019), or null when the page follows its theme's. */
  spaceLook?: SpaceLookId | null
  /** The look the Space's saved theme maps to (server-resolved, so a Theme Kit pick counts too). */
  themeLook?: SpaceLookId
  /** The hero cover height + button orientation (item 5, edited here now, not in the page builder). */
  heroHeight?: HeroHeight
  heroButtonOrientation?: HeroButtonOrientation
  readOnly?: boolean
}) {
  const headerStyleRef = useRef<HTMLDetailsElement>(null)
  // A deep link into the folded editor must reveal its controls, including on same-page navigation.
  // Keep the normal fold and manual collapse unchanged; opening this UI never writes preferences.
  useEffect(() => {
    const revealHeaderButton = () => {
      if (window.location.hash !== '#branding-cta-label') return
      const details = headerStyleRef.current
      if (!details) return
      details.open = true
      const target = details.querySelector<HTMLElement>('#branding-cta-label')
      target?.focus({ preventScroll: true })
      target?.scrollIntoView({ block: 'start' })
    }
    revealHeaderButton()
    window.addEventListener('hashchange', revealHeaderButton)
    return () => window.removeEventListener('hashchange', revealHeaderButton)
  }, [slug])

  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const [coverUrl, setCoverUrl] = useState<string | null>(coverImageUrl)
  const [logoUrl, setLogoUrl] = useState<string | null>(brandLogoUrl)

  // HEADER FOCUS — where the cover sits in its cropped hero window (a CSS object-position). The SAME control
  // the admin event rail uses (ImageFocalPicker): the marker moves live while a drag DEBOUNCES the write, so a
  // drag does not fire a save per pixel. This is a reposition only; it never changes the header's height.
  const [focus, setFocus] = useState(coverFocus)
  const [, startFocus] = useTransition()
  const focusTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  function onFocusChange(next: string) {
    setFocus(next)
    if (focusTimer.current) clearTimeout(focusTimer.current)
    focusTimer.current = setTimeout(() => {
      startFocus(async () => {
        const res = await setSpaceCoverFocus(slug, next)
        if (res && isError(res)) setError(res.error)
      })
    }, 400)
  }

  // Name + tagline: local state, saved on BLUR (only when the value actually changed) via the profile
  // columns. Keeps the section button-free — every control here persists on its own.
  const [brandName, setBrandName] = useState(initialBrandName)
  const [tagline, setTagline] = useState(initialTagline)
  const saveField = (patch: { brandName?: string | null; tagline?: string | null }) =>
    run(() => updateSpaceProfile(spaceId, patch))

  // Coaching stays separate from the authored tagline and never triggers its blur-save path.
  const [taglineCoaching, setTaglineCoaching] = useState<string | null>(null)
  const [taglineBusy, startTagline] = useTransition()
  function suggestTagline() {
    setError(null)
    startTagline(async () => {
      const result = await suggestTaglineAction(spaceId, tagline)
      if (isError(result)) {
        setError(result.error)
        return
      }
      setTaglineCoaching(result.data)
    })
  }

  // Track the cover scrim OPTIMISTICALLY: the buttons key off local state, not the server prop (which only
  // updates on router.refresh()). Without this, after picking one scrim the other button stayed "active +
  // disabled" until a reload, so you could not switch back (bug 2). Reflect an external prop change back in
  // with React's render-time adjust-on-prop-change pattern (no effect).
  const [scrim, setScrim] = useState<CoverScrim>(coverScrim)
  // Same optimistic pattern, same reason as the scrim above: the buttons key off local state so the
  // picked one goes active immediately instead of waiting on router.refresh().
  const [backdrop, setBackdrop] = useState<LogoBackdrop>(logoBackdrop)
  const [seenScrim, setSeenScrim] = useState<CoverScrim>(coverScrim)
  if (coverScrim !== seenScrim) {
    setSeenScrim(coverScrim)
    setScrim(coverScrim)
  }

  // PAGE STYLE (ADR-578): the one of six TYPOGRAPHY themes the page renders in. Optimistic like the
  // cover scrim — flip the active card now, persist to preferences.theme via updateSpaceProfile, and reflect
  // an external prop change back in with the render-time adjust-on-prop-change pattern (no effect).
  const [theme, setTheme] = useState<SpaceThemeId>(pageTheme)
  const [seenTheme, setSeenTheme] = useState<SpaceThemeId>(pageTheme)
  if (pageTheme !== seenTheme) {
    setSeenTheme(pageTheme)
    setTheme(pageTheme)
  }
  const initialStyle: SiteStyle = siteStyle ?? { theme: pageTheme === 'menswork' ? 'bold' : 'frequency', fonts: pageTheme, synced: true, spaceFonts: pageTheme, look: { corners: null, spacing: null, header: null, footer: null } }
  const [style, setStyle] = useState<SiteStyle>(initialStyle)
  const [seenStyle, setSeenStyle] = useState<SiteStyle | undefined>(siteStyle)
  if (siteStyle !== seenStyle) {
    setSeenStyle(siteStyle)
    setStyle(initialStyle)
  }

  // SPACE PAGE LOOK (ADR-2019): one of four looks, optimistic like the rest. Null follows the theme, and a
  // theme switch here moves the matched look with it.
  const [look, setLook] = useState<SpaceLookId | null>(spaceLook)
  const [seenLook, setSeenLook] = useState<SpaceLookId | null>(spaceLook)
  if (spaceLook !== seenLook) {
    setSeenLook(spaceLook)
    setLook(spaceLook)
  }
  const matchedLook: SpaceLookId = style.theme === initialStyle.theme ? themeLook : THEME_SPACE_LOOK[style.theme]

  // HERO LOOK (item 5) — height + button orientation, moved here from the page builder. Optimistic, each
  // saves the moment it is picked via setSpaceHeroLook (which never touches the header CTA).
  const [hHeight, setHHeight] = useState<HeroHeight>(heroHeight)
  const [seenHHeight, setSeenHHeight] = useState<HeroHeight>(heroHeight)
  if (heroHeight !== seenHHeight) {
    setSeenHHeight(heroHeight)
    setHHeight(heroHeight)
  }
  const [hButtons, setHButtons] = useState<HeroButtonOrientation>(heroButtonOrientation)
  const [seenHButtons, setSeenHButtons] = useState<HeroButtonOrientation>(heroButtonOrientation)
  if (heroButtonOrientation !== seenHButtons) {
    setSeenHButtons(heroButtonOrientation)
    setHButtons(heroButtonOrientation)
  }

  // HEADER BUTTON — the one dominant CTA on the profile hero. Three modes: 'default' (the per-type label +
  // the /book surface), 'function' (an in-house surface with an optional custom label), or 'custom' (the
  // owner's own URL + label). Local state so the picker is instant; it saves on the Save button (multiple
  // fields, unlike the auto-save single controls above).
  const [ctaMode, setCtaMode] = useState<'default' | 'function' | 'custom'>(
    headerCta?.kind === 'custom' ? 'custom' : headerCta?.kind === 'function' ? 'function' : 'default',
  )
  const [ctaFunction, setCtaFunction] = useState<HeaderCtaFunction>(
    headerCta?.kind === 'function' ? headerCta.function : 'book',
  )
  const [ctaFunctionLabel, setCtaFunctionLabel] = useState(
    headerCta?.kind === 'function' ? (headerCta.label ?? '') : '',
  )
  const [ctaUrl, setCtaUrl] = useState(headerCta?.kind === 'custom' ? headerCta.url : '')
  const [ctaCustomLabel, setCtaCustomLabel] = useState(headerCta?.kind === 'custom' ? headerCta.label : '')

  // Build the preference the current picker state represents (null = default = clear the override).
  function ctaPreference(): HeaderCtaPreference | null {
    if (ctaMode === 'function') {
      const label = ctaFunctionLabel.trim()
      return { kind: 'function', function: ctaFunction, ...(label ? { label } : {}) }
    }
    if (ctaMode === 'custom') {
      return { kind: 'custom', url: ctaUrl.trim(), label: ctaCustomLabel.trim() }
    }
    return null
  }

  const ctaCustomInvalid =
    ctaMode === 'custom' && (!ctaCustomLabel.trim() || !isValidCtaUrl(ctaUrl.trim()))

  // Item 1: the header button AUTOSAVES like every other control — no Save button. Pass an explicit
  // preference when a pick changes state (avoids the stale-closure trap of reading just-set state); a
  // blur on the label/url fields saves the current state (an incomplete custom link is skipped).
  function saveCtaPref(pref: HeaderCtaPreference | null) {
    run(() => setSpaceHeaderCta(slug, pref))
  }
  function saveCurrentCta() {
    if (ctaMode === 'custom' && ctaCustomInvalid) return
    saveCtaPref(ctaPreference())
  }

  function run<T = void>(fn: () => Promise<ActionResult<T>>) {
    setError(null)
    start(async () => {
      const result = await fn()
      if (result && isError(result)) {
        setError(result.error)
        return
      }
      router.refresh()
    })
  }

  return (
    <div className="space-y-8 rounded-card border border-border bg-surface p-5 lift-1 sm:p-6">
      {error && (
        <p className="rounded-card border border-danger bg-danger-bg px-3 py-2 text-body-sm font-medium text-danger">
          {error}
        </p>
      )}

      {/* NAME + TAGLINE — the words that sit ON the hero. Saved on blur. */}
      <section className="space-y-4">
        <SectionHeader title="Name" />
        <div>
          <Label htmlFor="brand-name" className="mb-1 block font-semibold">Brand name</Label>
          <Input
            id="brand-name"
            value={brandName}
            maxLength={200}
            disabled={readOnly}
            placeholder="River Yoga"
            onChange={(e) => setBrandName(e.target.value)}
            onBlur={() => {
              if (brandName.trim() !== initialBrandName.trim()) saveField({ brandName: brandName.trim() || null })
            }}
          />
        </div>
        <div>
          <Label htmlFor="tagline" className="mb-1 block font-semibold">Tagline</Label>
          <Textarea
            id="tagline"
            rows={2}
            value={tagline}
            maxLength={200}
            disabled={readOnly}
            placeholder="Slow, breath-led yoga by the river."
            onChange={(e) => setTagline(e.target.value)}
            onBlur={() => {
              if (tagline.trim() !== initialTagline.trim()) saveField({ tagline: tagline.trim() || null })
            }}
          />
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
            <p className="text-meta text-subtle">One plain line that says what you do.</p>
            <button
              type="button"
              onClick={suggestTagline}
              disabled={readOnly || taglineBusy}
              className="inline-flex items-center gap-1 text-meta font-semibold text-primary-strong transition-colors hover:text-primary disabled:opacity-50"
            >
              {taglineBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Sparkles className="h-3.5 w-3.5" aria-hidden />}
              Coach me with Vera
            </button>
          </div>
          {taglineCoaching && <p role="status" className="mt-2 whitespace-pre-wrap text-body-sm text-muted">{taglineCoaching}</p>}
          <p className="mt-1 text-meta text-subtle">
            Vera asks questions to help you write your own line. Your tagline stays as you wrote it.
          </p>
        </div>
      </section>

      {/* IMAGES — the header banner as ONE control (upload + reposition, previewed at the hero's set
          height RATIO) + the profile image with the header-height picker BESIDE it (item 4). */}
      <section className="space-y-4">
        <SectionHeader title="Pictures" />
        <HeaderImageField
          value={coverUrl}
          aspect={heroAspect(hHeight)}
          focus={focus}
          onFocusChange={onFocusChange}
          disabled={readOnly}
          scopeKey={spaceId}
          hint="Wide banner across the top of your page. About 1600 by 500."
          onChange={(v) => {
            setCoverUrl(v)
          }}
          onChangeAsset={(img) => {
            setCoverUrl(img.url)
            run(() => setSpaceImages(slug, { coverImageUrl: img.url, coverImageAssetId: img.assetId }))
          }}
        />
        {/* The profile image on the left, the header HEIGHT picker beside it: the control that sizes the
            header banner sits with the pictures it governs (restored + relocated, item 4). */}
        <div className="flex flex-wrap items-start gap-4">
          <div className="w-[11rem] shrink-0">
            <ImageUpload
              value={logoUrl}
              onChange={(v) => {
                setLogoUrl(v)
              }}
              onChangeAsset={(img) => {
                setLogoUrl(img.url)
                run(() => setSpaceImages(slug, { brandLogoUrl: img.url, brandLogoAssetId: img.assetId }))
              }}
              label="Logo or Profile Image"
              hint="Your profile image. Opens the Loom to pick a photo or an icon, or upload your own. A square reads best."
              folder="space-logos"
              disabled={readOnly}
              scopeKey={spaceId}
              kinds={['image', 'icon']}
              noUrlPaste
              uploadFn={(file) => {
                const fd = new FormData()
                fd.append('file', file)
                return uploadSpaceImage(slug, 'logo', fd)
              }}
            />
            {/* Logo backdrop — sits with the logo it governs, not down in the cover controls, because
                the question it answers ("does my transparent export get a white card?") is one the
                operator asks the moment they upload the file. */}
            <div className="mt-3 space-y-2">
              <p className={cn(labelClasses, 'block font-semibold')} id="branding-backdrop-label">Logo backdrop</p>
              <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby="branding-backdrop-label">
                {LOGO_BACKDROPS.map((b) => {
                  const active = backdrop === b.value
                  return (
                    <button
                      key={b.value}
                      type="button"
                      disabled={readOnly || pending || active}
                      onClick={() => {
                        setBackdrop(b.value) // optimistic, matching the scrim buttons below
                        run(() => setSpaceLogoBackdrop(slug, b.value))
                      }}
                      aria-pressed={active}
                      title={b.tagline}
                      className={choiceTileClasses(active, cn('rounded-control px-3 py-2 text-body-sm font-semibold disabled:cursor-default disabled:opacity-100', active ? 'text-text' : 'text-muted'))}
                    >
                      <span className="flex items-center justify-center gap-1.5">
                        {b.label}
                        {active && <Check className="h-3.5 w-3.5 text-primary" aria-hidden />}
                      </span>
                    </button>
                  )
                })}
              </div>
              <p className="text-meta text-muted">{LOGO_BACKDROPS.find((b) => b.value === backdrop)?.tagline}</p>
            </div>
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            {/* Button groups, not labelable controls: the accessible name comes from
                role="group" + aria-labelledby. A <label> here would point at nothing. */}
            <p className={cn(labelClasses, 'block font-semibold')} id="branding-height-label">Header height</p>
            <div className="grid grid-cols-1 gap-2" role="group" aria-labelledby="branding-height-label">
              {HERO_HEIGHTS.map((h) => {
                const active = hHeight === h.value
                return (
                  <button
                    key={h.value}
                    type="button"
                    disabled={readOnly || pending || active}
                    onClick={() => {
                      setHHeight(h.value)
                      run(() => setSpaceHeroLook(slug, { height: h.value }))
                    }}
                    aria-pressed={active}
                    className={choiceTileClasses(active, cn('rounded-control px-3 py-2 text-body-sm font-semibold disabled:cursor-default disabled:opacity-100', active ? 'text-text' : 'text-muted'))}
                  >
                    <span className="flex items-center justify-center gap-1.5">
                      {h.label}
                      {active && <Check className="h-3.5 w-3.5 text-primary" aria-hidden />}
                    </span>
                  </button>
                )
              })}
            </div>
            <p className="text-meta text-muted">How tall the header banner sits at the top of your page.</p>
          </div>
        </div>
      </section>

      {/* HEADER STYLE — a differentiated fold-open EDIT button (border + surface + icon so it reads as a
          button on all-white), CLOSED by default. Folds open to reveal buttons, shade, and the header button.
          Height lives beside the profile image now (item 4). Each control autosaves on pick / blur. */}
      <details ref={headerStyleRef} className="group rounded-card border border-border bg-surface-elevated">
        <summary className="flex cursor-pointer list-none items-center gap-2.5 rounded-control px-4 py-3 text-body-sm font-semibold text-text outline-none transition-colors hover:border-border-strong hover:bg-surface focus-visible:ring-2 focus-visible:ring-primary/50 [&::-webkit-details-marker]:hidden">
          <PanelTop className="h-4 w-4 shrink-0 text-primary" aria-hidden />
          <span className="flex-1">Header style</span>
          <span className="text-2xs font-medium text-muted group-open:hidden">Edit</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-subtle transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
        </summary>
        <div className="space-y-5 px-4 pb-4 pt-1">
        <div className="space-y-2">
          <p className={cn(labelClasses, 'block font-semibold')} id="branding-buttons-label">Buttons</p>
          <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby="branding-buttons-label">
            {HERO_BUTTONS.map((b) => {
              const active = hButtons === b.value
              return (
                <button
                  key={b.value}
                  type="button"
                  disabled={readOnly || pending || active}
                  onClick={() => {
                    setHButtons(b.value)
                    run(() => setSpaceHeroLook(slug, { buttonOrientation: b.value }))
                  }}
                  aria-pressed={active}
                  className={choiceTileClasses(active, cn('rounded-control px-3 py-2 text-body-sm font-semibold disabled:cursor-default disabled:opacity-100', active ? 'text-text' : 'text-muted'))}
                >
                  <span className="flex items-center justify-center gap-1.5">
                    {b.label}
                    {active && <Check className="h-3.5 w-3.5 text-primary" aria-hidden />}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Shade — the cover-scrim treatment over the header photo. */}
        <div className="space-y-2">
          <p className={cn(labelClasses, 'block font-semibold')} id="branding-overlay-label">Overlay</p>
          <div className="grid grid-cols-3 gap-2" role="group" aria-labelledby="branding-overlay-label">
            {COVER_SCRIMS.map((c) => {
              const active = scrim === c.value
              return (
                <button
                  key={c.value}
                  type="button"
                  disabled={readOnly || pending || active}
                  onClick={() => {
                    setScrim(c.value) // optimistic: flip the active state now, not after the refresh
                    run(() => setSpaceCoverScrim(slug, c.value))
                  }}
                  aria-pressed={active}
                  title={c.tagline}
                  className={choiceTileClasses(active, 'rounded-control px-3 py-2 text-left disabled:cursor-default disabled:opacity-100')}
                >
                  <span className="flex items-center gap-1.5 text-body-sm font-semibold text-text">
                    {c.label}
                    {active && <Check className="h-3.5 w-3.5 text-primary" aria-hidden />}
                  </span>
                </button>
              )
            })}
          </div>
          <p className="text-meta text-muted">{COVER_SCRIMS.find((c) => c.value === scrim)?.tagline}</p>
        </div>

        {/* Header button — the one dominant action on your hero. Autosaves on each pick / blur; a custom
            link only saves once its label + URL are valid. */}
        <div className="space-y-3">
          <p className={cn(labelClasses, 'block font-semibold')} id="branding-cta-label" tabIndex={-1}>Header button</p>
          <p className="text-meta text-muted">
            The main button on your page. Keep the default, point it at one of your pages, or add your own
            link.
          </p>

          {/* Mode picker: Default / Built in / Custom link. */}
          <div className="grid grid-cols-3 gap-2" role="group" aria-labelledby="branding-cta-label">
            {[
              { value: 'default' as const, label: 'Default' },
              { value: 'function' as const, label: 'Built in' },
              { value: 'custom' as const, label: 'Custom link' },
            ].map((m) => {
              const active = ctaMode === m.value
              return (
                <button
                  key={m.value}
                  type="button"
                  disabled={readOnly || pending}
                  onClick={() => {
                    setCtaMode(m.value)
                    // Autosave the switch: Default clears the override; Built in saves the current function;
                    // Custom waits for a valid label + URL (saved on blur), so it does not clear the button.
                    if (m.value === 'default') saveCtaPref(null)
                    else if (m.value === 'function') {
                      const label = ctaFunctionLabel.trim()
                      saveCtaPref({ kind: 'function', function: ctaFunction, ...(label ? { label } : {}) })
                    }
                  }}
                  aria-pressed={active}
                  className={choiceTileClasses(active, cn('rounded-control px-3 py-2 text-body-sm font-semibold disabled:cursor-default disabled:opacity-100', active ? 'text-text' : 'text-muted'))}
                >
                  <span className="flex items-center justify-center gap-1.5">
                    {m.label}
                    {active && <Check className="h-3.5 w-3.5 text-primary" aria-hidden />}
                  </span>
                </button>
              )
            })}
          </div>

          {ctaMode === 'default' && (
            <p className="text-meta text-subtle">
              Shows &ldquo;{defaultCtaLabel}&rdquo; and opens your booking page.
            </p>
          )}

          {ctaMode === 'function' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {HEADER_CTA_FUNCTIONS.map((f) => {
                  const active = ctaFunction === f.key
                  return (
                    <button
                      key={f.key}
                      type="button"
                      disabled={readOnly || pending || active}
                      onClick={() => {
                        setCtaFunction(f.key)
                        const label = ctaFunctionLabel.trim()
                        saveCtaPref({ kind: 'function', function: f.key, ...(label ? { label } : {}) })
                      }}
                      aria-pressed={active}
                      title={f.hint}
                      className={choiceTileClasses(active, 'rounded-control px-3 py-2 text-left disabled:cursor-default disabled:opacity-100')}
                    >
                      <span className="flex items-center gap-1.5 text-body-sm font-semibold text-text">
                        {f.label}
                        {active && <Check className="h-3.5 w-3.5 text-primary" aria-hidden />}
                      </span>
                      <span className="mt-0.5 block text-meta text-muted">{f.hint}</span>
                    </button>
                  )
                })}
              </div>
              <div>
                <Label htmlFor="cta-fn-label" className="mb-1 block font-semibold">
                  Button text
                </Label>
                <Input
                  id="cta-fn-label"
                  value={ctaFunctionLabel}
                  maxLength={40}
                  disabled={readOnly}
                  placeholder={headerCtaFunctionLabel(ctaFunction)}
                  onChange={(e) => setCtaFunctionLabel(e.target.value)}
                  onBlur={saveCurrentCta}
                />
                <p className="mt-1 text-meta text-subtle">Leave blank to use the default text.</p>
              </div>
            </div>
          )}

          {ctaMode === 'custom' && (
            <div className="space-y-3">
              <div>
                <Label htmlFor="cta-custom-label" className="mb-1 block font-semibold">
                  Button text
                </Label>
                <Input
                  id="cta-custom-label"
                  value={ctaCustomLabel}
                  maxLength={40}
                  disabled={readOnly}
                  placeholder="Visit our shop"
                  onChange={(e) => setCtaCustomLabel(e.target.value)}
                  onBlur={saveCurrentCta}
                />
              </div>
              <div>
                <Label htmlFor="cta-custom-url" className="mb-1 block font-semibold">
                  Link
                </Label>
                <Input
                  id="cta-custom-url"
                  type="url"
                  inputMode="url"
                  value={ctaUrl}
                  maxLength={2000}
                  disabled={readOnly}
                  placeholder="https://example.com"
                  onChange={(e) => setCtaUrl(e.target.value)}
                  onBlur={saveCurrentCta}
                />
                <p className="mt-1 text-meta text-subtle">Start with https:// for another site, or / for a page here.</p>
              </div>
            </div>
          )}
        </div>
        </div>
      </details>

      {/* THEME AND FONTS (ADR-1726): the site THEME (Frequency or Bold) and the FONT SET the website wears,
          and whether the Space page follows them. Optimistic buttons, each saves the moment it is picked. */}
      <details className="group rounded-card border border-border bg-surface-elevated">
        <summary className="flex cursor-pointer list-none items-center gap-2.5 rounded-control px-4 py-3 text-body-sm font-semibold text-text outline-none transition-colors hover:border-border-strong hover:bg-surface focus-visible:ring-2 focus-visible:ring-primary/50 [&::-webkit-details-marker]:hidden">
          <Type className="h-4 w-4 shrink-0 text-primary" aria-hidden />
          <span className="flex-1">Theme and fonts</span>
          <span className="text-2xs font-medium text-muted group-open:hidden">Edit</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-subtle transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
        </summary>
        <div className="space-y-4 px-4 pb-4 pt-1">
          <div className="space-y-2">
            <p className={labelClasses}>Theme</p>
            <StyleChoiceCards
              choices={[
                ...themesForSpace(slug).map((t) => ({ id: t.id, label: t.label, detail: t.description, preview: t.defaultFonts })),
              ]}
              value={style.theme}
              disabled={readOnly || pending}
              onPick={(id) => {
                const t = themesForSpace(slug).find((x) => x.id === id)!
                // A theme brings its own fonts; the owner can pick other fonts after.
                setStyle({ ...style, theme: t.id })
                setTheme(t.defaultFonts)
                run(() => updateSpaceProfile(spaceId, { siteTheme: t.id, theme: t.defaultFonts }))
              }}
            />
          </div>
          {/* SPACE PAGE LOOK (ADR-2019): four looks for the Space page, each matching a family of themes.
              Picking the theme's own look stores nothing, so a later theme switch brings that theme's look. */}
          <div className="space-y-2">
            <p className={labelClasses}>Space page look</p>
            <SpaceLookPicker
              value={look ?? matchedLook}
              matched={matchedLook}
              disabled={readOnly || pending}
              onPick={(id) => {
                const stored = id === matchedLook ? null : id
                setLook(stored)
                run(() => updateSpaceProfile(spaceId, { spaceLook: stored }))
              }}
            />
          </div>
          {/* GLOBAL STYLES (ADR-1728): corners, spacing, header and footer, over the theme. Picking the
              theme's own value stores nothing, so a later theme switch brings that theme's default. */}
          <div className="space-y-3">
            {(Object.keys(SITE_LOOK_OPTIONS) as SiteLookKey[]).map((key) => (
              <div key={key} className="space-y-1.5">
                <p className={labelClasses}>{LOOK_LABEL[key]}</p>
                <SegmentedControl
                  label={LOOK_LABEL[key]}
                  value={siteLook(style)[key]}
                  onChange={(v: string) => {
                    if (readOnly || pending) return
                    const stored = v === THEME_LOOK[style.theme][key] ? null : v
                    setStyle({ ...style, look: { ...style.look, [key]: stored } })
                    run(() => updateSpaceProfile(spaceId, { siteLook: { [key]: stored } }))
                  }}
                  segments={SITE_LOOK_OPTIONS[key].map((o) => ({
                    value: o.id,
                    label: o.id === THEME_LOOK[style.theme][key] ? `${o.label} (theme)` : o.label,
                  }))}
                />
              </div>
            ))}
          </div>
          <FontSetPicker
            label={style.synced ? 'Fonts' : 'Website fonts'}
            value={theme}
            disabled={readOnly || pending}
            onPick={(id) => {
              setTheme(id)
              run(() => updateSpaceProfile(spaceId, { theme: id }))
            }}
          />
          <Checkbox
            checked={style.synced}
            disabled={readOnly || pending}
            label="Use the same style on my Space page"
            hint="Your website leads. Turn this off to give your Space page its own fonts."
            onChange={(e) => {
              const synced = e.target.checked
              setStyle({ ...style, synced, spaceFonts: synced ? style.spaceFonts : theme })
              run(() => updateSpaceProfile(spaceId, synced ? { styleSynced: true } : { styleSynced: false, spaceFonts: theme }))
            }}
          />
          {!style.synced && (
            <FontSetPicker
              label="Space page fonts"
              value={style.spaceFonts}
              disabled={readOnly || pending}
              onPick={(id) => {
                setStyle({ ...style, spaceFonts: id })
                run(() => updateSpaceProfile(spaceId, { spaceFonts: id }))
              }}
            />
          )}
        </div>
      </details>

      {/* THEME ACCENT — the brand colour that paints buttons, the active tab, and highlights. */}
      <section className="space-y-2">
        <SectionHeader title="Theme accent" />
        <AccentPicker value={accent} onChange={(v) => run(() => setSpaceAccent(slug, v))} disabled={readOnly || pending} />
      </section>

      {pending && (
        <p className="inline-flex items-center gap-1.5 text-meta text-muted" role="status">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Saving…
        </p>
      )}
    </div>
  )
}

/** The four Space page looks as preview cards. Each swatch wears its look's Frequency register and faces, so
 *  the card shows the ground and the headline voice the page will take. */
function SpaceLookPicker({ value, matched, disabled, onPick }: { value: SpaceLookId; matched: SpaceLookId; disabled: boolean; onPick: (id: SpaceLookId) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {SPACE_LOOKS.map((l) => {
        const active = value === l.id
        return (
          <button
            key={l.id}
            type="button"
            disabled={disabled || active}
            onClick={() => onPick(l.id)}
            aria-pressed={active}
            className={choiceTileClasses(active, 'flex flex-col gap-2 rounded-control p-2 text-left disabled:cursor-default disabled:opacity-100')}
          >
            <span
              {...spaceLookRegister(l.id)}
              data-space-theme={l.fonts}
              aria-hidden
              className={cn(
                'flex h-14 items-end justify-between border border-border px-2.5 pb-2 text-text',
                l.id === 'bright' && 'rounded-card bg-surface',
                l.id === 'warm' && 'rounded-t-full rounded-b-card bg-surface-elevated',
                l.id === 'night' && 'rounded-control bg-canvas',
                l.id === 'bold' && 'rounded-none bg-canvas',
              )}
            >
              <span className={cn('font-display text-display-card leading-none text-text', l.id === 'bold' && 'uppercase')}>Aa</span>
              <span className={cn('h-3 w-7 bg-primary', l.id === 'bold' ? 'rounded-none' : l.id === 'night' ? 'rounded-control' : 'rounded-full')} />
            </span>
            <span className="flex items-center gap-1.5 text-body-sm font-semibold text-text">
              {l.label}
              {active && <Check className="h-3.5 w-3.5 text-primary" aria-hidden />}
            </span>
            <span className="text-meta text-muted">{l.description}</span>
            {l.id === matched && <span className="text-2xs font-medium text-primary-strong">Matches your theme</span>}
          </button>
        )
      })}
    </div>
  )
}

/** The global styles' names, as the pickers label them. */
const LOOK_LABEL: Record<SiteLookKey, string> = { corners: 'Corners', spacing: 'Spacing', header: 'Header', footer: 'Footer' }

/** The font sets as preview cards: each card wears its own faces. */
function FontSetPicker({ label, value, disabled, onPick }: { label: string; value: SpaceThemeId; disabled: boolean; onPick: (id: SpaceThemeId) => void }) {
  return (
    <div className="space-y-2">
      <p className={labelClasses}>{label}</p>
      <StyleChoiceCards
        choices={SPACE_THEMES.map((t) => ({ id: t.id, label: t.label, detail: `${t.displayFont} and ${t.bodyFont}`, preview: t.id }))}
        value={value}
        disabled={disabled}
        onPick={onPick}
      />
    </div>
  )
}

/** One grid of pick-one cards. Each card previews its own font set (`data-space-theme` scopes the faces to
 *  the card, since every font variable lives on <html>) and saves the moment it is picked. */
function StyleChoiceCards<T extends string>({
  choices,
  value,
  disabled,
  onPick,
}: {
  choices: { id: T; label: string; detail: string; preview: SpaceThemeId; soon?: boolean }[]
  value: T
  disabled: boolean
  onPick: (id: T) => void
}) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {choices.map((c) => {
        const active = value === c.id
        return (
          <button
            key={c.id}
            type="button"
            disabled={disabled || active || c.soon}
            onClick={() => onPick(c.id)}
            aria-pressed={active}
            data-space-theme={c.preview}
            className={choiceTileClasses(
              active,
              cn('rounded-control px-3 py-2 text-left disabled:cursor-default disabled:opacity-100', c.soon && 'cursor-not-allowed opacity-50 hover:border-border'),
            )}
          >
            <span className="flex items-center gap-1.5 font-display text-body-sm font-semibold text-text">
              {c.label}
              {active && <Check className="h-3.5 w-3.5 text-primary" aria-hidden />}
            </span>
            <span className="mt-0.5 block text-meta text-muted">{c.detail}</span>
          </button>
        )
      })}
    </div>
  )
}
