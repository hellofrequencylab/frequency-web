// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { attachElementHandles, namedLayoutElements } from './element-handles'

/** A Services-style hero: a copy column (group) of eyebrow, title and lead beside a booking card, 1200px wide. */
function hero() {
  document.body.innerHTML = `<section class="we-section"><div class="site-doc-section"><div class="sv-hero-in" data-el-root>
    <div class="sv-hero-copy" data-el-group><span data-el="eyebrow">Locally owned</span><h1 data-el="title">Done right</h1><p data-el="lead">Pick a time.</p></div>
    <div class="sv-panel" data-el="offers"><div class="row" data-el="rows.0">Nested, not placed here</div></div>
  </div></div></section>`
  const rect = (left: number, top: number, width: number, height: number) => () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect
  const root = document.querySelector<HTMLElement>('[data-el-root]')!
  root.getBoundingClientRect = rect(0, 0, 1200, 300)
  const set = (name: string, r: ReturnType<typeof rect>) => { document.querySelector<HTMLElement>(`[data-el="${name}"]`)!.getBoundingClientRect = r }
  set('eyebrow', rect(0, 0, 590, 20)); set('title', rect(0, 40, 590, 120)); set('lead', rect(0, 180, 590, 60)); set('offers', rect(610, 0, 590, 230))
  return { section: document.querySelector<HTMLElement>('.we-section')!, root }
}

