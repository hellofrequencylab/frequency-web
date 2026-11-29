// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { moveInTree, type LayerSlot, type LayerTree } from '@/lib/builder/canvas-tree'
import { LayerList } from './layer-list'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// PROG-E6L. A block on the /pages/canvas layer tree is dragged to any column: a finger or a pen by a long press on
// its name (the shared hook), a mouse by the row (the browser's own drag). Measured on the slot the list reports,
// on the tree it then draws, on what it says, and on where focus is.

const TREE: LayerTree = [
  { id: 'r1', label: 'Row 1', columns: [[{ id: 'a', label: 'Callout' }, { id: 'b', label: 'Paragraph' }]] },
  { id: 'r2', label: 'Side by side', columns: [[{ id: 'c', label: 'Banner' }, { id: 'd', label: 'Events' }], []] },
]
const twelve = Array.from({ length: 12 }, (_, i) => ({ id: `f${i}`, label: `Text ${i + 1}` }))
const FULL: LayerTree = [TREE[0]!, { id: 'r2', label: 'Side by side', columns: [[{ id: 'c', label: 'Banner' }], twelve] }]

let root: ReturnType<typeof createRoot>
let host: HTMLElement
const onMove = vi.fn()
const pointAt = document.elementFromPoint
/** The list over a tree that takes its own moves, as the canvas does. */
function Live({ start }: { start: LayerTree }) {
  const [tree, setTree] = useState(start)
  return <LayerList layers={[]} onChange={vi.fn()} tree={tree} selectedId={null} onSelect={vi.fn()} onMove={(id: string, to: LayerSlot) => { onMove(id, to); setTree((now) => moveInTree(now, id, to)) }} />
}
const mount = async (start: LayerTree = TREE) => { await act(async () => root.render(<Live start={start} />)) }

beforeEach(() => {
  vi.useFakeTimers()
  onMove.mockClear()
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount()); host.remove(); vi.useRealTimers()
  Object.assign(document, { elementFromPoint: pointAt })
  for (const key of ['scrollTop', 'scrollHeight', 'clientHeight']) Reflect.deleteProperty(document.documentElement, key)
})

const row = (id: string) => host.querySelector<HTMLElement>(`[data-layer="${id}"]`)!
const name = (id: string) => row(id).querySelector<HTMLElement>('[data-layer-name]')!
const column = (rowId: string, col: number) => host.querySelector<HTMLElement>(`[data-drop-key="${rowId}:${col}"]`)!
const order = () => Array.from(host.querySelectorAll('[data-layer-row]')).map((r) => Array.from(r.querySelectorAll('[data-layer-column]')).map((c) => Array.from(c.querySelectorAll('[data-layer]')).map((el) => el.getAttribute('data-layer'))))
const said = () => host.querySelector('[role="status"]')?.textContent
const landing = () => Array.from(host.querySelectorAll<HTMLElement>('[data-landing]')).map((el) => el.dataset.landing)
const before = () => Array.from(host.querySelectorAll('[data-drop-before]')).map((el) => el.getAttribute('data-layer'))
const frames = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
function finger(target: HTMLElement, type: string, x = 10, y = 300, pointerType = 'touch') {
  act(() => { target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType, clientX: x, clientY: y })) })
}
const hold = () => act(() => { vi.advanceTimersByTime(400) })
function under(target: Element | null) { Object.assign(document, { elementFromPoint: () => target }) }
function drag(target: HTMLElement, type: string) {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.assign(event, { dataTransfer: { setData: () => {}, getData: () => '', effectAllowed: '', dropEffect: '' } })
  act(() => { target.dispatchEvent(event) })
  return event
}

