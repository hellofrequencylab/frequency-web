// PER-SPACE EMAIL PALETTE (Email in the Business CRM, P1 · deliverable 1).
//
// A business Space's emails should read in the Space's OWN brand, not the platform amber. This module is the
// pure resolver that turns a Space (its picked brand accent + any operator-tuned overrides) into the concrete
// `EmailColors` hex set the email renderer / shell paint with. It is the single seam the Marketing editor,
// its live preview, the send compile, and the Email-style settings surface all read, so a Space's emails and
// the editor that authors them always agree on the palette.
//
// LAYERING (per-field, lowest wins to highest):
//   1. DEFAULT_EMAIL_COLORS   — the warm DAWN email palette (the platform default, always the base).
//   2. brand-derived          — the Space's `brand_accent` mapped onto the PRIMARY family (button / link /
//                               eyebrow ink), when the accent is a hex the owner picked.
//   3. operator override      — the Email-style settings surface (spaces.preferences.emailStyle), a sparse
//                               per-field hex map the owner tuned. The PER-EMAIL override still wins at RENDER
//                               time (a block's own `style` beats the doc palette), so this is only the SEED.
//
// PURE + framework-free (no React / Supabase / Next imports): trivially unit-testable and safe to import from a
// Server Component, a server action, and a client editor alike. Every returned value is a literal 6-digit hex,
// because a mail client cannot resolve CSS variables (mirrors lib/email-studio/render.ts DEFAULT_EMAIL_COLORS).

import { DEFAULT_EMAIL_COLORS, type EmailColors } from '@/lib/email-studio/render'
import type { EmailBrand } from '@/lib/email-studio/shell'
import { emailSurface } from '@/lib/theme/surface'
import { readMegaTheme } from '@/lib/theme/mega-theme'
import type { ThemeSurface } from '@/lib/theme/surface-vars'
import { contrastRatio } from '@/lib/spaces/accent'

/** A 6-digit hex (`#rrggbb`). The only shape the brand color picker emits and the only shape this module
 *  derives from or stores, so the client, the server gate, and the renderer agree. */
const HEX = /^#[0-9a-fA-F]{6}$/

/** The keys of EmailColors an operator may override on the Email-style surface (every slot the renderer
 *  reads). A sparse subset of these persists to `preferences.emailStyle`; absent = "use the brand-derived /
 *  default value for this slot". */
export const EMAIL_COLOR_KEYS: readonly (keyof EmailColors)[] = [
  'canvas',
  'surface',
  'surfaceElevated',
  'border',
  'text',
  'muted',
  'subtle',
  'primary',
  'primaryStrong',
  'primaryBg',
  'onPrimary',
  'success',
  'info',
  'danger',
]

/** A sparse operator override of the email palette (spaces.preferences.emailStyle): each present key is a
 *  6-digit hex that wins over the brand-derived / default value for that slot. */
export type SpaceEmailStyle = Partial<Record<keyof EmailColors, string>>

// ── hex math (pure; the email renderer needs real hex, not CSS color-mix) ────────────────────────────────────

/** Parse a `#rrggbb` to its [r,g,b] channels (0..255), or null when it is not a strict 6-digit hex. */
function channels(hex: string): [number, number, number] | null {
  if (!HEX.test(hex)) return null
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
}

/** Clamp to a 0..255 byte and format one channel as a 2-digit hex. */
function toHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
}

/** Mix a hex toward a target color by `amount` (0..1 of the target). `amount` 0 returns the source, 1 the
 *  target. Used to darken (toward black) and tint (toward white). Pure. */
function mix(hex: string, target: [number, number, number], amount: number): string {
  const c = channels(hex)
  if (!c) return hex
  const [r, g, b] = c
  const [tr, tg, tb] = target
  return `#${toHexByte(r + (tr - r) * amount)}${toHexByte(g + (tg - g) * amount)}${toHexByte(b + (tb - b) * amount)}`
}

const BLACK: [number, number, number] = [0, 0, 0]
const WHITE: [number, number, number] = [255, 255, 255]

