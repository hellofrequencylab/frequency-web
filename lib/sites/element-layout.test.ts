import { describe, expect, it } from 'vitest'
import { cleanElementPlacement, isElementName, isElementPath, namedPlacementCss, sectionNamedPlacementCss } from './element-layout'
import { measureElementPlacements, placeElementWithoutOverlap, resetDocumentPlacements } from './editor/layout'
import { sectionDisplay } from './editor/state'
import type { Data } from '@/lib/page-editor/types'

describe('named element layout', () => {
  it('tells a field name from a DOM path', () => {
    expect(['title', 'primaryLabel', 'rows.2', 'paragraphs.12'].every(isElementName)).toBe(true)
    expect(['0', '1.2', '2title', 'rows.x', 'a b', '"]{}', 'x'.repeat(50)].some(isElementName)).toBe(false)
    expect(isElementPath('1.0')).toBe(true)
    expect(isElementPath('title')).toBe(false)
  })

  it('clamps placements to the grid and keeps a row span', () => {
    expect(cleanElementPlacement({ column: 11, span: 6, row: 0, rowSpan: 3, height: 9999 })).toEqual({ column: 11, span: 2, row: 1, rowSpan: 3, height: 1600 })
    expect(cleanElementPlacement({ column: 1, span: 4, row: 2, rowSpan: 1 })).toEqual({ column: 1, span: 4, row: 2 })
    expect(cleanElementPlacement({ column: 'x', span: 4, row: 2 })).toBeNull()
  })

  it('draws nothing for a section with no named placement, so it renders as before', () => {
    expect(namedPlacementCss('.s.s', undefined)).toBe('')
    expect(namedPlacementCss('.s.s', { '1.0': { column: 1, span: 6, row: 1 } })).toBe('')
    expect(sectionNamedPlacementCss('.s.s', { desktop: { placements: { '0.1': { column: 1, span: 6, row: 1 } } } })).toBe('')
  })

  it('opens the layout root into a 12-column grid and places each named element', () => {
    const css = namedPlacementCss('.s.s', { title: { column: 2, span: 8, row: 1 }, offers: { column: 7, span: 6, row: 1, rowSpan: 4 }, image: { column: 1, span: 6, row: 3, height: 320 } })
    expect(css).toContain('.s.s [data-el-root]{display:grid;grid-template-columns:repeat(12,minmax(0,1fr))')
    expect(css).toContain('[data-el-group]:not([data-el] [data-el-group]){display:contents}')
    expect(css).toContain('.s.s [data-el="title"]{grid-column:2/span 8;grid-row:1}')
    expect(css).toContain('.s.s [data-el="offers"]{grid-column:7/span 6;grid-row:1/span 4}')
    expect(css).toContain('.s.s [data-el="image"]{grid-column:1/span 6;grid-row:3;height:320px;min-height:0}')
    // Text never clips: a height on a text element is a floor.
    expect(css).toContain('min-height:320px')
  })

  it('lets a placement beat the unplaced default for an element inside a group (LIVE-2620)', () => {
    const css = namedPlacementCss('.s.s', { title: { column: 5, span: 6, row: 2 } })
    // Same weight as `.s.s [data-el="title"]` and written before it, so the placement wins in the cascade.
    expect(css).toContain('.s.s [data-el-root] :where([data-el-group])>*{grid-column:1/-1;grid-row:auto}')
    expect(css).not.toContain('[data-el-root] [data-el-group]>*')
    expect(css.indexOf(':where([data-el-group])>*')).toBeLessThan(css.indexOf('[data-el="title"]{'))
  })

  it('keeps a tall root\'s content where it sat: rows pack to the stored side, and to the top by default (LIVE-2623)', () => {
    expect(namedPlacementCss('.s.s', { title: { column: 1, span: 6, row: 1 } })).toContain('align-items:start;align-content:start}')
    expect(namedPlacementCss('.s.s', { title: { column: 1, span: 6, row: 1 } }, 'end')).toContain('align-content:end}')
    expect(namedPlacementCss('.s.s', { title: { column: 1, span: 6, row: 1 } }, 'sideways')).toContain('align-content:start}')
    const css = sectionNamedPlacementCss('.s.s', { desktop: { elementAlign: 'end', placements: { title: { column: 1, span: 6, row: 1 } } }, phone: { placements: { title: { column: 1, span: 12, row: 1 } } } })
    expect(css.match(/align-content:end/g)?.length).toBe(2)
  })

  it('keeps a lifted element\'s space under it, and drops a lift that is not a positive number (LIVE-2625)', () => {
    expect(namedPlacementCss('.s.s', { title: { column: 1, span: 12, row: 1, lift: 180 } })).toContain('.s.s [data-el="title"]{grid-column:1/span 12;grid-row:1;margin-bottom:180px}')
    expect(cleanElementPlacement({ column: 1, span: 12, row: 1, lift: -5 })).toEqual({ column: 1, span: 12, row: 1 })
    expect(cleanElementPlacement({ column: 1, span: 12, row: 1, lift: 9999 })).toEqual({ column: 1, span: 12, row: 1, lift: 1600 })
  })

  it('holds desktop from 601 up, and leaves phone to the block until a phone placement is set', () => {
    const desktop = { placements: { title: { column: 1, span: 6, row: 1 } } }
    const css = sectionNamedPlacementCss('.s.s', { desktop })
    expect(css.startsWith('@media(min-width:601px){')).toBe(true)
    expect(css).not.toContain('max-width:600px')
    const phone = sectionNamedPlacementCss('.s.s', { desktop, phone: { placements: { title: { column: 1, span: 12, row: 2 } } } })
    expect(phone).toContain('@media(max-width:600px){')
  })

  it('reads starting placements from where elements are drawn, with a tall card spanning the rows beside it', () => {
    // A copy column (eyebrow, title, lead) on the left and a booking card on the right, 100px per column.
    const placements = measureElementPlacements([
      { key: 'eyebrow', left: 0, top: 0, width: 580, height: 20 },
      { key: 'title', left: 0, top: 40, width: 580, height: 120 },
      { key: 'lead', left: 0, top: 180, width: 580, height: 60 },
      { key: 'offers', left: 600, top: 0, width: 580, height: 230 },
    ], 100, 20)
    expect(placements).toEqual({
      eyebrow: { column: 1, span: 6, row: 1 },
      title: { column: 1, span: 6, row: 2 },
      lead: { column: 1, span: 6, row: 3 },
      offers: { column: 7, span: 6, row: 1, rowSpan: 3 },
    })
  })

  it('pushes a named sibling down when a drop overlaps it, across row spans, and leaves DOM paths alone', () => {
    const base = { title: { column: 1, span: 6, row: 1 }, offers: { column: 7, span: 6, row: 1, rowSpan: 2 }, lead: { column: 1, span: 6, row: 2 }, '1.0': { column: 1, span: 12, row: 1 } }
    const moved = placeElementWithoutOverlap(base, 'lead', { column: 7, span: 6, row: 2 })
    expect(moved.lead).toEqual({ column: 7, span: 6, row: 2 })
    expect(moved.offers.row).toBe(3)
    expect(moved.title).toEqual(base.title)
    expect(moved['1.0']).toEqual(base['1.0'])
  })

  it('keeps named placements when a theme switch clears DOM paths, and stores both through the section reader', () => {
    const doc: Data = { root: { props: { websiteLayout: { hero: { desktop: { padding: 32, placements: { '1.0': { column: 1, span: 6, row: 1 }, title: { column: 2, span: 8, row: 1, rowSpan: 2 } } } } } } }, content: [] }
    expect(sectionDisplay(doc, 'hero', 'desktop').placements).toEqual({ '1.0': { column: 1, span: 6, row: 1 }, title: { column: 2, span: 8, row: 1, rowSpan: 2 } })
    expect(resetDocumentPlacements(doc).root.props!.websiteLayout.hero.desktop).toEqual({ padding: 32, placements: { title: { column: 2, span: 8, row: 1, rowSpan: 2 } } })
  })
})
