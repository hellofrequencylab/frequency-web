// Spotlight CUSTOM THEME — a member tunes their page's colours, background gradient,
// fonts, and card style. Like the block layout, this is the read-side security boundary:
// a tampered `meta.spotlight.theme` blob can reach the public renderer, so every value is
// VALIDATED here and the page only ever applies STRUCTURED, validated output — never a raw
// CSS string. Colours are strict 6-digit hex; the gradient is built from validated stops
// (the member never supplies the gradient string); fonts + card options are closed
// allowlists. Pure, no IO, FAIL-OPEN (never throws): anything outside the safe subset is
// dropped or defaulted. Mirrors lib/spotlight/blocks/validate.ts and reuses the spirit of
// lib/theme/validate.ts (allowlist names + tight value checks).

import type { CSSProperties } from 'react'
import { MIDNIGHT_ACCENT, MIDNIGHT_SURFACE } from '@/lib/theme/midnight'
import { DESIGNER_ACCENT, DESIGNER_SURFACE } from '@/lib/theme/designer'
import { MEGA_SURFACES } from '@/lib/theme/mega-surfaces'
import { asSpotlightLayoutId, type SpotlightLayoutId } from '@/lib/spotlight/layouts'

// ── Curated fonts. Real web fonts are self-hosted via next/font in app/layout.tsx and
// exposed as CSS variables on <html> (so they cascade to the public Spotlight route); each
// stack references its variable with a system fallback. No member @font-face — the set is
// a closed allowlist. ──
type SpotlightFontId = 'sans' | 'serif' | 'rounded' | 'mono' | 'display' | 'script' | 'grotesk' | 'condensed' | 'barlow'
export const SPOTLIGHT_FONTS: { id: SpotlightFontId; label: string; stack: string }[] = [
  { id: 'sans', label: 'Clean sans', stack: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
  { id: 'serif', label: 'Elegant serif', stack: 'var(--font-playfair), Georgia, Cambria, "Times New Roman", serif' },
  { id: 'rounded', label: 'Friendly rounded', stack: 'var(--font-nunito), ui-rounded, "SF Pro Rounded", system-ui, sans-serif' },
  { id: 'mono', label: 'Mono', stack: 'var(--font-geist-mono), ui-monospace, "SF Mono", monospace' },
  // `--font-display` lets a Space page theme (ADR-578) re-point the default display face; unset elsewhere
  // it falls back to the DESIGN's display face (`--design-font-display`): Anton under DAWN, byte for byte
  // what this stack named before, and Unbounded under Frequency. It used to name `--font-anton` directly,
  // which is how every per-header "display" pick painted Anton on a Frequency Space page (ADR-1737).
  { id: 'display', label: 'Bold display', stack: 'var(--font-display, var(--design-font-display, var(--font-anton))), "Arial Black", Impact, system-ui, sans-serif' },
  { id: 'script', label: 'Handwritten', stack: 'var(--font-caveat), "Bradley Hand", "Comic Sans MS", cursive' },
  { id: 'grotesk', label: 'Modern grotesk', stack: 'var(--font-grotesk), "Helvetica Neue", system-ui, sans-serif' },
  // Bold's two faces (the Bold design system: Sofia Sans Extra Condensed over Barlow). Both load on <html> already (app/layout.tsx), so a Spotlight
  // can wear them. The 2026-11-04 audit found the Bold preset on Anton or Unbounded and the system sans, not the design's faces.
  { id: 'condensed', label: 'Condensed caps', stack: 'var(--font-sofia-xc), "Arial Narrow", Impact, sans-serif' },
  { id: 'barlow', label: 'Workmanlike sans', stack: 'var(--font-barlow), system-ui, sans-serif' },
]
const FONT_BY_ID = new Map(SPOTLIGHT_FONTS.map((f) => [f.id, f.stack]))

type CardRadius = 'none' | 'sm' | 'md' | 'lg' | 'xl'
type CardShadow = 'none' | 'soft' | 'strong'
type CardStyle = 'solid' | 'glass'
const RADIUS_PX: Record<CardRadius, string> = { none: '0px', sm: '6px', md: '12px', lg: '18px', xl: '28px' }
const SHADOW_CSS: Record<CardShadow, string> = {
  none: 'none',
  soft: '0 1px 3px rgba(0,0,0,0.08)',
  strong: '0 10px 30px rgba(0,0,0,0.18)',
}

interface GradientStop { color: string; pos: number }
export interface SpotlightGradient {
  type: 'linear' | 'radial'
  angle: number // 0–360 (linear only)
  stops: GradientStop[] // 2–4
  /** Slowly pan the gradient (CSS keyframe `spotlight-bg-pan` in globals.css). */
  animated: boolean
  /** Animation duration in seconds, 4–40. */
  speed: number
}
type SpotlightBg =
  | { kind: 'none' }
  | { kind: 'solid'; color: string }
  | { kind: 'gradient'; gradient: SpotlightGradient }

interface SpotlightCard {
  radius: CardRadius
  shadow: CardShadow
  style: CardStyle
}
/** Framing for the top cover band (the profile header image on the Spotlight page). */
export interface SpotlightHeader {
  /** Show the cover band at all. Off = a clean top with no header image. */
  show: boolean
  /** Band height in px (80–360). */
  height: number
  /** Vertical focal point 0–100 (object-position Y) so the subject sits where you want. */
  focusY: number
}
export interface SpotlightTheme {
  /** Accent → --color-primary and friends. Null keeps the skin's accent. */
  accent: string | null
  /** Card/surface colour → --color-surface. Null keeps the skin's surface. */
  surface: string | null
  /** Text colour. Null = auto-derive a readable colour from the background. */
  text: string | null
  bg: SpotlightBg
  font: { heading: SpotlightFontId; body: SpotlightFontId }
  card: SpotlightCard
  header: SpotlightHeader
  /** A whole-page layout from the registry (lib/spotlight/layouts.ts). Absent on every theme without layouts. */
  layout?: SpotlightLayoutId
  /** The kit profile the layout's sample copy and ways in follow (lib/spotlight/network-kit-content.ts), or the Temple profile whose accent it wears. */
  kit?: string
}

export const EMPTY_THEME: SpotlightTheme = {
  accent: null,
  surface: null,
  text: null,
  bg: { kind: 'none' },
  font: { heading: 'sans', body: 'sans' },
  card: { radius: 'lg', shadow: 'soft', style: 'solid' },
  header: { show: true, height: 160, focusY: 50 },
}

/** A Spotlight preset read from a Mega Theme's flat token set. */
function surfacePreset(id: 'bold' | 'wildheart' | 'network' | 'network-kit' | 'temple-kit' | 'free-human' | 'services' | 'new-world' | 'cyberwitch' | 'mindless' | 'travel' | 'cowork' | 'celestial' | 'craftsman' | 'boutique', font: SpotlightTheme['font'], card: SpotlightCard, kitLayout?: Pick<SpotlightTheme, 'layout' | 'kit'>): SpotlightTheme {
  const s = MEGA_SURFACES[id]!
  return {
    ...kitLayout,
    accent: s.accent.accent.toLowerCase(), surface: s.raised.toLowerCase(), text: s.text.toLowerCase(), font, card,
    header: { show: true, height: 200, focusY: 50 }, bg: { kind: 'solid', color: s.canvas.toLowerCase() },
  }
}

// One-tap starting points. Each is a partial theme merged over EMPTY_THEME by the editor.
export const THEME_PRESETS: { id: string; label: string; theme: SpotlightTheme }[] = [
  {
    id: 'sunset', label: 'Sunset',
    theme: { accent: '#ff6b6b', surface: '#2b1d33', text: '#fdeff2', font: { heading: 'display', body: 'sans' }, card: { radius: 'xl', shadow: 'strong', style: 'glass' }, header: { show: true, height: 200, focusY: 50 },
      bg: { kind: 'gradient', gradient: { type: 'linear', angle: 160, animated: true, speed: 14, stops: [{ color: '#ff9a3c', pos: 0 }, { color: '#ff6b6b', pos: 50 }, { color: '#7b2ff7', pos: 100 }] } } },
  },
  {
    id: 'vaporwave', label: 'Vaporwave',
    theme: { accent: '#ff71ce', surface: '#1a1033', text: '#eafffd', font: { heading: 'mono', body: 'mono' }, card: { radius: 'md', shadow: 'strong', style: 'glass' }, header: { show: true, height: 200, focusY: 50 },
      bg: { kind: 'gradient', gradient: { type: 'linear', angle: 135, animated: true, speed: 10, stops: [{ color: '#05ffa1', pos: 0 }, { color: '#b967ff', pos: 50 }, { color: '#01cdfe', pos: 100 }] } } },
  },
  {
    id: 'forest', label: 'Forest',
    theme: { accent: '#3fa34d', surface: '#10231a', text: '#eefaf0', font: { heading: 'serif', body: 'serif' }, card: { radius: 'lg', shadow: 'soft', style: 'solid' }, header: { show: true, height: 160, focusY: 50 },
      bg: { kind: 'gradient', gradient: { type: 'linear', angle: 180, animated: false, speed: 12, stops: [{ color: '#0b3d2e', pos: 0 }, { color: '#1b5e3f', pos: 100 }] } } },
  },
  // Midnight: the Midnight design system's Spotlight (one violet accent on true black, bone type, square cards, no
  // shadow). Every value reads the one Midnight token set (lib/theme/midnight.ts); the faces are the nearest of the
  // allowlist (Bodoni Moda and Marcellus load on websites only).
  {
    id: 'midnight', label: 'Nocturne',
    theme: { accent: MIDNIGHT_ACCENT.accent.toLowerCase(), surface: MIDNIGHT_SURFACE.raised, text: MIDNIGHT_SURFACE.text, font: { heading: 'serif', body: 'sans' }, card: { radius: 'sm', shadow: 'none', style: 'solid' }, header: { show: true, height: 200, focusY: 50 },
      bg: { kind: 'solid', color: MIDNIGHT_SURFACE.canvas } },
  },
  // Designer: plaster ground, charcoal type, one ochre accent, soft cards (lib/theme/designer.ts is the one token set;
  // Cormorant and Jost load on websites only, so the nearest allowlisted faces stand in).
  {
    id: 'designer', label: 'Designer',
    theme: { accent: DESIGNER_ACCENT.accent.toLowerCase(), surface: DESIGNER_SURFACE.raised.toLowerCase(), text: DESIGNER_SURFACE.text.toLowerCase(), font: { heading: 'serif', body: 'sans' }, card: { radius: 'lg', shadow: 'soft', style: 'solid' }, header: { show: true, height: 200, focusY: 50 },
      bg: { kind: 'solid', color: DESIGNER_SURFACE.canvas.toLowerCase() } },
  },
  // The other Mega Themes (LIVE-1521): each preset reads its theme's flat token set (lib/theme/mega-surfaces.ts), so the
  // Spotlight, the email and the website agree. Faces are the nearest of the allowlist (a theme's own faces load on
  // its website only); Bold and Network keep square and soft cards the way their websites do.
  { id: 'frequency', label: 'Default', theme: EMPTY_THEME },
  { id: 'bold', label: 'Bold', theme: surfacePreset('bold', { heading: 'condensed', body: 'barlow' }, { radius: 'none', shadow: 'none', style: 'solid' }) },
  { id: 'wildheart', label: 'Wildheart', theme: surfacePreset('wildheart', { heading: 'serif', body: 'serif' }, { radius: 'xl', shadow: 'soft', style: 'solid' }) },
  // The Network Theme Kit (lib/theme/network-kit.ts): the Marigold scheme as a basic preset; its Spotlight layouts come with the kit.
  { id: 'network-kit', label: 'Network', theme: { ...surfacePreset('network-kit', { heading: 'rounded', body: 'rounded' }, { radius: 'xl', shadow: 'soft', style: 'solid' }), layout: 'network-kit:stack', kit: 'general' } },
  // The Temple Theme Kit (lib/theme/temple-kit.ts), shown as Temple: plaster ground, umber type, one clay accent, soft cards.
  // Marcellus and Jost load on websites only, so the nearest allowlisted faces stand in. The earlier Temple (Royal Temple's)
  // is no longer a preset: it is offered nowhere.
  { id: 'temple-kit', label: 'Temple', theme: { ...surfacePreset('temple-kit', { heading: 'serif', body: 'sans' }, { radius: 'lg', shadow: 'soft', style: 'solid' }), layout: 'temple-kit:stack', kit: 'general' } },
  // The Free Human Theme Kit (lib/theme/free-human.ts): limewash ground, umber type, one madder accent, soft cards. Cormorant and
  // Hanken Grotesk load on websites and on its Spotlight layouts only, so the nearest allowlisted faces stand in for the block body.
  { id: 'free-human', label: 'Honey', theme: { ...surfacePreset('free-human', { heading: 'serif', body: 'sans' }, { radius: 'lg', shadow: 'soft', style: 'solid' }), layout: 'free-human:stack', kit: 'general' } },
  // Services (lib/theme/services.ts): the Night register, one Tide accent, soft cards, starting on its own Stack Spotlight layout (LIVE-1994).
  { id: 'services', label: 'Services', theme: { ...surfacePreset('services', { heading: 'display', body: 'sans' }, { radius: 'lg', shadow: 'soft', style: 'solid' }), layout: 'services-kit:stack', kit: 'general' } },
  // New World (lib/theme/new-world.ts): the Night register, one Tide accent, soft cards. Its own Spotlight layouts follow with LIVE-2057.
  { id: 'new-world', label: 'New World', theme: { ...surfacePreset('new-world', { heading: 'display', body: 'sans' }, { radius: 'lg', shadow: 'soft', style: 'solid' }), layout: 'new-world-kit:stack', kit: 'general' } },
  // CyberWitch (lib/theme/cyberwitch.ts): iron and bone, one Hex accent, square plate cards. Spectral and UnifrakturCook load on websites only,
  // so the nearest allowlisted faces stand in.
  { id: 'cyberwitch', label: 'CyberWitch', theme: { ...surfacePreset('cyberwitch', { heading: 'display', body: 'serif' }, { radius: 'sm', shadow: 'strong', style: 'solid' }), layout: 'cyberwitch-kit:stack', kit: 'general' } },
  // Mindless (lib/theme/mindless.ts): warm ink and bone, one Yellow accent, soft raised cards, starting on its own Stack layout. Rubik Wet Paint and Archivo load on websites
  // only, so the nearest allowlisted faces stand in.
  { id: 'mindless', label: 'Mindless', theme: { ...surfacePreset('mindless', { heading: 'display', body: 'sans' }, { radius: 'lg', shadow: 'soft', style: 'solid' }), layout: 'mindless-kit:stack', kit: 'general' } },
  // Travel (lib/theme/travel.ts, LIVE-3440): Paper and sea, one sea accent, soft cards. Funnel Display and Funnel Sans load on websites only,
  // so the nearest allowlisted faces stand in. Its six layouts reach member Spotlights too (LIVE-4911), starting on the Stack.
  { id: 'travel', label: 'Travel', theme: surfacePreset('travel', { heading: 'grotesk', body: 'sans' }, { radius: 'lg', shadow: 'soft', style: 'solid' }, { layout: 'travel-kit:stack', kit: 'general' }) },
  // Craftsman (lib/theme/craftsman.ts): bone ground, ink type, the walnut accent, nearly square cards. Like Bold and Wildheart its house
  // kit layouts (craftsman-kit:*) are picked in the layout step; Grenze Gotisch and Archivo load only there, so allowlisted faces stand in.
  { id: 'craftsman', label: 'Craftsman', theme: surfacePreset('craftsman', { heading: 'serif', body: 'sans' }, { radius: 'sm', shadow: 'soft', style: 'solid' }) },
  // Co-Work (lib/theme/cowork.ts): cream paper, the clay action and 32px cards. Bricolage Grotesque and Hanken Grotesk load on websites
  // only, so the nearest allowlisted faces stand in.
  { id: 'cowork', label: 'Co-Work', theme: surfacePreset('cowork', { heading: 'grotesk', body: 'sans' }, { radius: 'lg', shadow: 'soft', style: 'solid' }) },
  // Celestial (lib/theme/celestial.ts, LIVE-4342): parchment, ink and one gilt, soft cards. Fraunces and Outfit load on websites
  // and the Space's own Spotlight; a member Spotlight takes the nearest allowlisted serif.
  { id: 'celestial', label: 'Celestial', theme: surfacePreset('celestial', { heading: 'serif', body: 'serif' }, { radius: 'xl', shadow: 'soft', style: 'solid' }) },
  // Boutique (lib/theme/boutique.ts, LIVE-4282): cream ground, ink type, the sage accent, soft rounded cards. Its serif and sans load on
  // websites only, so allowlisted faces stand in.
  { id: 'boutique', label: 'Boutique', theme: surfacePreset('boutique', { heading: 'serif', body: 'sans' }, { radius: 'xl', shadow: 'soft', style: 'solid' }) },
  {
    id: 'mono', label: 'Mono',
    theme: { accent: '#111111', surface: '#ffffff', text: '#111111', font: { heading: 'sans', body: 'sans' }, card: { radius: 'sm', shadow: 'none', style: 'solid' }, header: { show: true, height: 160, focusY: 50 },
      bg: { kind: 'solid', color: '#f4f4f5' } },
  },
]

// ── Validation ──
const HEX6 = /^#[0-9a-fA-F]{6}$/
function safeHex(v: unknown): string | null {
  return typeof v === 'string' && HEX6.test(v) ? v.toLowerCase() : null
}
function clampNum(v: unknown, lo: number, hi: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : fallback
}
function oneOf<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback
}

