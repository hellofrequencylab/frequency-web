// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
vi.mock('@/components/entity-blocks/space-publish-fab', () => ({ SpacePublishFab: () => null }))
import { NodeSpaceCanvasEditor } from './space-canvas-editor'
import { NodeLayoutProvider, useNodeLayout } from '@/components/entity-blocks/node-layout-store'
import type { NodeLayout } from '@/lib/entity-blocks/node-tree'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// PROG-E6I: while a block is held by a long press in the Space page builder rail, a finger near the top or
// bottom edge of what scrolls the rail (a panel, else the page) scrolls it, so a place far down the list is
// reached without letting go. Measured on the scroll position of the real box and on the store.

const TEXT = 'ntext000001', CALLOUT = 'ncallout001', LAST = 'ntext000002'
const page = (): NodeLayout => ({
  rows: [
    { id: 'r1', columns: 2, cells: [[{ nid: TEXT, type: 'text' }, { nid: CALLOUT, type: 'callout' }, { nid: LAST, type: 'text' }], []] },
  ],
  bench: [],
})

let root: Root, container: HTMLDivElement
let store: NonNullable<ReturnType<typeof useNodeLayout>>
function Probe() { const s = useNodeLayout()!; useEffect(() => { store = s }, [s]); return null }
const saved = vi.fn(async (_layout: NodeLayout) => ({}))
const pointAt = document.elementFromPoint
const SCROLL_KEYS = ['scrollTop', 'scrollHeight', 'clientHeight'] as const

/** Give an element a scroll range jsdom does not lay out: `range` px of travel, clamped like a browser. */
function scrollable(el: Element, range: number) {
  let at = 0
  Object.defineProperty(el, 'scrollTop', { configurable: true, get: () => at, set: (v: number) => { at = Math.max(0, Math.min(range, v)) } })
  Object.defineProperty(el, 'scrollHeight', { configurable: true, value: range + 400 })
  Object.defineProperty(el, 'clientHeight', { configurable: true, value: 400 })
}

beforeEach(() => {
  vi.useFakeTimers()
  saved.mockClear()
  Element.prototype.scrollIntoView = vi.fn()
  globalThis.ResizeObserver = class { constructor(_callback?: unknown) {} observe() {} disconnect() {} unobserve() {} } as never
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount()); container.remove(); vi.useRealTimers()
  Object.assign(document, { elementFromPoint: pointAt })
  for (const key of SCROLL_KEYS) Reflect.deleteProperty(document.documentElement, key)
})

async function mount() {
  await act(async () => {
    root.render(
      <NodeLayoutProvider save={saved}>
        <Probe />
        <NodeSpaceCanvasEditor loomScope="acme" />
      </NodeLayoutProvider>,
    )
  })
  await act(async () => store.seed(page()))
}
/** The rail inside a panel that scrolls, shown from 100 to 500 on the screen, with 1000px of travel. */
async function mountInPanel() {
  container.style.overflowY = 'auto'
  scrollable(container, 1000)
  container.getBoundingClientRect = () => ({ top: 100, bottom: 500, left: 0, right: 300, width: 300, height: 400, x: 0, y: 100, toJSON: () => ({}) })
  await mount()
}
const tile = (key: string) => container.querySelector<HTMLButtonElement>(`li button[data-layer-id="${key}"]`)!
const column = (col: number) => container.querySelector<HTMLElement>(`[data-drop-key="r1:${col}"]`)!
const landing = () => Array.from(container.querySelectorAll<HTMLElement>('[data-landing]')).map((el) => el.dataset.landing)
const frames = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
function finger(target: HTMLElement, type: string, x = 10, y = 300, pointerType = 'touch') {
  act(() => { target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType, clientX: x, clientY: y })) })
}
const hold = () => act(() => { vi.advanceTimersByTime(400) })
function under(target: Element | null) { Object.assign(document, { elementFromPoint: () => target }) }