describe('a long press drag on the layer tree', () => {
  it('drops a block into the other column of its row, shows where, says so, and keeps focus on it', async () => {
    await mount()
    finger(name('c'), 'pointerdown')
    hold()
    under(column('r2', 1))
    finger(name('c'), 'pointermove')
    expect(landing()).toEqual(['end'])
    expect(column('r2', 1).querySelector('[data-landing="end"]')).not.toBeNull()
    expect(row('c').hasAttribute('data-dragging')).toBe(true)
    finger(name('c'), 'pointerup')
    await frames(20)
    expect(onMove.mock.calls).toEqual([['c', { rowId: 'r2', col: 1, index: 0 }]])
    expect(order()).toEqual([[['a', 'b']], [['d'], ['c']]])
    expect(said()).toBe('Banner moved to Side by side, column 2, place 1')
    expect(landing()).toEqual([])
    expect(row('c').hasAttribute('data-dragging')).toBe(false)
    expect(document.activeElement).toBe(name('c'))
  })

  it('drops a block before a block of another row, and reorders inside its own column', async () => {
    await mount()
    finger(name('d'), 'pointerdown')
    hold()
    under(name('b'))
    finger(name('d'), 'pointermove')
    expect(before()).toEqual(['b'])
    finger(name('d'), 'pointerup')
    await frames(20)
    expect(onMove).toHaveBeenLastCalledWith('d', { rowId: 'r1', col: 0, index: 1 })
    expect(order()).toEqual([[['a', 'd', 'b']], [['c'], []]])
    expect(said()).toBe('Events moved to Row 1, place 2')
    // Inside its own column: before the block it was dropped on.
    finger(name('b'), 'pointerdown')
    hold()
    under(row('a'))
    finger(name('b'), 'pointermove')
    expect(before()).toEqual(['a'])
    finger(name('b'), 'pointerup')
    await frames(20)
    expect(onMove).toHaveBeenLastCalledWith('b', { rowId: 'r1', col: 0, index: 0 })
    expect(order()[0]).toEqual([['b', 'a', 'd']])
  })

  it('moves nothing for a drop on its own place, on Escape, or off every landing place', async () => {
    await mount()
    // Just below itself is the place it already has.
    finger(name('a'), 'pointerdown')
    hold()
    under(row('b'))
    finger(name('a'), 'pointermove')
    expect(before()).toEqual([])
    finger(name('a'), 'pointerup')
    expect(said()).toBe('Callout stayed where it was')
    // Escape lets go.
    finger(name('c'), 'pointerdown')
    hold()
    under(column('r2', 1))
    finger(name('c'), 'pointermove')
    expect(landing()).toEqual(['end'])
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(landing()).toEqual([])
    finger(name('c'), 'pointerup')
    // Off the list.
    finger(name('c'), 'pointerdown')
    hold()
    under(document.body)
    finger(name('c'), 'pointermove')
    finger(name('c'), 'pointerup')
    expect(onMove).not.toHaveBeenCalled()
    expect(order()).toEqual([[['a', 'b']], [['c', 'd'], []]])
  })

  it('refuses a column that already holds 12 blocks, and says which', async () => {
    await mount(FULL)
    finger(name('c'), 'pointerdown')
    hold()
    under(column('r2', 1))
    finger(name('c'), 'pointermove')
    expect(landing()).toEqual(['full'])
    expect(column('r2', 1).textContent).toContain('This column is full. It holds 12 blocks.')
    finger(name('c'), 'pointerup')
    expect(onMove).not.toHaveBeenCalled()
    expect(said()).toBe('Side by side, column 2 is full. Banner stayed where it was')
  })

  it('leaves a swipe to the page, a mouse press to the mouse, and a press on a button to that button', async () => {
    await mount()
    under(column('r2', 1))
    // A finger that moves before the press lands is scrolling.
    finger(name('c'), 'pointerdown', 10, 300)
    finger(name('c'), 'pointermove', 10, 360)
    hold()
    finger(name('c'), 'pointermove', 10, 380)
    expect(landing()).toEqual([])
    finger(name('c'), 'pointerup', 10, 380)
    // A mouse has the browser's drag, not the long press.
    finger(name('c'), 'pointerdown', 10, 300, 'mouse')
    hold()
    finger(name('c'), 'pointermove', 10, 380, 'mouse')
    finger(name('c'), 'pointerup', 10, 380, 'mouse')
    // A slow press on Down is a press on Down: the block steps, and no drag starts.
    const down = host.querySelector<HTMLButtonElement>('button[aria-label="Move Banner down"]')!
    finger(down, 'pointerdown')
    hold()
    finger(down, 'pointermove')
    expect(landing()).toEqual([])
    finger(down, 'pointerup')
    await act(async () => down.click())
    expect(onMove.mock.calls).toEqual([['c', { rowId: 'r2', col: 0, index: 1 }]])
  })

  it('scrolls the page while a block is held near its edge, and lights the place that scrolls in', async () => {
    let at = 0
    Object.defineProperty(document.documentElement, 'scrollTop', { configurable: true, get: () => at, set: (v: number) => { at = Math.max(0, Math.min(2000, v)) } })
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 2800 })
    Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: 800 })
    await mount()
    under(null)
    finger(name('a'), 'pointerdown')
    hold()
    finger(name('a'), 'pointermove', 10, 300)
    await frames(200)
    expect(at).toBe(0)
    finger(name('a'), 'pointermove', 10, 792)
    await frames(100)
    expect(at).toBeGreaterThan(0)
    // The far column comes under the still finger as the list scrolls.
    under(column('r2', 1))
    await frames(64)
    expect(landing()).toEqual(['end'])
    finger(name('a'), 'pointerup', 10, 792)
    await frames(20)
    expect(onMove.mock.calls).toEqual([['a', { rowId: 'r2', col: 1, index: 0 }]])
    const rest = at
    await frames(300)
    expect(at).toBe(rest)
  })
})