function validateGradient(raw: unknown): SpotlightGradient | null {
  if (!raw || typeof raw !== 'object') return null
  const g = raw as Record<string, unknown>
  const rawStops = Array.isArray(g.stops) ? g.stops.slice(0, 4) : []
  const stops: GradientStop[] = []
  for (const s of rawStops) {
    if (!s || typeof s !== 'object') continue
    const color = safeHex((s as Record<string, unknown>).color)
    if (!color) continue
    stops.push({ color, pos: clampNum((s as Record<string, unknown>).pos, 0, 100, 0) })
  }
  if (stops.length < 2) return null // a gradient needs at least two valid stops
  return {
    type: oneOf(g.type, ['linear', 'radial'] as const, 'linear'),
    angle: clampNum(g.angle, 0, 360, 160),
    stops,
    animated: g.animated === true,
    speed: clampNum(g.speed, 4, 40, 12),
  }
}

function validateBg(raw: unknown): SpotlightBg {
  if (!raw || typeof raw !== 'object') return { kind: 'none' }
  const b = raw as Record<string, unknown>
  if (b.kind === 'solid') {
    const color = safeHex(b.color)
    return color ? { kind: 'solid', color } : { kind: 'none' }
  }
  if (b.kind === 'gradient') {
    const gradient = validateGradient(b.gradient)
    return gradient ? { kind: 'gradient', gradient } : { kind: 'none' }
  }
  return { kind: 'none' }
}

