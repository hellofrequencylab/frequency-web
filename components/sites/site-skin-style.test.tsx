import { renderToString } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SITE_SKIN_NAMES, siteSkinCss } from './site-skin-css'
import { SiteSkinStyle, setServerSheetForTests, skinKey } from './site-skin-style'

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
})
