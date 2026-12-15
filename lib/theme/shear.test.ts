import { describe, expect, it } from 'vitest'
import { contrastRatio } from '@/lib/spaces/accent'
import { SHEAR_ACCENTS, SHEAR_PALETTE, SHEAR_SURFACE, shearAccentId, shearAccentVars, shearScheme } from '@/lib/theme/shear'
import { SHEAR_CSS } from '@/components/sites/shear-css'
import { isPrivateTheme, mayWearTheme, themesForSpace } from '@/lib/theme/site-style'
import { WEBSITE_THEMES_LIVE } from '@/lib/sites/editor/state'
import { SHEAR_CHROME_COPY, SHEAR_MARK_SRC } from '@/components/sites/shear-chrome'
import { shearSiteKit } from '@/lib/sites/kits/shear-site'
import { presentationDefault } from '@/components/sites/presentation'

// THE SHEAR THEME (LIVE-3845, private to the shearkarma Space, owner 2026-12-14): the design system's measured families and grounds,
// the skin's fence and signature (grain, arch, forest band), the design's role defaults, the lockup and the quiet credit, and the
// nine-page site kit it is released with.

describe('Shear theme', () => {
  it('is private, worn only by its own Space, and released for publishing with its public render', () => {
    expect(isPrivateTheme('shear')).toBe(true)
    expect(mayWearTheme('shear', 'shearkarma', 'new-world')).toBe(true)
    expect(mayWearTheme('shear', 'someone-else', 'new-world')).toBe(false)
    expect(themesForSpace('someone-else').some((t) => t.id === 'shear')).toBe(false)
    expect(WEBSITE_THEMES_LIVE.has('Shear')).toBe(true)
  })

  it('keeps every family readable: the label on the fill and the accent text on its ground pass AA in both registers', () => {
    for (const [id, f] of Object.entries(SHEAR_ACCENTS)) {
      expect(contrastRatio(f.day.on, f.day.accent), `${id} linen button`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(f.night.on, f.night.accent), `${id} evening button`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(f.day.text, SHEAR_PALETTE.bg), `${id} linen text`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(f.night.text, SHEAR_PALETTE.nightBg), `${id} evening text`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('holds the design system’s measured grounds: body text, muted text and the forest band', () => {
    const P = SHEAR_PALETTE
    for (const [ink, ground, label] of [
      [P.ink, P.bg, 'ink on linen'], [P.inkMuted, P.bg, 'muted on linen'], [P.inkMuted, P.surface, 'muted on surface'], [P.accent, P.bg, 'clay on linen'],
      [P.nightInk, P.nightBg, 'ink on evening'], [P.nightInkMuted, P.nightBg, 'muted on evening'], [P.nightAccent, P.nightBg, 'clay on evening'],
      [P.onDeep, P.deep, 'sand on the forest band'], [P.onDeepMuted, P.deep, 'muted sand on the forest band'], [P.onDeep, P.nightDeep, 'sand on the evening band'],
    ] as const) expect(contrastRatio(ink, ground), label).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(P.lineStrong, P.bg), 'field edge on linen').toBeGreaterThanOrEqual(3)
    expect(contrastRatio(SHEAR_SURFACE.onSolid, SHEAR_SURFACE.solid), 'mail button').toBeGreaterThanOrEqual(4.5)
  })

  it('names the family an accent is, sage when none is set, custom for any other colour', () => {
    expect(shearScheme(null)).toBe('sage')
    expect(shearScheme('#94573F')).toBe('clay')
    expect(shearAccentId('#a6bb98')).toBe('sage')
    expect(shearScheme('#123456')).toBe('custom')
    expect(shearAccentVars(null)['--color-primary']).toBe('#556650')
    expect(shearAccentVars(null)['--color-text-on-primary']).toBe('#FBF8F2')
    expect(shearAccentVars('#F5E9A0')['--color-text-on-primary']).toBe(SHEAR_PALETTE.ink)
  })

  it('scopes the whole skin to its own root, draws the signature, and never uses the banned violet', () => {
    const body = SHEAR_CSS.replace(/\/\*[\s\S]*?\*\//g, '')
    const blocks = body.replace(/@(media|supports|container)[^{]*\{/g, '').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^}]*\})*[^}]*\}/g, '')
    for (const rule of blocks.split('}').map((r) => r.trim()).filter((r) => r.includes('{'))) {
      const sel = rule.slice(0, rule.indexOf('{')).trim()
      if (!sel) continue
      for (const part of sel.split(',')) expect(part.trim(), sel).toMatch(/^\[data-house-theme="shear"\]/)
    }
    expect(SHEAR_CSS).toContain('clip-path:var(--shk-arch)')
    expect(SHEAR_CSS).toContain('[data-tone="band"]{--c-band:var(--shk-deep)')
    expect(SHEAR_CSS).toContain('background-image:var(--shk-grain)')
    expect(SHEAR_CSS).toContain('.shk-footer-ground')
    expect(SHEAR_CSS.toUpperCase()).not.toContain('#5B3FD0')
  })

  it('draws each role in the design default', () => {
    expect(presentationDefault('Shear', 'hero')).toBe('full')
    expect(presentationDefault('Shear', 'offerings')).toBe('list')
    expect(presentationDefault('Shear', 'statement')).toBe('band')
    expect(presentationDefault('Shear', 'gallery')).toBe('mosaic')
  })

  it('draws the transparent wreath with the quiet credit line', () => {
    expect(SHEAR_CHROME_COPY.credit).toBe('Built on Frequency')
    expect(SHEAR_MARK_SRC.linen).toMatch(/^\/sites\/shear\/logo\/.+\.webp$/)
    expect(SHEAR_MARK_SRC.evening).toMatch(/^\/sites\/shear\/logo\/.+\.webp$/)
  })

  it('ships the nine designed pages, every block a role block, in the house voice', () => {
    const kit = shearSiteKit()
    expect(kit.theme).toBe('Shear')
    expect(kit.pages.map((p) => p.slug)).toEqual(['home', 'salon', 'spa', 'healing', 'collective', 'gatherings', 'memberships', 'story', 'visit'])
    for (const page of kit.pages) for (const b of page.blocks) expect(b.type, page.slug).toMatch(/^Role[A-Z]/)
    const words = JSON.stringify(kit)
    expect(words).not.toMatch(/—|!/)
    expect(words).toContain('Suite B')
  })
})