/** Readable ink to sit ON a hex accent: near-black on a light accent, white on a dark one, by sRGB relative
 *  luminance (the WCAG 0.2126/0.7152/0.0722 weighting; 0.179 is the black/white crossover). Mirrors the app
 *  accent's `readableTextOn` (lib/spaces/accent.ts) so a Space's email button ink matches its on-page button. */
function readableTextOn(hex: string): string {
  const c = channels(hex)
  if (!c) return DEFAULT_EMAIL_COLORS.onPrimary
  const lin = (v: number) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  const [r, g, b] = c
  const luminance = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
  return luminance > 0.179 ? '#141414' : '#ffffff'
}

/**
 * The PRIMARY family a Space's brand accent contributes to the email palette. Derived ONLY from a hex accent
 * (the owner's picked brand color); a token accent (a DAWN palette name like `--color-signal`) has no email
 * hex here, so it contributes nothing and the default amber primary stands. Pure + total.
 *
 * primary       = the accent itself.
 * primaryStrong = 28% toward black (the pressed / eyebrow-ink shade; mirrors accent.ts `-strong`).
 * primaryBg     = 88% toward white (a soft opaque tint that reads on the email surface, not a translucent CSS
 *                 mix — an email needs a real hex).
 * onPrimary     = the luminance-picked readable ink for a button filled with the accent.
 */
export function brandEmailColors(brandAccent: string | null | undefined, dark = false): SpaceEmailStyle {
  if (!brandAccent || !HEX.test(brandAccent)) return {}
  // On a dark ground the accent text shade goes lighter (links on black) and the soft fill goes deeper.
  return {
    primary: brandAccent,
    primaryStrong: dark ? mix(brandAccent, WHITE, 0.3) : mix(brandAccent, BLACK, 0.28),
    primaryBg: dark ? mix(brandAccent, BLACK, 0.84) : mix(brandAccent, WHITE, 0.88),
    onPrimary: readableTextOn(brandAccent),
  }
}

/** The email palette a themed ground gives: the surface's literals mapped onto every EmailColors slot. The
 *  base a Space on that theme seeds from, in place of the warm DAWN default. Pure. */
function surfaceEmailColors(s: ThemeSurface): EmailColors {
  return {
    canvas: s.canvas,
    surface: s.raised,
    surfaceElevated: s.elevated,
    border: s.border,
    text: s.text,
    heading: s.text,
    muted: s.muted,
    subtle: s.subtle,
    primary: s.accent.accent,
    primaryStrong: s.accent.text,
    primaryBg: s.accent.bg,
    onPrimary: s.accent.on,
    ...s.semantic,
  }
}

/** The base palette for a Space: its Mega Theme's ground when it owns one, else the DAWN default. */
function basePalette(preferences: unknown): { colors: EmailColors; dark: boolean } {
  const surface = emailSurface(preferences)
  return surface ? { colors: surfaceEmailColors(surface), dark: surface.dark } : { colors: DEFAULT_EMAIL_COLORS, dark: false }
}

/** Read + validate the operator's persisted email-style override from a raw `spaces.preferences` blob. Tolerant
 *  of any shape: a tampered / stale value is dropped, never thrown. Only strict 6-digit hex values for known
 *  EmailColors keys survive. PURE. */
export function readSpaceEmailStyle(preferences: unknown): SpaceEmailStyle {
  if (!preferences || typeof preferences !== 'object' || Array.isArray(preferences)) return {}
  const node = (preferences as Record<string, unknown>).emailStyle
  if (!node || typeof node !== 'object' || Array.isArray(node)) return {}
  const raw = node as Record<string, unknown>
  const out: SpaceEmailStyle = {}
  for (const key of EMAIL_COLOR_KEYS) {
    const v = raw[key]
    if (typeof v === 'string' && HEX.test(v)) out[key] = v
  }
  return out
}

/** Sanitize a client-supplied email-style bag down to a safe, sparse override (never trust the wire). Returns
 *  an empty object when nothing survives (the caller clears the node). PURE + total. */
export function sanitizeSpaceEmailStyle(raw: unknown): SpaceEmailStyle {
  return readSpaceEmailStyle({ emailStyle: raw })
}

