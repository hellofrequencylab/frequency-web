import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { isKitSectionKey, kitLayoutOf, kitPlacementCss, kitSectionKey, kitSectionLabel, publishedKitLayout } from './theme-sections'

// LIVE-4638: kit section keys, the placement sheet the public kit pages and the editor share, and where the placements live.
describe('kit section keys', () => {
  it('slugs a page and a part into a stable key, and refuses what cannot be one', () => {
    expect(kitSectionKey('home', 'hero')).toBe('kit-home-hero')
    expect(kitSectionKey('whats-on', 'Pop-Ups & Fittings')).toBe('kit-whats-on-pop-ups-and-fittings')
    expect(kitSectionKey('home', '  ')).toBeNull()
    expect(isKitSectionKey('kit-home-hero')).toBe(true)
    expect(isKitSectionKey('website-cardGrid')).toBe(false)
    expect(isKitSectionKey('kit-Home')).toBe(false)
    expect(kitSectionLabel('kit-home-closer')).toBe('Home: closer')
  })
})

describe('kitPlacementCss', () => {
  it('draws nothing for a layout with no kit placement', () => {
    expect(kitPlacementCss(undefined)).toBe('')
    expect(kitPlacementCss({ 'website-hero': { desktop: { placements: { title: { column: 2, span: 6, row: 1 } } } } })).toBe('')
    expect(kitPlacementCss({ 'kit-home-hero': { desktop: { padding: 40 } } })).toBe('')
  })

  it('places named elements, matching a root that is the kit section itself, and beats the kit inline styles', () => {
    const css = kitPlacementCss({ 'kit-home-hero': { desktop: { placements: { title: { column: 3, span: 8, row: 2 } } }, phone: { placements: { photo: { column: 1, span: 12, row: 1 } } } } })
    const scope = '[data-theme-section="kit-home-hero"][data-theme-section="kit-home-hero"]'
    expect(css).toContain(`:is(${scope}[data-el-root],${scope} [data-el-root]){display:grid;`)
    expect(css).toContain(`${scope} [data-el="title"]{grid-column:3/span 8;grid-row:2}`)
    expect(css).toContain(`@media(min-width:601px){:is(${scope}[data-el-root],${scope} [data-el-root]){display:grid!important}`)
    expect(css).toContain(`@media(max-width:600px){:is(${scope}[data-el-root],${scope} [data-el-root]){display:grid!important}`)
    expect(css).not.toContain(`${scope} [data-el-root]{`)
  })

  it('draws pins as well', () => {
    expect(kitPlacementCss({ 'kit-home-hero': { desktop: { pins: { badge: { anchor: 'top-right', x: 4, y: 6 } } } } })).toContain('[data-el="badge"]{position:absolute;right:4%;top:6%')
  })
})

describe('where kit placements live', () => {
  const snapshot = { pages: [
    { slug: 'about', doc: { root: { props: { websiteLayout: { 'kit-about-hero': { desktop: { placements: {} } } } } } } },
    { slug: 'home', doc: { root: { props: { websiteLayout: { 'kit-home-hero': { desktop: { placements: { title: { column: 1, span: 6, row: 1 } } } }, 'website-hero': { desktop: { padding: 8 } } } } } } },
  ] }

  it('reads the home page only, and kit keys only', () => {
    expect(kitLayoutOf(snapshot)).toEqual({ 'kit-home-hero': { desktop: { placements: { title: { column: 1, span: 6, row: 1 } } } } })
    expect(kitLayoutOf({ pages: [] })).toBeUndefined()
  })

  it('reads the published snapshot whatever theme it was saved under', () => {
    expect(publishedKitLayout({ websiteEditor: { published: { theme: 'DanielTyack', ...snapshot } } })).toHaveProperty('kit-home-hero')
    expect(publishedKitLayout({ websiteEditor: { published: null } })).toBeUndefined()
  })
})

it('the Daniel Tyack editor preview and the public site name the same kit sections, so a move in the editor lands on the live page', () => {
  const keys = (file: string) => new Set(readFileSync(file, 'utf8').match(/kit-[a-z]+-[a-z-]+/g))
  const publicKeys = keys('components/sites/daniel-tyack-site.tsx')
  const previewKeys = keys('components/sites/editor/daniel-tyack-site-preview.tsx')
  expect(publicKeys.size).toBeGreaterThan(25)
  expect([...publicKeys].filter((key) => !previewKeys.has(key))).toEqual([])
  expect([...previewKeys].filter((key) => !publicKeys.has(key))).toEqual([])
})
