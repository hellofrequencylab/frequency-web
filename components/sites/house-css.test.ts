import { describe, expect, it } from 'vitest'
import { HOUSE_CSS } from './house-css'
import { siteSkinCss, SITE_SKIN_NAMES } from './site-skin-css'

// LIVE-3887: the shared Select's chevron svg carries no size of its own, and a website never loads the member
// sheet that sizes it. Outside a role block it drew at the full width of its box: the time zone menu on a
// website's Book page, first seen on the Shear theme. The base website sheet sizes it for every theme.
describe('the dropdown chevron on a website (LIVE-3887)', () => {
  const rule = (selector: string) => HOUSE_CSS.split('\n').find((line) => line.startsWith(`${selector}{`)) ?? ''

  it('is sized and pinned by the base sheet, outside any role block', () => {
    const svg = rule(':where([data-house-site]) .mu-select>svg')
    expect(svg).toContain('width:1rem')
    expect(svg).toContain('height:1rem')
    expect(svg).toContain('position:absolute')
    expect(svg).toContain('pointer-events:none')
    expect(rule(':where([data-house-site]) .mu-select')).toContain('position:relative')
    expect(rule(':where([data-house-site]) .mu-select>select')).toContain('appearance:none')
  })

  it('reaches every theme, Shear included, because every skin starts with the base sheet', () => {
    for (const theme of [undefined, ...SITE_SKIN_NAMES]) {
      expect(siteSkinCss(theme), String(theme)).toContain(':where([data-house-site]) .mu-select>svg{')
    }
  })

  it('stays weightless, so a theme or a role block that draws its own arrow still wins', () => {
    // :where() adds no specificity: the rule weighs one class and one element, under every theme's own rule.
    expect(HOUSE_CSS).not.toMatch(/\[data-house-site\] \.mu-select/)
    for (const theme of SITE_SKIN_NAMES) {
      const css = siteSkinCss(theme)
      const own = css.indexOf('.mu-select>svg{display:none}')
      if (own !== -1) expect(own, theme).toBeGreaterThan(css.indexOf(':where([data-house-site]) .mu-select>svg{'))
    }
  })
})