describe('Space page builder, auto scroll while a block is held', () => {
  it('scrolls the panel down while the finger rests near its bottom edge, and stops in the middle', async () => {
    await mountInPanel()
    under(null)
    finger(tile(TEXT), 'pointerdown')
    hold()
    finger(tile(TEXT), 'pointermove', 10, 300)
    await frames(200)
    expect(container.scrollTop).toBe(0)
    // Near the bottom edge (500): no more moves arrive, and the list keeps scrolling under the still finger.
    finger(tile(TEXT), 'pointermove', 10, 495)
    await frames(200)
    const first = container.scrollTop
    expect(first).toBeGreaterThan(0)
    await frames(200)
    expect(container.scrollTop).toBeGreaterThan(first)
    // Back to the middle: it stops.
    finger(tile(TEXT), 'pointermove', 10, 300)
    await frames(50)
    const rest = container.scrollTop
    await frames(300)
    expect(container.scrollTop).toBe(rest)
    finger(tile(TEXT), 'pointerup', 10, 300)
  })

  it('scrolls faster nearer the edge, and up near the top edge', async () => {
    await mountInPanel()
    under(null)
    finger(tile(TEXT), 'pointerdown')
    hold()
    finger(tile(TEXT), 'pointermove', 10, 450)
    await frames(320)
    const slow = container.scrollTop
    finger(tile(TEXT), 'pointerup', 10, 450)
    container.scrollTop = 0
    finger(tile(TEXT), 'pointerdown')
    hold()
    finger(tile(TEXT), 'pointermove', 10, 499)
    await frames(320)
    const fast = container.scrollTop
    expect(slow).toBeGreaterThan(0)
    expect(fast).toBeGreaterThan(slow * 2)
    finger(tile(TEXT), 'pointermove', 10, 104)
    await frames(160)
    expect(container.scrollTop).toBeLessThan(fast)
    finger(tile(TEXT), 'pointerup', 10, 104)
  })

  it('lights the place that scrolls in under a still finger, and drops there', async () => {
    await mountInPanel()
    under(null)
    finger(tile(TEXT), 'pointerdown')
    hold()
    finger(tile(TEXT), 'pointermove', 10, 495)
    expect(landing()).toEqual([])
    // The far column comes under the finger as the list scrolls; the finger itself has not moved.
    under(column(1))
    await frames(64)
    expect(landing()).toEqual(['end'])
    finger(tile(TEXT), 'pointerup', 10, 495)
    await frames(20)
    expect(store.layout!.rows[0].cells.map((stack) => stack.map((n) => n.nid))).toEqual([[CALLOUT, LAST], [TEXT]])
    const after = container.scrollTop
    await frames(300)
    expect(container.scrollTop).toBe(after)
  })

  it('stops at the end of the list, on a lift, and on Escape', async () => {
    await mountInPanel()
    under(null)
    finger(tile(TEXT), 'pointerdown')
    hold()
    finger(tile(TEXT), 'pointermove', 10, 520)
    await frames(3000)
    expect(container.scrollTop).toBe(1000)
    finger(tile(TEXT), 'pointerup', 10, 520)
    container.scrollTop = 0
    finger(tile(TEXT), 'pointerdown')
    hold()
    finger(tile(TEXT), 'pointermove', 10, 495)
    await frames(100)
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    const stopped = container.scrollTop
    expect(stopped).toBeGreaterThan(0)
    await frames(300)
    expect(container.scrollTop).toBe(stopped)
    finger(tile(TEXT), 'pointerup', 10, 495)
    expect(store.layout!.rows[0].cells[0].map((n) => n.nid)).toEqual([TEXT, CALLOUT, LAST])
  })

  it('never scrolls for a swipe, a mouse press, or a hold that has not landed', async () => {
    await mountInPanel()
    under(null)
    // A swipe: the finger moves before the press lands, so the browser scrolls, not the drag.
    finger(tile(TEXT), 'pointerdown', 10, 300)
    finger(tile(TEXT), 'pointermove', 10, 495)
    await frames(600)
    finger(tile(TEXT), 'pointerup', 10, 495)
    // A mouse keeps the browser's own drag.
    finger(tile(TEXT), 'pointerdown', 10, 495, 'mouse')
    hold()
    finger(tile(TEXT), 'pointermove', 10, 499, 'mouse')
    await frames(300)
    finger(tile(TEXT), 'pointerup', 10, 499, 'mouse')
    // A press near the edge that has not been held long enough.
    finger(tile(TEXT), 'pointerdown', 10, 495)
    finger(tile(TEXT), 'pointermove', 10, 496)
    await frames(200)
    finger(tile(TEXT), 'pointerup', 10, 496)
    expect(container.scrollTop).toBe(0)
  })

  it('scrolls the page when no panel around the rail scrolls', async () => {
    const view = document.scrollingElement ?? document.documentElement
    scrollable(view, 2000)
    await mount()
    under(null)
    finger(tile(TEXT), 'pointerdown')
    hold()
    // The page shows 0 to 800: 790 is near its bottom edge.
    finger(tile(TEXT), 'pointermove', 10, 790)
    await frames(200)
    expect(view.scrollTop).toBeGreaterThan(0)
    const down = view.scrollTop
    finger(tile(TEXT), 'pointermove', 10, 6)
    await frames(100)
    expect(view.scrollTop).toBeLessThan(down)
    finger(tile(TEXT), 'pointerup', 10, 6)
  })
})
