import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MEGA_THEMES } from '@/lib/theme/mega-theme'
import { isPrivateTheme } from '@/lib/theme/site-style'
import { THEME_ASSET_SLOTS, THEME_LIBRARY, themeAssetPath, themeCatalogFacts, themeIdFromSlug, themePagePath, themeSurfaceStatus } from './library'
import { THEME_ASSETS_READY } from './library-assets'

describe('theme library', () => {
  it('has one entry per Mega Theme that is offered, in the same order (the earlier network and temple themes are not)', () => {
    // Free Human, Services, New World and CyberWitch joined 2026-11-18 (Mindless followed 2026-11-19, owner: "use frequency pics in the mindless them.") (owner: "Every theme should have a full, standardized design system").
    // Private themes are never in the library (owner 2026-11-22: "themes for different sites, that won't go in the public system"): the
    // three it always left out (Default, Network, Temple) are private, and so is every theme added to PRIVATE_THEME_SITES since.
    expect(THEME_LIBRARY.map((t) => t.id)).toEqual(MEGA_THEMES.map((t) => t.id).filter((id) => !isPrivateTheme(id)))
  })
  it('keeps every tagline to 70 characters and every surface listed once', () => {
    for (const t of THEME_LIBRARY) {
      expect(t.tagline.length).toBeLessThanOrEqual(70)
      expect(t.surfaces.map((s) => s.id)).toEqual(['spotlight', 'website', 'email', 'space'])
    }
  })
  it('never promises a website theme on the Space page beyond fonts and accent', () => {
    for (const t of THEME_LIBRARY) expect(t.surfaces.find((s) => s.id === 'space')!.carries).toMatch(/fonts, your accent/)
  })
  it('gives every theme one address, and the three renamed ones their own (Nocturne, Network and Temple)', () => {
    const paths = THEME_LIBRARY.map((t) => themePagePath(t.id))
    expect(new Set(paths).size).toBe(paths.length)
    expect(themePagePath('midnight')).toBe('/themes/nocturne')
    expect(themePagePath('network-kit')).toBe('/themes/network')
    expect(themePagePath('temple-kit')).toBe('/themes/temple')
    // The earlier temple theme has no page: its address belongs to the Temple Theme Kit.
    expect(themeIdFromSlug('temple')).toBe('temple-kit')
    expect(themeIdFromSlug('temple-kit')).toBeNull()
    for (const t of THEME_LIBRARY) expect(t.id === 'midnight' ? null : themeIdFromSlug(themePagePath(t.id).slice('/themes/'.length)), t.id).toBe(t.id === 'midnight' ? null : t.id)
  })
  it('lists a picture exactly when its file exists', () => {
    for (const t of THEME_LIBRARY) {
      for (const s of THEME_ASSET_SLOTS) {
        const key = `${t.id}/${s.slot}`
        expect(THEME_ASSETS_READY.has(key), key).toBe(existsSync(`public${themeAssetPath(t.id, s.slot)}`))
      }
    }
    if (existsSync('public/themes')) expect(readdirSync('public/themes').filter((d) => !THEME_LIBRARY.some((t) => t.id === d))).toEqual([])
  })
})

// LIVE-1866: the catalog reads the manifests.
describe('themeCatalogFacts', () => {
  it('answers readiness from the manifest library entry and both registers from a supported register dial', () => {
    expect(themeCatalogFacts('wildheart')).toEqual({ ready: { spotlight: true, website: true, email: true, space: true }, registers: null })
    expect(themeCatalogFacts('new-world')).toEqual({ ready: { spotlight: true, website: true, email: true, space: true }, registers: 'both' })
    expect(themeCatalogFacts('midnight')?.ready).toEqual({ spotlight: true, website: true, email: true, space: true })
  })
  it('agrees with the library for every theme that has an entry, and knows nothing about an id with no manifest', () => {
    for (const t of THEME_LIBRARY) expect(themeCatalogFacts(t.id)?.ready, t.id).toEqual(Object.fromEntries(t.surfaces.map((s) => [s.id, s.status === 'ready'])))
    expect(themeCatalogFacts('nope')).toBeNull()
  })
})

// LIVE-3095: every theme page badge reads themeSurfaceStatus, the manifest's own answer, and the shared feature page and New World
// page never hard-code Ready. Bold and Wildheart are ready on all four: the four-part guard holds their Spotlight layouts and
// kit email set (LIVE-2357, LIVE-2359).
describe('themeSurfaceStatus', () => {
  it('answers each surface from the manifest, soon for an unknown id', () => {
    for (const t of THEME_LIBRARY) for (const s of t.surfaces) expect(themeSurfaceStatus(t.id, s.id), `${t.id} ${s.id}`).toBe(s.status)
    expect(themeSurfaceStatus('nope', 'website')).toBe('soon')
  })
  it('is what the theme pages read, never a hard-coded Ready', () => {
    const feature = readFileSync('components/frequency/site/pages/themes/frequency-theme-feature.tsx', 'utf8')
    expect(feature).toMatch(/themeSurfaceStatus\(theme,/)
    expect(feature).not.toMatch(/className="nwf-st ready">Ready</)
    expect(readFileSync('components/frequency/site/pages/themes/frequency-new-world.tsx', 'utf8')).not.toMatch(/site: 'ready', spotlight: 'ready'/)
  })
})