describe('named element handles', () => {
  it('finds every named element of a root through its groups, and none inside another element', () => {
    const { root } = hero()
    expect(namedLayoutElements(root).map((node) => node.dataset.el)).toEqual(['eyebrow', 'title', 'lead', 'offers'])
  })

  it('labels each handle from the block fields and moves an element by a column with the arrow keys', () => {
    const { section, root } = hero()
    const onPlace = vi.fn()
    const cleanup = attachElementHandles({ section, layoutRoot: root, placements: {}, label: (name) => (name === 'title' ? 'Heading' : name), onPlace, focusKey: { current: null }, sectionId: 'hero' })
    const move = section.querySelector<HTMLButtonElement>('[aria-label="Move Heading"]')!
    expect(section.querySelector('[aria-label="Resize Heading"]')).not.toBeNull()
    move.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' }))
    const placed = onPlace.mock.lastCall![0]
    expect(placed.title).toEqual({ column: 2, span: 6, row: 2 })
    // The heading now reaches column 7, so the booking card beside it flows below instead of overlapping.
    expect(placed.offers).toEqual({ column: 7, span: 6, row: 3, rowSpan: 3 })
    expect(placed.lead).toEqual({ column: 1, span: 6, row: 3 })
    cleanup()
    expect(section.querySelector('.we-layout-handles')).toBeNull()
  })

  it('keeps copy drawn at the bottom of a tall hero at the bottom while dragging and after the drop (LIVE-2623)', () => {
    const { section, root } = hero()
    const rect = (left: number, top: number, width: number, height: number) => () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect
    root.getBoundingClientRect = rect(0, 0, 1200, 800)
    for (const [name, r] of [['eyebrow', rect(0, 500, 590, 20)], ['title', rect(0, 540, 590, 120)], ['lead', rect(0, 680, 590, 60)], ['offers', rect(610, 500, 590, 230)]] as const) document.querySelector<HTMLElement>(`[data-el="${name}"]`)!.getBoundingClientRect = r
    const onPlace = vi.fn()
    attachElementHandles({ section, layoutRoot: root, placements: {}, label: (name) => name, onPlace, focusKey: { current: null }, sectionId: 'hero' })
    const handle = section.querySelector<HTMLButtonElement>('[aria-label="Move title"]')!
    const pointer = (type: string, x: number, y: number) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 1 }); Object.defineProperty(event, 'isPrimary', { value: true }); return event }
    handle.dispatchEvent(pointer('pointerdown', 10, 560))
    expect(root.style.alignContent).toBe('end')
    document.dispatchEvent(pointer('pointermove', 210, 560))
    document.dispatchEvent(pointer('pointerup', 210, 560))
    expect(onPlace.mock.lastCall![1]).toBe('end')
    expect(root.style.alignContent).toBe('')
  })

  it('lifts the top heading of a bottom-drawn hero into the open space above it, leaving the rest in place (LIVE-2625)', () => {
    const { section, root } = hero()
    const rect = (left: number, top: number, width: number, height: number) => () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect
    root.getBoundingClientRect = rect(0, 0, 1200, 800)
    for (const [name, r] of [['eyebrow', rect(0, 500, 590, 20)], ['title', rect(0, 540, 590, 120)], ['lead', rect(0, 680, 590, 60)], ['offers', rect(610, 500, 590, 230)]] as const) document.querySelector<HTMLElement>(`[data-el="${name}"]`)!.getBoundingClientRect = r
    const onPlace = vi.fn()
    attachElementHandles({ section, layoutRoot: root, placements: {}, label: (name) => name, onPlace, focusKey: { current: null }, sectionId: 'hero' })
    const handle = section.querySelector<HTMLButtonElement>('[aria-label="Move eyebrow"]')!
    const pointer = (type: string, x: number, y: number) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 1 }); Object.defineProperty(event, 'isPrimary', { value: true }); return event }
    handle.dispatchEvent(pointer('pointerdown', 10, 505))
    document.dispatchEvent(pointer('pointermove', 10, 305))
    expect(document.querySelector<HTMLElement>('[data-el="eyebrow"]')!.style.marginBottom).toBe('200px')
    // Pulling past the open space stops at its edge.
    document.dispatchEvent(pointer('pointermove', 10, -400))
    document.dispatchEvent(pointer('pointerup', 10, -400))
    const placed = onPlace.mock.lastCall![0]
    expect(placed.eyebrow).toEqual({ column: 1, span: 6, row: 1, lift: 500 })
    expect(placed.title.row).toBe(2)
    expect(document.querySelector<HTMLElement>('[data-el="eyebrow"]')!.style.marginBottom).toBe('')
  })

  it('raises the line under a lifted heading into the gap between them, leaving the heading and the rest in place (LIVE-2626)', () => {
    const { section, root } = hero()
    const rect = (left: number, top: number, width: number, height: number) => () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect
    root.getBoundingClientRect = rect(0, 0, 1200, 800)
    for (const [name, r] of [['eyebrow', rect(0, 300, 590, 20)], ['title', rect(0, 540, 590, 120)], ['lead', rect(0, 680, 590, 60)], ['offers', rect(610, 300, 590, 430)]] as const) document.querySelector<HTMLElement>(`[data-el="${name}"]`)!.getBoundingClientRect = r
    const onPlace = vi.fn()
    attachElementHandles({ section, layoutRoot: root, placements: { eyebrow: { column: 1, span: 6, row: 1, lift: 200 } }, align: 'end', label: (name) => name, onPlace, focusKey: { current: null }, sectionId: 'hero' })
    const handle = section.querySelector<HTMLButtonElement>('[aria-label="Move title"]')!
    const pointer = (type: string, x: number, y: number) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 1 }); Object.defineProperty(event, 'isPrimary', { value: true }); return event }
    handle.dispatchEvent(pointer('pointerdown', 10, 560))
    document.dispatchEvent(pointer('pointermove', 10, 440))
    expect(document.querySelector<HTMLElement>('[data-el="title"]')!.style.marginBottom).toBe('120px')
    expect(document.querySelector<HTMLElement>('[data-el="eyebrow"]')!.style.marginBottom).toBe('80px')
    document.dispatchEvent(pointer('pointerup', 10, 440))
    const placed = onPlace.mock.lastCall![0]
    expect(placed.eyebrow).toEqual({ column: 1, span: 6, row: 1, lift: 80 })
    expect(placed.title).toMatchObject({ row: 2, lift: 120 })
    expect(placed.lead.row).toBe(3)
    // Pulling it back down hands the space back to the gap above it.
    onPlace.mockClear()
    attachElementHandles({ section, layoutRoot: root, placements: placed, align: 'end', label: (name) => name, onPlace, focusKey: { current: null }, sectionId: 'hero2' })
    const again = [...section.querySelectorAll<HTMLButtonElement>('[aria-label="Move title"]')].pop()!
    again.dispatchEvent(pointer('pointerdown', 10, 440))
    document.dispatchEvent(pointer('pointermove', 10, 490))
    document.dispatchEvent(pointer('pointerup', 10, 490))
    const back = onPlace.mock.lastCall![0]
    expect(back.title).toMatchObject({ row: 2, lift: 70 })
    expect(back.eyebrow).toEqual({ column: 1, span: 6, row: 1, lift: 130 })
  })

  it('previews a drag with the grid open and restores the page when Escape cancels it', () => {
    const { section, root } = hero()
    const onPlace = vi.fn()
    attachElementHandles({ section, layoutRoot: root, placements: {}, label: (name) => name, onPlace, focusKey: { current: null }, sectionId: 'hero' })
    const handle = section.querySelector<HTMLButtonElement>('[aria-label="Move lead"]')!
    const pointer = (type: string, x: number, y: number) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 1 }); Object.defineProperty(event, 'isPrimary', { value: true }); return event }
    handle.dispatchEvent(pointer('pointerdown', 10, 200))
    expect(root.style.display).toBe('grid')
    expect(section.querySelector<HTMLElement>('[data-el-group]')!.style.display).toBe('contents')
    document.dispatchEvent(pointer('pointermove', 710, 200))
    expect(document.querySelector<HTMLElement>('[data-el="lead"]')!.style.gridColumn).toBe('7 / span 6')
    document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }))
    expect(root.style.display).toBe('')
    expect(section.querySelector<HTMLElement>('[data-el-group]')!.style.display).toBe('')
    document.dispatchEvent(pointer('pointerup', 710, 200))
    expect(onPlace).not.toHaveBeenCalled()
  })

  it('writes the drop, pushing an overlapped sibling down instead of stacking on it', () => {
    const { section, root } = hero()
    const onPlace = vi.fn()
    attachElementHandles({ section, layoutRoot: root, placements: {}, label: (name) => name, onPlace, focusKey: { current: null }, sectionId: 'hero' })
    const handle = section.querySelector<HTMLButtonElement>('[aria-label="Move lead"]')!
    const pointer = (type: string, x: number, y: number) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 1 }); Object.defineProperty(event, 'isPrimary', { value: true }); return event }
    handle.dispatchEvent(pointer('pointerdown', 10, 200))
    document.dispatchEvent(pointer('pointermove', 610, 200))
    document.dispatchEvent(pointer('pointerup', 610, 200))
    const placed = onPlace.mock.lastCall![0]
    expect(placed.lead).toEqual({ column: 7, span: 6, row: 3 })
    expect(placed.offers.row + (placed.offers.rowSpan ?? 1) - 1 < 3 || placed.offers.row > 3).toBe(true)
  })

  it('moves text grabbed by its body once the pointer travels, and leaves a still press as a click', () => {
    const { section, root } = hero()
    const onPlace = vi.fn()
    attachElementHandles({ section, layoutRoot: root, placements: {}, label: (name) => name, onPlace, focusKey: { current: null }, sectionId: 'hero' })
    const lead = document.querySelector<HTMLElement>('[data-el="lead"]')!
    const pointer = (type: string, x: number, y: number) => { const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 1 }); Object.defineProperty(event, 'isPrimary', { value: true }); return event }
    // A press and release in place opens nothing and writes nothing: the canvas still gets its click.
    const still = pointer('pointerdown', 10, 200)
    lead.dispatchEvent(still)
    expect(still.defaultPrevented).toBe(false)
    document.dispatchEvent(pointer('pointerup', 10, 200))
    expect(root.style.display).toBe('')
    expect(onPlace).not.toHaveBeenCalled()
    // A press that travels picks the text up and drops it on the grid.
    lead.dispatchEvent(pointer('pointerdown', 10, 200))
    document.dispatchEvent(pointer('pointermove', 30, 200))
    expect(root.style.display).toBe('grid')
    document.dispatchEvent(pointer('pointermove', 610, 200))
    document.dispatchEvent(pointer('pointerup', 610, 200))
    expect(onPlace.mock.lastCall![0].lead).toEqual({ column: 7, span: 6, row: 3 })
    // Text being typed in keeps the pointer for selecting words.
    onPlace.mockClear()
    lead.contentEditable = 'true'
    lead.dispatchEvent(pointer('pointerdown', 10, 200))
    document.dispatchEvent(pointer('pointermove', 610, 200))
    document.dispatchEvent(pointer('pointerup', 610, 200))
    expect(onPlace).not.toHaveBeenCalled()
  })

  it('reveals the handles while the element itself is hovered', () => {
    const { section, root } = hero()
    attachElementHandles({ section, layoutRoot: root, placements: {}, label: (name) => name, onPlace: vi.fn(), focusKey: { current: null }, sectionId: 'hero' })
    const title = document.querySelector<HTMLElement>('[data-el="title"]')!
    const controls = section.querySelector<HTMLElement>('.we-layout-handles[data-element="title"]')!
    title.dispatchEvent(new Event('pointerenter'))
    expect(controls.dataset.hover).toBe('true')
    title.dispatchEvent(new Event('pointerleave'))
    expect(controls.dataset.hover).toBeUndefined()
  })

  it('keeps the browser from dragging a link or picture out of a named element, so the element drag gets the press', () => {
    const { section, root } = hero()
    const title = section.querySelector<HTMLElement>('[data-el="title"]')!
    title.innerHTML = '<a href="/book">Book a call</a>'
    const cleanup = attachElementHandles({ section, layoutRoot: root, placements: {}, label: (name) => name, onPlace: vi.fn(), focusKey: { current: null }, sectionId: 'hero' })
    const drag = new Event('dragstart', { bubbles: true, cancelable: true })
    title.querySelector('a')!.dispatchEvent(drag)
    expect(drag.defaultPrevented).toBe(true)
    cleanup()
    const after = new Event('dragstart', { bubbles: true, cancelable: true })
    title.querySelector('a')!.dispatchEvent(after)
    expect(after.defaultPrevented).toBe(false)
  })
})