/** Validate a raw theme blob into the safe subset. Never throws. */
export function validateSpotlightTheme(raw: unknown): SpotlightTheme {
  if (!raw || typeof raw !== 'object') return EMPTY_THEME
  const t = raw as Record<string, unknown>
  const font = (t.font ?? {}) as Record<string, unknown>
  const card = (t.card ?? {}) as Record<string, unknown>
  const header = (t.header ?? {}) as Record<string, unknown>
  const layout = asSpotlightLayoutId(t.layout)
  return {
    ...(layout ? { layout, kit: typeof t.kit === 'string' && /^[a-z]{3,12}$/.test(t.kit) ? t.kit : 'general' } : {}),
    accent: safeHex(t.accent),
    surface: safeHex(t.surface),
    text: safeHex(t.text),
    bg: validateBg(t.bg),
    font: {
      heading: oneOf(font.heading, SPOTLIGHT_FONTS.map((f) => f.id), 'sans'),
      body: oneOf(font.body, SPOTLIGHT_FONTS.map((f) => f.id), 'sans'),
    },
    card: {
      radius: oneOf(card.radius, ['none', 'sm', 'md', 'lg', 'xl'] as const, 'lg'),
      shadow: oneOf(card.shadow, ['none', 'soft', 'strong'] as const, 'soft'),
      style: oneOf(card.style, ['solid', 'glass'] as const, 'solid'),
    },
    header: {
      show: header.show !== false, // default ON; only an explicit false hides the cover band
      height: clampNum(header.height, 80, 360, 160),
      focusY: clampNum(header.focusY, 0, 100, 50),
    },
  }
}

