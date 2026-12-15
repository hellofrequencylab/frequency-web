import { describe, expect, it } from 'vitest'
import { ROLE_CSS_CHUNKS } from './role-blocks-css'
import { SHEAR_CSS } from './shear-css'

const CSS = Object.values(ROLE_CSS_CHUNKS).join('\n')

// LIVE-3913: design passes over shearkarma.frequencylocal.com. Cards in a row line their prices and buttons up, a lone
// featured plan fills its row, a pair of people fills theirs, four packages sit two by two, and an event row shows its way in.
describe('role cards keep a shared baseline (LIVE-3913)', () => {
  it('pushes a plan\'s price and button to the foot of its card', () => {
    expect(CSS).toContain('[data-role="membership"] [data-part="item"]:has(> [data-part="features"]){grid-template-rows:auto 1fr auto}')
  })
  it('pushes a package\'s cost and Buy to the foot of its card, with or without an includes list', () => {
    expect(CSS).toContain('[data-role="booking"][data-variant="cards"] [data-part="item"][data-kind="package"]:has(> [data-part="includes"]){grid-template-rows:auto 1fr auto auto}')
    expect(CSS).toContain('[data-role="booking"][data-variant="cards"] [data-part="item"][data-kind="package"]:not(:has(> [data-part="includes"])){grid-template-rows:1fr auto auto}')
  })
  it('sets four packages two by two instead of three and one', () => {
    expect(CSS).toContain('[data-role="booking"][data-variant="cards"] [data-part="list"]:has(> [data-part="item"]:nth-child(4):last-child){grid-template-columns:repeat(2,minmax(0,1fr))}')
  })
})

describe('a short list fills its row (LIVE-3913)', () => {
  it('lays a lone spotlight plan across the row, price and button on the right', () => {
    expect(CSS).toContain('[data-role="membership"][data-variant="spotlight"] [data-part="list"]:has(> [data-part="item"]:only-child){grid-template-columns:minmax(0,1fr)}')
    expect(CSS).toMatch(/\[data-part="item"\]:only-child:has\(> \[data-part="features"\]\) > \[data-part="text"\]:last-child\{grid-column:2;grid-row:1 \/ span 2;align-self:end/)
    expect(SHEAR_CSS).toContain('[data-role="membership"]:not([data-variant="spotlight"]) [data-part="list"]:has(> [data-part="item"]:only-child)')
  })
  it('sets two people side by side, photo beside words', () => {
    expect(CSS).toContain('[data-role="people"][data-variant="grid"] [data-part="list"]:has(> [data-part="item"]:nth-child(2):last-child){grid-template-columns:repeat(2,minmax(0,1fr))}')
  })
  it('gives a linked event row an arrow', () => {
    expect(CSS).toContain('[data-role="gatherings"][data-variant="rows"] [data-part="item"]:has([data-part="name"] a)::after{content:"\\2192"')
  })
})

describe('the Shear site keeps an even rhythm between plain sections (LIVE-3913)', () => {
  it('halves the top padding where a plain section follows another', () => {
    expect(SHEAR_CSS).toMatch(/\.site-doc-section:has\(\[data-role\]:not\(\[data-tone="band"\]\)[^{]*\+\.site-doc-section \[data-role\][^{]*\{padding-block-start:calc\(var\(--sp-section\) \* \.45\)\}/)
  })
})
