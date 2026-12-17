import { describe, expect, it } from 'vitest'
import { contrastRatio } from '@/lib/spaces/accent'
import { BOUTIQUE_ACCENTS, BOUTIQUE_PALETTE, BOUTIQUE_SURFACE, boutiqueAccentId, boutiqueAccentVars, boutiqueScheme } from '@/lib/theme/boutique'
import { SHEAR_PALETTE } from '@/lib/theme/shear'
import { BOUTIQUE_CSS } from '@/components/sites/boutique-css'
import { WEBSITE_THEMES_LIVE } from '@/lib/sites/editor/state'
import { BOUTIQUE_CHROME_COPY, boutiqueFooterColumns, boutiqueNavLinks } from '@/components/sites/boutique-chrome'
import { boutiqueSiteKit } from '@/lib/sites/kits/boutique-site'
import { presentationDefault } from '@/components/sites/presentation'
import { isThemeFeatureId, THEME_FEATURES } from '@/lib/themes/theme-feature-data'

// THE BOUTIQUE THEME (owner 2026-12-16): the public twin of the private Shear theme. Same measured families and grounds on its own
// root and --btq-* tokens, the same skin signature, a wordmark lockup instead of a studio's mark, and a neutral ten-page kit with no
// real studio's names, links, photos or prices.

describe('Boutique theme', () => {
  it('has a live render and keeps Shear’s palette line for line', () => {
    expect(WEBSITE_THEMES_LIVE.has('Boutique')).toBe(true)
    expect(BOUTIQUE_PALETTE).toEqual(SHEAR_PALETTE)
  })

  it('draws the full theme page Craftsman and Alloy have, with a Linen and Evening switch (LIVE-4488)', () => {
    expect(isThemeFeatureId('boutique')).toBe(true)
    expect(THEME_FEATURES.boutique.night).toBe(true)
    expect(THEME_FEATURES.boutique.registerNotes).toEqual(['Linen', 'Evening'])
  })

  it('keeps every family readable: the label on the fill and the accent text on its ground pass AA in both registers', () => {
    for (const [id, f] of Object.entries(BOUTIQUE_ACCENTS)) {
      expect(contrastRatio(f.day.on, f.day.accent), `${id} linen button`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(f.night.on, f.night.accent), `${id} evening button`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(f.day.text, BOUTIQUE_PALETTE.bg), `${id} linen text`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(f.night.text, BOUTIQUE_PALETTE.nightBg), `${id} evening text`).toBeGreaterThanOrEqual(4.5)
    }
    expect(contrastRatio(BOUTIQUE_SURFACE.onSolid, BOUTIQUE_SURFACE.solid), 'mail button').toBeGreaterThanOrEqual(4.5)
  })

  it('names the family an accent is, sage when none is set, custom for any other colour', () => {
    expect(boutiqueScheme(null)).toBe('sage')
    expect(boutiqueScheme('#94573F')).toBe('clay')
    expect(boutiqueAccentId('#a6bb98')).toBe('sage')
    expect(boutiqueScheme('#123456')).toBe('custom')
    expect(boutiqueAccentVars(null)['--color-primary']).toBe('#556650')
    expect(boutiqueAccentVars('#F5E9A0')['--color-text-on-primary']).toBe(BOUTIQUE_PALETTE.ink)
  })

  it('scopes the whole skin to its own root and never touches Shear’s', () => {
    const body = BOUTIQUE_CSS.replace(/\/\*[\s\S]*?\*\//g, '')
    const blocks = body.replace(/@(media|supports|container)[^{]*\{/g, '').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^}]*\})*[^}]*\}/g, '')
    for (const rule of blocks.split('}').map((r) => r.trim()).filter((r) => r.includes('{'))) {
      const sel = rule.slice(0, rule.indexOf('{')).trim()
      if (!sel) continue
      for (const part of sel.split(',')) expect(part.trim(), sel).toMatch(/^\[data-house-theme="boutique"\]/)
    }
    expect(BOUTIQUE_CSS).not.toContain('--shk-')
    expect(BOUTIQUE_CSS).not.toContain('/sites/shear/')
    expect(BOUTIQUE_CSS).toContain('clip-path:var(--btq-arch)')
    expect(BOUTIQUE_CSS).toContain('background-image:var(--btq-grain)')
    expect(BOUTIQUE_CSS).toContain('.btq-wordmark')
  })

  it('draws each role in the design default', () => {
    expect(presentationDefault('Boutique', 'hero')).toBe('full')
    expect(presentationDefault('Boutique', 'offerings')).toBe('list')
    expect(presentationDefault('Boutique', 'gallery')).toMatch('mosaic')
  })

  it('sorts any boutique’s pages into the header and footer, with the quiet credit', () => {
    expect(BOUTIQUE_CHROME_COPY.credit).toBe('Built on Frequency')
    const links = ['Home', 'Salon', 'Spa', 'Wellness', 'Team', 'Events', 'Memberships', 'Our story', 'Visit'].map((label) => ({ label, href: `/${label.toLowerCase()}` }))
    expect(boutiqueNavLinks(links, '/home', '/book').map((l) => l.label)).toEqual(['Services', 'Events', 'Memberships', 'About'])
    expect(boutiqueFooterColumns(links, null).map((c) => c.title)).toEqual(['Visit', 'Belong', 'Story'])
  })

  it('ships ten neutral pages, every block a role block, in the house voice, with no real studio in them', () => {
    const kit = boutiqueSiteKit()
    expect(kit.theme).toBe('Boutique')
    expect(kit.pages.map((p) => p.slug)).toEqual(['home', 'salon', 'spa', 'wellness', 'team', 'events', 'memberships', 'story', 'journal', 'visit'])
    for (const page of kit.pages) for (const b of page.blocks) expect(b.type, page.slug).toMatch(/^Role[A-Z]/)
    const words = JSON.stringify(kit)
    expect(words).not.toMatch(/—|!/)
    expect(words).not.toMatch(/shear|karma|carlsbad|glossgenius|wixstatic|sharla|pio pico|innersense/i)
  })
})