// ── Builders (validated → safe CSS) ──

/** Build a CSS gradient string from VALIDATED parts. The member never supplies this string. */
export function buildGradientCss(g: SpotlightGradient): string {
  const stops = g.stops.map((s) => `${s.color} ${s.pos}%`).join(', ')
  return g.type === 'radial'
    ? `radial-gradient(circle at 50% 30%, ${stops})`
    : `linear-gradient(${g.angle}deg, ${stops})`
}

/** Relative luminance (sRGB) of a #rrggbb colour, 0–1. */
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16)
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]
}
/** A readable near-black or near-white text colour for the given background. */
export function readableOn(hex: string): string {
  return luminance(hex) > 0.5 ? '#111111' : '#ffffff'
}

/** Translucent rgba() from a #rrggbb colour, for the glass card style. */
function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

interface SpotlightThemeStyles {
  /** Does the member have any custom theme set? (false → render unchanged.) */
  hasTheme: boolean
  /** CSS custom-property overrides + background for the page wrapper. */
  wrapper: CSSProperties
  /** Inline style for block cards (links/image/gallery/quote/stat pills). Empty when no theme. */
  card: CSSProperties
  /** Font stacks to apply to headings / body, or undefined to keep the default. */
  headingFont?: string
  bodyFont?: string
}

