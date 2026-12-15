import { describe, expect, it } from 'vitest'
import { contrastRatio } from '@/lib/spaces/accent'
import { SHEAR_ACCENTS, SHEAR_PALETTE, SHEAR_SURFACE, shearAccentId, shearAccentVars, shearScheme } from '@/lib/theme/shear'
import { SHEAR_CSS } from '@/components/sites/shear-css'
import { isPrivateTheme, mayWearTheme, themesForSpace } from '@/lib/theme/site-style'
import { WEBSITE_THEMES_LIVE } from '@/lib/sites/editor/state'
import { presentationDefault } from '@/components/sites/presentation'

// THE SHEAR THEME (LIVE-3845, private to the shear-karma Space, owner 2026-12-14): the design system's measured families and grounds,
// the skin's fence and signature (grain, arch, forest band) and the design's role defaults. Editor preview first: the public render,
// the lockup and the release for publishing follow with the site kit (LIVE-3844).

describe('Shear theme', () => {
  it('is private, worn only by its own Space, and held from publishing until its public render ships', () => {
    expect(isPrivateTheme('shear')).toBe(true)
    expect(mayWearTheme('shear', 'shear-karma', 'new-world')).toBe(true)
    expect(mayWearTheme('shear', 'someone-else', 'new-world')).toBe(false)
    expect(themesForSpace('someone-else').some((t) => t.id === 'shear')).toBe(false)
    expect(WEBSITE_THEMES_LIVE.has('Shear')).toBe(false)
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
})
