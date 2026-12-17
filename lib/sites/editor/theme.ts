import type { CSSProperties } from 'react'
import contract from './theme-contract.json'
import { MENSWORK_SEASONS, mensworkSeason, mensworkAccentVars } from '@/lib/theme/menswork'
import { WILDHEART_SEASONS, wildheartAccentVars } from '@/lib/theme/wildheart'
import { seasonOf } from '@/lib/theme/astrology-wheel'
import { networkAccentVars } from '@/lib/theme/network'
import { networkKitAccentVars } from '@/lib/theme/network-kit'
import { templeAccentVars } from '@/lib/theme/temple'
import { templeKitAccentVars } from '@/lib/theme/temple-kit'
import { midnightAccentVars } from '@/lib/theme/midnight'
import { designerAccentVars } from '@/lib/theme/designer'
import { freeHumanAccentVars } from '@/lib/theme/free-human'
import { newWorldAccentVars } from '@/lib/theme/new-world'
import { cyberwitchAccentVars } from '@/lib/theme/cyberwitch'
import { mindlessAccentVars } from '@/lib/theme/mindless'
import { aidenTyackAccentVars } from '@/lib/theme/aiden-tyack'
import { craftsmanAccentVars } from '@/lib/theme/craftsman'
import { juvAccentVars } from '@/lib/theme/jack-up-the-vibe'
import { servicesAccentVars } from '@/lib/theme/services'
import { travelOwnerAccentVars } from '@/lib/theme/travel-accent'
import type { WebsiteTheme } from './state'

/** The `--font-*` variables next/font registers for each theme's display, body and mono (label) faces.
 *  Bold's and Frequency's ride the root layout (app/layout.tsx); Wildheart's load on its own website
 *  (components/sites/wildheart-fonts.ts), Network's on its own (components/sites/network-fonts.ts) and
 *  Temple's on its own (components/sites/temple-fonts.ts), so
 *  anywhere else they fall back to the contract's named faces. */
export const WEBSITE_THEME_FONT_VARS: Record<WebsiteTheme, [display: string, body: string, mono: string]> = {
  Menswork: ['sofia-xc', 'barlow', 'plex-mono'],
  DAWN: ['anton', 'nunito', 'geist-mono'],
  Midnight: ['mn-bodoni', 'mn-geist', 'mn-marcellus'],
  Wildheart: ['wh-fell', 'wh-garamond', 'wh-hanken'],
  Network: ['nw-bricolage', 'nw-outfit', 'nw-outfit'],
  NetworkKit: ['nk-bricolage', 'nk-outfit', 'nk-outfit'],
  Temple: ['tp-branch', 'tp-jost', 'tp-marcellus'],
  TempleKit: ['tp-marcellus', 'tp-jost', 'tp-jost'],
  Designer: ['dz-cormorant', 'dz-jost', 'dz-jost'],
  FreeHuman: ['fh-cormorant', 'fh-hanken', 'fh-marcellus'],
  Services: ['sv-bricolage', 'sv-bricolage', 'sv-mono'],
  NewWorld: ['nw-unbounded', 'nw-hanken', 'nw-hanken'],
  CyberWitch: ['cw-gothic', 'cw-spectral', 'cw-spectral'],
  Mindless: ['ml-paint', 'ml-archivo', 'ml-archivo'],
  AidenTyack: ['at-display', 'at-body', 'at-body'],
  Craftsman: ['at-display', 'at-body', 'at-body'],
  DanielTyack: ['dt-display', 'dt-body', 'dt-body'],
  CopperArmory: ['ca-display', 'ca-body', 'ca-body'],
  Alloy: ['al-title', 'al-body', 'al-display'],
  JackUpTheVibe: ['juv-heading', 'juv-body', 'juv-display'],
  Travel: ['tv-display', 'tv-body', 'tv-body'],
  Meld: ['meld-display', 'meld-sans', 'meld-sans'],
  CoWork: ['meld-display', 'meld-sans', 'meld-sans'],
  HeartsOnFire: ['hof-display', 'hof-body', 'hof-mono'],
  CelestialTable: ['ct-display', 'ct-display', 'ct-sans'],
  Celestial: ['ct-display', 'ct-display', 'ct-sans'],
  Shear: ['shk-display', 'shk-sans', 'shk-sans'],
  Boutique: ['btq-display', 'btq-sans', 'btq-sans'],
}

