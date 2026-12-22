import { describe, expect, it } from 'vitest'
import { elementBox, setElementBox, setElementPin } from './element-position'

const display = { placements: { title: { column: 1, span: 8, row: 1 }, lead: { column: 1, span: 12, row: 2 } } }

describe('Position and size panel (LIVE-2600 phase 2)', () => {
  it('has no box until the section has been placed once', () => {
    expect(elementBox({}, 'title')).toBeNull()
    expect(setElementBox({}, 'title', 'column', 3)).toBeNull()
  })
  it('reads the stored box, and an unplaced sibling starts full width on the first free row', () => {
    expect(elementBox(display, 'title')).toEqual({ column: 1, span: 8, row: 1 })
    expect(elementBox(display, 'primaryLabel')).toEqual({ column: 1, span: 12, row: 3 })
  })
  it('moving the column keeps the element inside the grid', () => {
    expect(setElementBox(display, 'title', 'column', 10)!.placements!.title).toEqual({ column: 10, span: 3, row: 1 })
  })
  it('clamps width and height like a drag does', () => {
    expect(setElementBox(display, 'title', 'span', 40)!.placements!.title.span).toBe(12)
    expect(setElementBox(display, 'title', 'height', 5)!.placements!.title.height).toBe(40)
  })
  it('a sibling the element lands on moves out of the way', () => {
    const next = setElementBox(display, 'title', 'row', 2)!.placements!
    expect(next.title.row).toBe(2)
    expect(next.lead.row).toBe(1)
  })
  it('clearing a height lets the element size to its content again; no change is null', () => {
    const tall = { placements: { title: { column: 1, span: 8, row: 1, height: 200 } } }
    expect(setElementBox(tall, 'title', 'height', undefined)!.placements!.title).toEqual({ column: 1, span: 8, row: 1 })
    expect(setElementBox(display, 'title', 'span', 8)).toBeNull()
  })
})

describe('pinning (LIVE-2600 phase 3)', () => {
  it('pins and unpins an element without touching its grid place', () => {
    const pinned = setElementPin(display, 'title', { anchor: 'top-right', x: 4, y: 4 })
    expect(pinned.pins).toEqual({ title: { anchor: 'top-right', x: 4, y: 4 } })
    expect(pinned.placements).toEqual(display.placements)
    expect(setElementPin(pinned, 'title', null)).toEqual(display)
  })
})
