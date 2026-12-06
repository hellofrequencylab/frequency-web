import { renderToString } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SITE_SKIN_NAMES, siteSkinCss } from './site-skin-css'
import { SiteSkinStyle, setServerSheetForTests, skinKey } from './site-skin-style'
import { DANIEL_TYACK_ARCHIVE_TOKEN_BRIDGE, DANIEL_TYACK_CSS, danielTyackEditorPreviewCss } from '@/components/sites/daniel-tyack-css'
import { DANIEL_TYACK_BASE_CSS, DANIEL_TYACK_TOKEN_NAMES, DANIEL_TYACK_TOKENS_CSS } from '@/lib/theme/daniel-tyack'
import { SERVICES_CSS } from '@/components/sites/services-css'

// LIVE-2694: the server writes the same sheet the old inline <style> carried, and the component's props (the
// only thing the RSC flight payload holds) are the theme name and three look flags, never the CSS.
describe('SiteSkinStyle', () => {
  // Turbopack bundles the component's require; vitest runs it as plain ESM, so hand it the same function.
  beforeAll(() => setServerSheetForTests(siteSkinCss))
  afterAll(() => setServerSheetForTests(null))

  it('writes the skin sheet during server rendering, byte for byte', () => {
    for (const theme of [undefined, ...SITE_SKIN_NAMES]) {
      for (const look of [{}, { corners: 'square' as const }]) {
        const html = renderToString(<SiteSkinStyle theme={theme} {...look} />)
        const css = siteSkinCss(theme, look)
        expect(html.startsWith(`<style data-site-skin="${skinKey(theme, look)}">`), String(theme)).toBe(true)
        expect(html, String(theme)).toBe(`<style data-site-skin="${skinKey(theme, look)}">${css}</style>`)
      }
    }
  })

  it('keys a sheet by theme and look so the browser can reuse the one the server wrote', () => {
    expect(skinKey('aiden-tyack', {})).toBe('aiden-tyack:::')
    expect(skinKey(undefined, { corners: 'square' })).toBe('house:c::')
  })

  it('keeps the private Daniel Tyack foundation token-complete without registering an unfinished live skin', () => {
    const css = DANIEL_TYACK_CSS
    const declarations = new Set([...css.matchAll(/(--dt-[a-z0-9-]+)\s*:/g)].map((match) => match[1]))
    expect([...DANIEL_TYACK_TOKEN_NAMES].filter((token) => !declarations.has(token))).toEqual([])
    expect(css).toContain('[data-house-theme="daniel-tyack"]{')
    expect(css).toContain('--dt-role-radius-sm:var(--dt-radius-sm)')
    expect(css).toContain('--leather-950:var(--dt-leather-950)')
    expect(css).toContain('--type-lede:var(--dt-type-lede)')
    expect([...DANIEL_TYACK_ARCHIVE_TOKEN_BRIDGE.matchAll(/--([a-z0-9-]+):var\(--dt-[a-z0-9-]+\)/g)]).toHaveLength(DANIEL_TYACK_TOKEN_NAMES.length)
    expect(css).toContain('[data-house-theme="daniel-tyack"] h3{font:var(--dt-type-h3)')
    expect(css).not.toContain('--dt-radius-sm:var(--dt-radius-control)')
    expect(css).toContain('.sv-photo::after{content:none!important;background:none!important')
    for (const utility of ['dt-grain', 'dt-halftone', 'dt-rings', 'dt-misprint', 'dt-misprint-2', 'dt-offprint', 'dt-slip-tight', 'dt-slip-loose', 'dt-plate', 'dt-misprint-img', 'dt-overprint', 'dt-overprint-bone', 'dt-regmark', 'dt-inkbar', 'dt-reveal', 'dt-bob', 'dt-drift', 'dt-nudge']) {
      expect(DANIEL_TYACK_BASE_CSS).toContain(`.${utility}`)
    }
    expect(DANIEL_TYACK_BASE_CSS).not.toMatch(/var\(--(?!dt-)[a-z0-9-]+/)
    const serviceDeclarations = new Set([...SERVICES_CSS.matchAll(/--sv-([a-z0-9-]+)\s*:/g)].map((match) => match[1]))
    const serviceReferences = new Set([...SERVICES_CSS.matchAll(/var\(--sv-([a-z0-9-]+)/g)].map((match) => match[1]))
    const roleAliases = new Set([...DANIEL_TYACK_CSS.matchAll(/--dt-role-([a-z0-9-]+)\s*:/g)].map((match) => match[1]))
    expect([...serviceReferences].filter((token) => !serviceDeclarations.has(token) && !roleAliases.has(token))).toEqual([])
    expect(css).toContain('filter:none!important')
    expect(DANIEL_TYACK_BASE_CSS).toContain('[data-house-theme="daniel-tyack"][data-dt-reveal-ready] .dt-reveal{opacity:0')
    const rootStart = DANIEL_TYACK_TOKENS_CSS.indexOf('[data-house-theme="daniel-tyack"]{')
    const rootEnd = DANIEL_TYACK_TOKENS_CSS.indexOf('}\n[data-house-theme=', rootStart)
    const scopedTokens = DANIEL_TYACK_TOKENS_CSS.slice(rootStart, rootEnd + 1)
    expect(scopedTokens).toMatch(/^\s*\[data-house-theme="daniel-tyack"\]\{[\s\S]*\}$/)
    expect([...DANIEL_TYACK_TOKEN_NAMES].filter((token) => !scopedTokens.includes(`${token}:`))).toEqual([])
    expect(DANIEL_TYACK_TOKENS_CSS).not.toMatch(/(?:^|[,{]\s*):root\s*\{/m)
    expect(SITE_SKIN_NAMES).not.toContain('daniel-tyack')
    const previewCss = danielTyackEditorPreviewCss()
    expect(previewCss).toContain('[data-website-theme="DanielTyack"]{')
    expect(previewCss).not.toContain('[data-house-theme="daniel-tyack"]')
  })
})
