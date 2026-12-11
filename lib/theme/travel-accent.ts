// THE OWNER'S ACCENT ON A TRAVEL SITE (LIVE-3570). The Travel token sheet (lib/theme/travel.ts) is the design export line for line,
// so its lagoon is fixed there; and the Travel skin re-points --color-primary at its own coral, so the AccentScope accent never
// reached a Travel page. This is the one bridge: an owner who picks Coral, Gold or any hex gets `--tv-owner-*` vars on the
// theme's wrapper, and TRAVEL_OWNER_ACCENT_CSS (loaded after the tokens) makes the theme's accent, links and focus ring read
// them, Day and Night, with the lagoon as the fallback. The deep bands keep their gold, as the design draws them. Lagoon, or no
// accent, adds nothing, so the default page is the export exactly.
// PURE: no React, no Supabase.
import { contrastRatio } from '@/lib/spaces/accent'
import { TRAVEL_ACCENTS } from '@/lib/theme/travel'

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
const DAY_CANVAS = '#FAF4EC'
const NIGHT_CANVAS = '#0C2624'
const READABLE = 4.5

/** Each preset's shade for text and marks on Day paper and on the Night sea (the design's own lifted inks). */
const PRESET_SHADES: Record<string, { day: string; night: string }> = {
  coral: { day: '#A93320', night: '#FF8A6E' },
  gold: { day: '#8A5F08', night: '#F0BF52' },
}

const full = (hex: string) => (hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex).toUpperCase()

function mix(hex: string, toward: number, t: number): string {
  const n = parseInt(hex.slice(1), 16)
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(c * (1 - t) + toward * t))
  return '#' + ch.map((c) => c.toString(16).padStart(2, '0')).join('').toUpperCase()
}

/** The hex, darkened (toward black) or lifted (toward white) in 5% steps until it reads at 4.5:1 on the ground. */
function readableOn(hex: string, ground: string, toward: number): string {
  for (let t = 0; t <= 1; t += 0.05) {
    const c = mix(hex, toward, t)
    if (contrastRatio(c, ground) >= READABLE) return c
  }
  return toward === 0 ? '#000000' : '#FFFFFF'
}

/** The inline vars a Travel wrapper carries for the owner's accent, or null for Lagoon / no accent (the export as drawn). */
export function travelOwnerAccentVars(brandAccent: string | null | undefined): Record<string, string> | null {
  const raw = brandAccent?.trim() ?? ''
  const preset = TRAVEL_ACCENTS.find((a) => a.id === raw.toLowerCase() || a.accent === (HEX.test(raw) ? full(raw) : ''))
  if (preset?.id === 'lagoon') return null
  const shades = preset ? PRESET_SHADES[preset.id] : HEX.test(raw) ? { day: readableOn(full(raw), DAY_CANVAS, 0), night: readableOn(full(raw), NIGHT_CANVAS, 255) } : null
  if (!shades) return null
  return {
    '--tv-owner-accent': shades.day,
    '--tv-owner-accent-soft': `color-mix(in srgb, ${shades.day} 14%, ${DAY_CANVAS})`,
    '--tv-owner-accent-night': shades.night,
    '--tv-owner-accent-night-soft': `color-mix(in srgb, ${shades.night} 16%, transparent)`,
  }
}

/** The bridge, scoped to any Travel root selector (the live `[data-house-theme="travel"]`, the editor's `[data-website-theme="Travel"]`). */
export function travelOwnerAccentCss(root: string): string {
  return `
${root}{--tv-accent:var(--tv-owner-accent,var(--tv-lagoon-700));--tv-accent-soft:var(--tv-owner-accent-soft,var(--tv-lagoon-100));--tv-text-link:var(--tv-owner-accent,var(--tv-lagoon-700));--tv-focus-ring:var(--tv-owner-accent,var(--tv-lagoon-500))}
${root}[data-time="night"],${root} [data-time="night"]{--tv-accent:var(--tv-owner-accent-night,#5FD0CC);--tv-accent-soft:var(--tv-owner-accent-night-soft,rgba(95,208,204,.16));--tv-text-link:var(--tv-owner-accent-night,#7FDCD7);--tv-focus-ring:var(--tv-owner-accent-night,#7FDCD7)}
${root}[data-ground="deep"],${root} [data-ground="deep"]{--tv-accent:var(--tv-gold-400);--tv-accent-soft:rgba(240,191,82,.16);--tv-text-link:var(--tv-sand-50);--tv-focus-ring:var(--tv-gold-400)}
`
}

export const TRAVEL_OWNER_ACCENT_CSS = travelOwnerAccentCss('[data-house-theme="travel"]')