/** Compute the next `preferences` blob for an email-style change. Non-destructive: only the `emailStyle` node
 *  is written, every other key preserved. An empty override CLEARS the node (back to brand-derived / default).
 *  PURE. Mirrors nextHeroPreferences (lib/spaces/hero-config.ts). */
export function nextEmailStylePreferences(
  current: Record<string, unknown>,
  style: SpaceEmailStyle,
): Record<string, unknown> {
  if (Object.keys(style).length === 0) {
    const { emailStyle: _drop, ...rest } = current
    void _drop
    return rest
  }
  return { ...current, emailStyle: style }
}

/** The minimal Space shape this resolver reads (so callers can pass a full `Space` or a lightweight stub). */
interface SpaceEmailColorInput {
  brandAccent?: string | null
  preferences?: unknown
}

/**
 * THE RESOLVER. The concrete `EmailColors` a Space's emails seed from: DEFAULT_EMAIL_COLORS, with the Space's
 * brand accent mapped onto the primary family, with the operator's Email-style override on top. Per-FIELD
 * fallback throughout (an absent brand-derived or override slot keeps the default). Every value is a literal
 * hex. PURE + total, so the editor, the live preview, and the send compile always paint the same palette.
 */
export function spaceEmailColors(space: SpaceEmailColorInput | null | undefined): EmailColors {
  return { ...spaceEmailColorDefaults(space), ...readSpaceEmailStyle(space?.preferences) }
}

/** The brand-derived seed the Email-style surface resets a field back TO (default with the brand primary family
 *  folded in, but NO operator override). So "reset" returns a slot to its brand default, not the operator's
 *  last tuned value. PURE. */
export function spaceEmailColorDefaults(space: SpaceEmailColorInput | null | undefined): EmailColors {
  const base = basePalette(space?.preferences)
  return readableEmailColors({ ...base.colors, ...brandEmailColors(space?.brandAccent, base.dark) }, base.dark)
}

/** WCAG AA for body-size words. */
const AA = 4.5

/** `fg` nudged toward `toward` in tenths until it reads at `min` on `bg`; unchanged when it already does or when
 *  either side is not a plain hex (a translucent theme line is left alone). Pure. */
function readableOn(fg: string, bg: string, toward: [number, number, number], min = AA): string {
  if (!HEX.test(fg) || !HEX.test(bg) || contrastRatio(fg, bg) >= min) return fg
  for (let step = 1; step <= 10; step++) {
    const next = mix(fg, toward, step / 10)
    if (contrastRatio(next, bg) >= min) return next
  }
  return fg
}

/** EMAIL-238: every block reads on every theme. A theme's accent ink or its quietest grey can sit a shade under AA
 *  on its own card (the accent links on Temple, Craftsman and Celestial, the footer grey on Shear and Boutique), and
 *  a Space's picked accent can too. The defaults are nudged just far enough to read, toward the theme's own ink, so
 *  the look stays the theme's, and a button label that would not read takes the readable ink. An owner's own Email-style colors are never changed. Pure. */
function readableEmailColors(c: EmailColors, dark: boolean): EmailColors {
  const ink = channels(c.text) ?? (dark ? WHITE : BLACK)
  const deep = dark ? WHITE : BLACK
  const onBoth = (fg: string) => readableOn(readableOn(fg, c.surface, ink), c.canvas, ink)
  return {
    ...c,
    primaryStrong: readableOn(c.primaryStrong, c.surface, deep),
    // A button label is large, bold UI text: 3:1 is its floor (New World's white on Tide sat at 2.9).
    onPrimary: HEX.test(c.onPrimary) && HEX.test(c.primary) && contrastRatio(c.onPrimary, c.primary) < 3 ? readableTextOn(c.primary) : c.onPrimary,
    muted: readableOn(c.muted, c.surface, ink),
    subtle: onBoth(c.subtle),
  }
}

interface SpaceEmailBrandInput extends SpaceEmailColorInput {
  name: string
  brandName?: string | null
  brandLogoUrl?: string | null
}

/** The email BRAND for a Space: its own palette (spaceEmailColors), wordmark, and logo, so a Space's emails
 *  render in the Space's identity, not the platform default. An http(s) logo only (a mail client cannot load a
 *  relative or data URL reliably). Shared by the Studio drafts, the plain-text campaign composer, the
 *  scheduled-send cron and the drip cron (EMAIL-024). PURE. */