describe('a mouse drag on the layer tree', () => {
  it('drags a row to another column and to another row', async () => {
    await mount()
    expect(row('c').draggable).toBe(true)
    drag(row('c'), 'dragstart')
    expect(drag(row('c'), 'dragover').defaultPrevented).toBe(false)
    expect(drag(column('r2', 1), 'dragover').defaultPrevented).toBe(true)
    expect(landing()).toEqual(['end'])
    drag(column('r2', 1), 'drop')
    await frames(20)
    expect(onMove).toHaveBeenLastCalledWith('c', { rowId: 'r2', col: 1, index: 0 })
    expect(said()).toBe('Banner moved to Side by side, column 2, place 1')
    drag(row('c'), 'dragstart')
    expect(drag(row('a'), 'dragover').defaultPrevented).toBe(true)
    expect(before()).toEqual(['a'])
    drag(row('a'), 'drop')
    await frames(20)
    expect(order()).toEqual([[['c', 'a', 'b']], [['d'], []]])
  })

  it('takes no drop in a full column, ends with nothing moved on Escape, and ignores a drop that is not its own', async () => {
    await mount(FULL)
    drag(row('c'), 'dragstart')
    expect(drag(column('r2', 1), 'dragover').defaultPrevented).toBe(false)
    expect(landing()).toEqual(['full'])
    // The browser ends its drag with dragend and no drop on Escape.
    drag(row('c'), 'dragend')
    expect(landing()).toEqual([])
    expect(said()).toBe('Banner stayed where it was')
    drag(column('r1', 0), 'drop')
    expect(onMove).not.toHaveBeenCalled()
  })

  it('leaves a finger to the long press: a touch never starts the browser drag', async () => {
    await mount()
    finger(name('c'), 'pointerdown')
    expect(drag(row('c'), 'dragstart').defaultPrevented).toBe(true)
    finger(name('c'), 'pointerup')
  })
})

describe('the flat list', () => {
  it('keeps its first drag and carries no landing data', async () => {
    await act(async () => root.render(<LayerList layers={[{ id: 'a', label: 'Banner' }, { id: 'b', label: 'Story' }]} onChange={vi.fn()} />))
    expect(host.querySelector('[data-drop-at]')).toBeNull()
    expect(host.querySelector('[data-layer-id]')).toBeNull()
    expect(row('a').draggable).toBe(false)
  })
})