/**
 * Turn a validated theme into the style objects the page applies. Returns `hasTheme:false`
 * with empty styles for the default theme, so a member who hasn't customized renders
 * exactly as before. All values are derived from validated input (hex / enums / built
 * gradient) — there is no path for raw member CSS to reach the DOM.
 */
export function spotlightThemeStyles(theme: SpotlightTheme): SpotlightThemeStyles {
  const isDefault =
    !theme.layout && !theme.accent && !theme.surface && !theme.text && theme.bg.kind === 'none' &&
    theme.font.heading === 'sans' && theme.font.body === 'sans' &&
    theme.card.radius === 'lg' && theme.card.shadow === 'soft' && theme.card.style === 'solid'
  if (isDefault) return { hasTheme: false, wrapper: {}, card: {} }

  const wrapper: Record<string, string> = {}

  // Background: solid recolours the canvas; gradient paints over it.
  if (theme.bg.kind === 'solid') {
    wrapper['--color-canvas'] = theme.bg.color
  } else if (theme.bg.kind === 'gradient') {
    wrapper.backgroundImage = buildGradientCss(theme.bg.gradient)
    if (theme.bg.gradient.animated) {
      // Pan a deliberately oversized gradient via the global `spotlight-bg-pan` keyframe.
      wrapper.backgroundSize = '300% 300%'
      wrapper.animation = `spotlight-bg-pan ${theme.bg.gradient.speed}s ease infinite`
    }
  }

  // The background colour we derive readable text against: an explicit solid bg, else the
  // first gradient stop, else the surface (cards), else a neutral.
  const bgRef =
    theme.bg.kind === 'solid' ? theme.bg.color
    : theme.bg.kind === 'gradient' ? theme.bg.gradient.stops[0].color
    : theme.surface ?? '#ffffff'
  const textColor = theme.text ?? readableOn(bgRef)
  wrapper['--color-text'] = textColor
  // Muted/subtle ride the same hue at lower contrast — reuse the same colour (the page
  // uses opacity-bearing utilities sparingly); keeping them equal is safe and legible.
  wrapper['--color-text-muted'] = textColor
  wrapper['--color-text-subtle'] = textColor

  if (theme.surface) {
    wrapper['--color-surface'] = theme.surface
    wrapper['--color-surface-elevated'] = theme.surface
  }
  if (theme.accent) {
    wrapper['--color-primary'] = theme.accent
    wrapper['--color-primary-hover'] = theme.accent
    wrapper['--color-primary-strong'] = theme.accent
    wrapper['--color-primary-bg'] = withAlpha(theme.accent, 0.15)
    wrapper['--color-text-on-primary'] = readableOn(theme.accent)
  }

  const headingFont = FONT_BY_ID.get(theme.font.heading)
  const bodyFont = FONT_BY_ID.get(theme.font.body)
  if (bodyFont) wrapper.fontFamily = bodyFont

  // Card style as inline style on each card (so no-theme members keep their classes).
  const surfaceForCard = theme.surface ?? '#ffffff'
  const card: CSSProperties = {
    borderRadius: RADIUS_PX[theme.card.radius],
    boxShadow: SHADOW_CSS[theme.card.shadow],
  }
  if (theme.card.style === 'glass') {
    card.backgroundColor = withAlpha(surfaceForCard, 0.55)
    card.backdropFilter = 'blur(10px)'
    ;(card as Record<string, unknown>).WebkitBackdropFilter = 'blur(10px)'
  } else if (theme.surface) {
    card.backgroundColor = theme.surface
  }

  return { hasTheme: true, wrapper: wrapper as CSSProperties, card, headingFont, bodyFont }
}