export function websiteThemeVars(theme: WebsiteTheme, brandAccent?: string | null, date = new Date()): CSSProperties {
  const tokens: Record<string, string> = {}
  for (const [key, value] of Object.entries(contract.themes[theme])) if (typeof value === 'string') tokens[key] = value
  if (theme === 'Menswork') {
    tokens['--th-season'] = MENSWORK_SEASONS[mensworkSeason(date)]
  }
  if (theme === 'Wildheart') {
    tokens['--th-season'] = WILDHEART_SEASONS[seasonOf(date)].fill
  }
  const hexAccent = typeof brandAccent === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(brandAccent)
  // Each skinned theme measures the owner's accent with its own rules; the house themes only take a hex.
  const accent = theme === 'Wildheart' ? wildheartAccentVars(brandAccent) : theme === 'Network' ? networkAccentVars(brandAccent) : theme === 'NetworkKit' ? networkKitAccentVars(brandAccent) : theme === 'Temple' ? templeAccentVars(brandAccent) : theme === 'TempleKit' ? templeKitAccentVars(brandAccent) : theme === 'Midnight' ? midnightAccentVars(brandAccent) : theme === 'Designer' ? designerAccentVars(brandAccent) : theme === 'FreeHuman' ? freeHumanAccentVars(brandAccent) : theme === 'CyberWitch' ? cyberwitchAccentVars(brandAccent) : theme === 'Mindless' ? mindlessAccentVars(brandAccent) : theme === 'AidenTyack' ? aidenTyackAccentVars(brandAccent) : theme === 'Craftsman' ? craftsmanAccentVars(brandAccent) : theme === 'DanielTyack' ? null : theme === 'JackUpTheVibe' ? juvAccentVars(brandAccent) : theme === 'NewWorld' ? newWorldAccentVars(brandAccent) : theme === 'Services' ? servicesAccentVars(brandAccent) : theme === 'Menswork' || hexAccent ? mensworkAccentVars(brandAccent) : null
  if (accent) {
    tokens['--th-accent'] = accent['--color-primary']!
    tokens['--th-accent-text'] = accent['--color-primary-strong']!
    tokens['--th-on-accent'] = accent['--color-text-on-primary']!
  }
  // Travel's own skin reads the owner's accent through --tv-owner-* (lib/theme/travel-accent.ts, LIVE-3570).
  if (theme === 'Travel') Object.assign(tokens, travelOwnerAccentVars(brandAccent) ?? {})
  // The theme's own accent under a name the editor sheet keeps (.we-shell re-declares --th-accent for its chrome).
  if (tokens['--th-accent']) tokens['--ed-accent'] = tokens['--th-accent']
  // next/font registers generated family names. Bind the handoff's named faces
  // to those same local font variables, retaining the contract as the fallback.
  const fonts = WEBSITE_THEME_FONT_VARS[theme]
  for (const [index, role] of ['display', 'body', 'mono'].entries()) tokens[`--th-${role}-render`] = `var(--font-${fonts[index]}, ${tokens[`--th-${role}`]})`
  return { ...tokens, ...contract.derived } as CSSProperties
}

// All aliases point at the active website tokens, including shared FieldForm controls.
export const WEBSITE_TOKEN_CSS = `
[data-website-theme]{
 --color-canvas:var(--th-bg);--color-marketing-canvas:var(--th-bg);
 --color-surface:var(--th-surface);--color-surface-elevated:var(--th-raised);
 --color-border:var(--th-hairline);--color-border-strong:var(--th-muted);
 --color-text:var(--th-text);--color-text-muted:var(--th-secondary);--color-text-subtle:var(--th-muted);
 --color-primary:var(--th-accent);--color-primary-hover:var(--th-accent);--color-primary-strong:var(--th-accent-text);
 --color-primary-bg:color-mix(in srgb,var(--th-accent) 14%,transparent);--color-text-on-primary:var(--th-on-accent);
 --font-display:var(--th-display-render);--font-body:var(--th-body-render);--font-mono:var(--th-mono-render);
 background:var(--th-bg);color:var(--th-text);font-family:var(--th-body-render);
}
[data-website-theme] .hs-root{background:var(--th-bg);color:var(--th-text)}
[data-website-theme] .hs-h1,[data-website-theme] .hs-h2{font-family:var(--th-display-render);font-weight:var(--th-dw)}
`
