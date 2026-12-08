import { describe, expect, it } from 'vitest'
import { contrastRatio } from '@/lib/spaces/accent'
import { JUV_ACCENTS, JUV_PALETTE, JUV_SCOPE_LINE, JUV_SURFACE, juvAccentId, juvAccentVars, juvScheme } from '@/lib/theme/jack-up-the-vibe'
import { JUV_CSS } from '@/components/sites/jack-up-the-vibe-css'
import { isPrivateTheme, mayWearTheme, themesForSpace } from '@/lib/theme/site-style'
import { WEBSITE_THEMES_LIVE } from '@/lib/sites/editor/state'
import { presentationDefault } from '@/components/sites/presentation'
import { JUV_CHROME_COPY } from '@/components/sites/jack-up-the-vibe-chrome'

// THE JACK UP THE VIBE THEME (LIVE-3163, private to the jack-up-the-vibe Space): the handoff's measured families, the skin's fence and
// signature, the design's role defaults, and the scope line in every footer. Editor preview only until the owner releases it.

describe('Jack Up the Vibe theme', () => {
  it('is private, worn only by its own Space, and released for publishing (owner 2026-12-08)', () => {
    expect(isPrivateTheme('jack-up-the-vibe')).toBe(true)
    expect(mayWearTheme('jack-up-the-vibe', 'jack-up-the-vibe', 'new-world')).toBe(true)
    expect(mayWearTheme('jack-up-the-vibe', 'someone-else', 'new-world')).toBe(false)
    expect(themesForSpace('someone-else').some((t) => t.id === 'jack-up-the-vibe')).toBe(false)
    expect(WEBSITE_THEMES_LIVE.has('JackUpTheVibe')).toBe(true)
  })

  it('keeps every family readable: the label on the fill and the accent text on its ground pass AA in both registers', () => {
    for (const [id, f] of Object.entries(JUV_ACCENTS)) {
      expect(contrastRatio(f.day.on, f.day.accent), `${id} day button`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(f.night.on, f.night.accent), `${id} night button`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(f.day.text, JUV_SURFACE.canvas), `${id} day text`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(f.night.text, JUV_PALETTE.nightBg), `${id} night text`).toBeGreaterThanOrEqual(4.5)
    }
    expect(contrastRatio(JUV_SURFACE.text, JUV_SURFACE.canvas)).toBeGreaterThanOrEqual(7)
  })

  it('names the family an accent is, the fork when none is set, custom for any other colour', () => {
    expect(juvScheme(null)).toBe('fork')
    expect(juvScheme('#1F5878')).toBe('blue')
    expect(juvAccentId('#9bcb89')).toBe('green')
    expect(juvScheme('#123456')).toBe('custom')
    expect(juvAccentVars(null)['--color-primary']).toBe('#E8D52B')
    expect(juvAccentVars(null)['--color-text-on-primary']).toBe('#2E2620')
    expect(juvAccentVars('#FFE000')['--color-text-on-primary']).toBe(JUV_SURFACE.text)
  })

  it('scopes the whole skin to its own root, draws the signature, and never uses the banned violet', () => {
    const body = JUV_CSS.replace(/\/\*[\s\S]*?\*\//g, '')
    const blocks = body.replace(/@(media|supports|container)[^{]*\{/g, '').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^}]*\})*[^}]*\}/g, '')
    for (const rule of blocks.split('}').map((r) => r.trim()).filter((r) => r.includes('{'))) {
      const sel = rule.slice(0, rule.indexOf('{')).trim()
      if (!sel) continue
      for (const part of sel.split(',')) expect(part.trim(), sel).toMatch(/^\[data-house-theme="jack-up-the-vibe"\]/)
    }
    expect(JUV_CSS).toContain('@keyframes juv-strike')
    expect(JUV_CSS).toContain('counter-increment:juv-section')
    expect(JUV_CSS).toContain('.juv-footer-ground')
    expect(JUV_CSS.toUpperCase()).not.toContain('#5B3FD0')
  })

  it('draws each role in the design default and closes every page on the scope line', () => {
    expect(presentationDefault('JackUpTheVibe', 'hero')).toBe('split')
    expect(presentationDefault('JackUpTheVibe', 'steps')).toBe('strip')
    expect(presentationDefault('JackUpTheVibe', 'gallery')).toBe('mosaic')
    expect(JUV_CHROME_COPY.note).toBe(JUV_SCOPE_LINE)
    expect(JUV_SCOPE_LINE).not.toMatch(/—|!/)
  })
})
