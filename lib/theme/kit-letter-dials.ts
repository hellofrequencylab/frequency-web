import { PLATFORM_POSTAL_LINE } from '@/lib/email-studio/postal'
import type { SiteStyle } from '@/lib/theme/site-style'
import { SERVICES_ACCENTS } from '@/lib/theme/services'
import type { ServicesKitEmailBrand } from '@/lib/theme/services-kit-email'
import { CYBERWITCH_ACCENTS } from '@/lib/theme/cyberwitch'
import type { CyberWitchKitEmailBrand } from '@/lib/theme/cyberwitch-kit-email'
import { MINDLESS_ACCENTS } from '@/lib/theme/mindless'
import type { MindlessKitEmailBrand } from '@/lib/theme/mindless-kit-email'
import { TRAVEL_ACCENTS } from '@/lib/theme/travel'
import { CELESTIAL_ACCENTS } from '@/lib/theme/celestial'
import { NEW_WORLD_ACCENTS } from '@/lib/theme/new-world'
import type { NewWorldKitEmailBrand } from '@/lib/theme/new-world-kit-email'

// THE SAVED SITE STYLE, READ FOR A KIT LETTER (LIVE-4898, lifted out of lib/crm/contact-ack-kits.ts). The contact receipt
// (LIVE-4897) and the gift receipt (lib/billing/kit-gift-receipt.ts) both dress a transactional mail in the Space's website
// theme, so both read the same dials the same way: a register, type voice, corners or accent follow the Space's saved site
// style when it is stored on preferences (style.dials, style.look); anything not stored keeps the kit's own default. An
// accent is honoured only when it names one of the theme's own swatches (by id or hex), or for the kits that take any hex.
// PURE: no IO.

/** Where a kit letter points and who it is from. */
export interface KitLetterLinks {
  spaceName: string
  siteUrl: string
  unsubscribeUrl: string
}

export const HEX6 = /^#[0-9a-f]{6}$/i

/** The theme swatch an accent dial names, by id or by hex; else null (the kit's own accent stands). */
export function swatch<T extends { accent: string }>(accent: string | undefined, presets: Record<string, T> | readonly (T & { id: string })[]): T | null {
  if (!accent) return null
  const want = accent.trim().toLowerCase()
  const list: Array<[string, T]> = Array.isArray(presets) ? presets.map((p) => [p.id, p] as [string, T]) : Object.entries(presets)
  return list.find(([id, p]) => id === want || p.accent.toLowerCase() === want)?.[1] ?? null
}

/** A site URL as a short label: no scheme, no trailing slash. */
export const siteLabel = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '')

/** The corners dial, or the kit's own. */
export const cornersOf = (style: SiteStyle) => style.look.corners ?? undefined

/** The Services family (Services, CyberWitch, Mindless) signs as `owner` and quotes its first word. A Space-sent mail has no
 *  owner's name, so it signs as the Space: the spaces are non-breaking so the whole name stands where the first name would. */
export const signer = (name: string) => name.replace(/ /g, '\u00a0')

/** Any #rrggbb accent dial, for the kits that take one. */
export const hexAccent = (style: SiteStyle): string | null => {
  const a = style.dials?.accent
  return a && HEX6.test(a) ? a : null
}

export function servicesBrand(style: SiteStyle, l: KitLetterLinks): ServicesKitEmailBrand {
  const s = swatch(style.dials?.accent, SERVICES_ACCENTS) ?? SERVICES_ACCENTS.tide
  const t = style.dials?.type
  const voice: 'charge' | 'caps' | 'editorial' | undefined = t === 'charge' || t === 'caps' || t === 'editorial' ? t : undefined
  return {
    name: l.spaceName, owner: signer(l.spaceName), postalLine: PLATFORM_POSTAL_LINE, siteUrl: l.siteUrl, siteLabel: siteLabel(l.siteUrl), unsubscribeUrl: l.unsubscribeUrl,
    accent: { fill: s.accent, text: s.text },
    register: style.dials?.register === 'day' ? 'day' : 'night',
    ...(voice ? { type: voice } : {}),
    corners: cornersOf(style),
  }
}

/** New World (LIVE-4931): the Services family's shape. A New World swatch (by id or hex) re-inks it; else Tide. Night unless
 *  the register dial says Day. */
export function newWorldBrand(style: SiteStyle, l: KitLetterLinks): NewWorldKitEmailBrand {
  const s = swatch(style.dials?.accent, NEW_WORLD_ACCENTS) ?? NEW_WORLD_ACCENTS.tide
  const t = style.dials?.type
  const voice: 'charge' | 'caps' | 'editorial' | undefined = t === 'charge' || t === 'caps' || t === 'editorial' ? t : undefined
  return {
    name: l.spaceName, owner: signer(l.spaceName), postalLine: PLATFORM_POSTAL_LINE, siteUrl: l.siteUrl, siteLabel: siteLabel(l.siteUrl), unsubscribeUrl: l.unsubscribeUrl,
    accent: { fill: s.accent, text: s.text },
    register: style.dials?.register === 'day' ? 'day' : 'night',
    ...(voice ? { type: voice } : {}),
    corners: cornersOf(style),
  }
}

export function cyberwitchBrand(style: SiteStyle, l: KitLetterLinks): CyberWitchKitEmailBrand {
  const s = swatch(style.dials?.accent, CYBERWITCH_ACCENTS) ?? CYBERWITCH_ACCENTS.hex
  return { name: l.spaceName, owner: signer(l.spaceName), postalLine: PLATFORM_POSTAL_LINE, siteUrl: l.siteUrl, siteLabel: siteLabel(l.siteUrl), unsubscribeUrl: l.unsubscribeUrl, accent: { fill: s.accent, text: s.text }, corners: cornersOf(style) }
}

export function mindlessBrand(style: SiteStyle, l: KitLetterLinks): MindlessKitEmailBrand {
  const s = swatch(style.dials?.accent, MINDLESS_ACCENTS) ?? MINDLESS_ACCENTS.yellow
  return { name: l.spaceName, owner: signer(l.spaceName), postalLine: PLATFORM_POSTAL_LINE, siteUrl: l.siteUrl, siteLabel: siteLabel(l.siteUrl), unsubscribeUrl: l.unsubscribeUrl, accent: { fill: s.accent, text: s.text }, corners: cornersOf(style) }
}

/** Travel: Day unless the register dial says Night; a Travel swatch or any hex re-inks it. */
export function travelLook(style: SiteStyle): { mode: 'day' | 'night'; accent: string | null } {
  const a = style.dials?.accent
  return {
    mode: style.dials?.register === 'night' ? 'night' : 'day',
    accent: swatch(a, TRAVEL_ACCENTS)?.accent ?? (a && HEX6.test(a) ? a : null),
  }
}

/** Celestial: a season swatch inks the letter; the gilt (or nothing) keeps the kit's own. */
export function celestialSeason(style: SiteStyle): 'spring' | 'summer' | 'autumn' | 'winter' | undefined {
  const s = swatch(style.dials?.accent, CELESTIAL_ACCENTS)
  return s && s.id !== 'gilt' ? (s.id as 'spring' | 'summer' | 'autumn' | 'winter') : undefined
}