export function spaceEmailBrand(space: SpaceEmailBrandInput): EmailBrand {
  const logoUrl = typeof space.brandLogoUrl === 'string' && /^https?:\/\//.test(space.brandLogoUrl)
    ? space.brandLogoUrl
    : undefined
  return {
    colors: spaceEmailColors(space),
    wordmark: space.brandName ?? space.name,
    logoUrl,
    // Bold's email has square corners (its design: radius 0; no clip-path survives a mail client).
    ...(readMegaTheme(space.preferences).theme === 'bold' ? { square: true } : {}),
    // Wildheart's email wears a serif wordmark and the petal corner (its design: one square corner among rounded ones).
    ...(readMegaTheme(space.preferences).theme === 'wildheart' ? { serif: true } : {}),
    // EMAIL-225 (D9): the Space's heading face and sign-off, from Email settings.
    ...emailVoiceBrand(readSpaceEmailVoice(space.preferences)),
  }
}

/** EMAIL-238: what the email writer paints its Theme look with, read off the same brand the send uses, so every
 *  block on the page wears the Space's theme colors, corners and heading face. Pure. */
export function emailEditorPaint(brand: EmailBrand) {
  const c = brand.colors ?? DEFAULT_EMAIL_COLORS
  return {
    canvas: c.canvas,
    surface: c.surface,
    text: c.text,
    heading: c.heading ?? c.text,
    muted: c.muted,
    border: c.border,
    accent: c.primary,
    onAccent: c.onPrimary,
    accentInk: c.primaryStrong,
    accentSoft: c.primaryBg,
    ...(brand.square ? { square: true } : {}),
    ...(brand.serif ? { serif: true } : {}),
    ...(brand.headingFont === 'sans' ? { sansHeadings: true } : {}),
  }
}

/** EMAIL-225 (D9 "Heading font" / "Sign-off"): how this Space's emails read, kept at spaces.preferences.emailVoice. */
export interface SpaceEmailVoice {
  headingFont: 'display' | 'sans'
  signOff: string
}

export const MAX_SIGN_OFF = 200

/** Read the Space's email voice from a raw preferences blob. Tolerant of any shape. PURE. */
export function readSpaceEmailVoice(preferences: unknown): SpaceEmailVoice {
  const node = preferences && typeof preferences === 'object' && !Array.isArray(preferences) ? (preferences as Record<string, unknown>).emailVoice : null
  const raw = node && typeof node === 'object' && !Array.isArray(node) ? (node as Record<string, unknown>) : {}
  return sanitizeSpaceEmailVoice(raw)
}

/** Sanitize a client-supplied voice (never trust the wire): a known heading face, a trimmed sign-off of at most two
 *  lines and MAX_SIGN_OFF characters with no markup characters. PURE + total. */
export function sanitizeSpaceEmailVoice(raw: unknown): SpaceEmailVoice {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  const headingFont = r.headingFont === 'sans' ? 'sans' : 'display'
  const signOff = typeof r.signOff === 'string'
    ? r.signOff.replace(/[<>]/g, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 2).join('\n').slice(0, MAX_SIGN_OFF)
    : ''
  return { headingFont, signOff }
}

/** The EmailBrand keys a voice sets; nothing for the defaults, so an unchanged Space renders exactly as before. PURE. */
function emailVoiceBrand(v: SpaceEmailVoice): Pick<EmailBrand, 'headingFont' | 'signOff'> {
  return { ...(v.headingFont === 'sans' ? { headingFont: 'sans' as const } : {}), ...(v.signOff ? { signOff: v.signOff } : {}) }
}

/** The next preferences blob for a voice change: only `emailVoice` is written; the defaults clear it. PURE. */
export function nextEmailVoicePreferences(current: Record<string, unknown>, voice: SpaceEmailVoice): Record<string, unknown> {
  if (voice.headingFont === 'display' && !voice.signOff) {
    const { emailVoice: _drop, ...rest } = current
    void _drop
    return rest
  }
  return { ...current, emailVoice: voice }
}
