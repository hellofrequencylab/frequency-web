// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
const saveSpaceGridLayout = vi.hoisted(() => vi.fn(async (_slug: string, _layout: unknown) => ({})))
vi.mock('@/app/(main)/spaces/[slug]/settings/profile/actions', () => ({ saveSpaceGridLayout }))
vi.mock('@/components/entity-blocks/space-publish-fab', () => ({ SpacePublishFab: () => null }))
import { SpaceCanvasEditorMount } from './space-canvas-editor-mount'
import { NodeSpaceCanvasEditor } from './space-canvas-editor'
import { NodeLayoutProvider, useNodeLayout } from '@/components/entity-blocks/node-layout-store'
import { sanitizeNodeLayout } from '@/lib/entity-blocks/node-ops'
import type { NodeLayout } from '@/lib/entity-blocks/node-tree'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// PROG-E6J: a block tile in the Space page builder rail is dragged BETWEEN sections, by a mouse and by a
// long press on touch, through the one drop rule. Measured on the store and on what the draft save is sent.

const ALONE = 'nalone00001', TEXT = 'ntext000001', CALLOUT = 'ncallout001', EVENTS = 'nevents0001'
const page = (last: { nid: string; type: string }[] = []): NodeLayout => ({
  rows: [
    { id: 'r0', columns: 1, cells: [[{ nid: ALONE, type: 'editorial' }]] },
    { id: 'r1', columns: 2, cells: [[{ nid: TEXT, type: 'text', content: { text: 'Left words' } }, { nid: CALLOUT, type: 'callout' }], [{ nid: EVENTS, type: 'events' }]] },
    { id: 'r2', columns: 2, cells: [[], last] },
  ],
  bench: [],
})
const twelve = Array.from({ length: 12 }, (_, i) => ({ nid: `nfull${String(i).padStart(6, '0')}`, type: 'text' }))

let root: Root, container: HTMLDivElement
let store: NonNullable<ReturnType<typeof useNodeLayout>>
function Probe() { const s = useNodeLayout()!; useEffect(() => { store = s }, [s]); return null }
const saved = vi.fn(async (_layout: NodeLayout) => ({}))
const pointAt = document.elementFromPoint

beforeEach(() => {
  vi.useFakeTimers()
  saved.mockClear(); saveSpaceGridLayout.mockClear()
  Element.prototype.scrollIntoView = vi.fn()
  globalThis.ResizeObserver = class { constructor(_callback?: unknown) {} observe() {} disconnect() {} unobserve() {} } as never
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount()); container.remove(); vi.useRealTimers()
  Object.assign(document, { elementFromPoint: pointAt })
})

async function mountNodes(doc: NodeLayout = page()) {
  await act(async () => {
    root.render(
      <NodeLayoutProvider save={saved}>
        <Probe />
        <NodeSpaceCanvasEditor loomScope="acme" />
      </NodeLayoutProvider>,
    )
  })
  await act(async () => store.seed(doc))
}
const tile = (key: string) => container.querySelector<HTMLButtonElement>(`li button[data-layer-id="${key}"]`)!
const column = (rowId: string, col: number) => container.querySelector<HTMLElement>(`[data-drop-key="${rowId}:${col}"]`)!
const ids = (layout: NodeLayout = store.layout!) => layout.rows.map((row) => row.cells.map((stack) => stack.map((n) => n.nid)))
const said = () => container.querySelector('[role="status"].sr-only')?.textContent
const landing = () => Array.from(container.querySelectorAll<HTMLElement>('[data-landing]')).map((el) => el.dataset.landing)
const frame = () => act(async () => { await vi.advanceTimersByTimeAsync(20) })
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(700) })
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
const handle = (key: string) => tile(key).parentElement!

describe('Space page builder, a long press drag between sections', () => {
  it('drops a block into a column of another section, shows where, says so, and saves the draft', async () => {
    await mountNodes()
    finger(tile(TEXT), 'pointerdown')
    hold()
    under(column('r2', 1))
    finger(tile(TEXT), 'pointermove')
    expect(landing()).toEqual(['end'])
    expect(column('r2', 1).querySelector('[data-landing="end"]')).not.toBeNull()
    finger(tile(TEXT), 'pointerup')
    await frame()
    expect(ids()).toEqual([[[ALONE]], [[CALLOUT], [EVENTS]], [[], [TEXT]]])
    expect(store.layout!.rows[2].cells[1][0].content).toEqual({ text: 'Left words' })
    expect(said()).toBe('Text moved to section 3, place 1 in column 2.')
    expect(landing()).toEqual([])
    expect(document.activeElement).toBe(tile(TEXT))
    await settle()
    expect(saved).toHaveBeenCalledTimes(1)
    expect(ids(saved.mock.calls[0][0])).toEqual([[[ALONE]], [[CALLOUT], [EVENTS]], [[], [TEXT]]])
  })

  it('drops a block before a tile of another section, up the page', async () => {
    await mountNodes()
    finger(tile(CALLOUT), 'pointerdown')
    hold()
    under(tile(ALONE))
    finger(tile(CALLOUT), 'pointermove')
    expect(landing()).toEqual(['before'])
    expect(tile(ALONE).closest('li')!.querySelector('[data-landing="before"]')).not.toBeNull()
    finger(tile(CALLOUT), 'pointerup')
    await frame()
    expect(ids()).toEqual([[[CALLOUT, ALONE]], [[TEXT], [EVENTS]], [[], []]])
    expect(said()).toBe('Callout moved to section 1, place 1 in column 1.')
  })

  it('carries a live data section to another section, and the write guard stores it once', async () => {
    await mountNodes()
    finger(tile(EVENTS), 'pointerdown')
    hold()
    under(column('r0', 0))
    finger(tile(EVENTS), 'pointermove')
    finger(tile(EVENTS), 'pointerup')
    await settle()
    expect(saved).toHaveBeenCalledTimes(1)
    const stored = sanitizeNodeLayout(saved.mock.calls[0][0], 'space')!
    expect(stored.rows.map((row) => row.cells.map((stack) => stack.map((n) => n.type)))).toEqual([[['editorial', 'events']], [['text', 'callout'], []], [[], []]])
  })

  it('refuses a full column of another section, says which, and drops nothing', async () => {
    await mountNodes(page(twelve))
    const before = store.layout
    finger(tile(TEXT), 'pointerdown')
    hold()
    under(column('r2', 1))
    finger(tile(TEXT), 'pointermove')
    expect(landing()).toEqual(['full'])
    expect(column('r2', 1).textContent).toContain('This column is full. It holds 12 blocks.')
    finger(tile(TEXT), 'pointerup')
    expect(store.layout).toBe(before)
    expect(said()).toBe('Column 2 of section 3 is full. Text stayed where it was.')
    await settle()
    expect(saved).not.toHaveBeenCalled()
  })

  it('moves nothing on Escape, or on a drop that changes nothing', async () => {
    await mountNodes()
    const before = store.layout
    finger(tile(TEXT), 'pointerdown')
    hold()
    under(column('r2', 0))
    finger(tile(TEXT), 'pointermove')
    expect(landing()).toEqual(['end'])
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(landing()).toEqual([])
    finger(tile(TEXT), 'pointerup')
    expect(store.layout).toBe(before)
    // The only block of a section, dropped on its own column: the place it already has.
    finger(tile(ALONE), 'pointerdown')
    hold()
    under(column('r0', 0))
    finger(tile(ALONE), 'pointermove')
    expect(landing()).toEqual([])
    finger(tile(ALONE), 'pointerup')
    expect(store.layout).toBe(before)
    expect(said()).toBe('Editorial section stayed where it was.')
    await settle()
    expect(saved).not.toHaveBeenCalled()
  })
})

describe('Space page builder, a mouse drag between sections', () => {
  it('drags a tile by its header into another section and saves the draft', async () => {
    await mountNodes()
    drag(handle(TEXT), 'dragstart')
    expect(drag(column('r0', 0), 'dragover').defaultPrevented).toBe(true)
    expect(landing()).toEqual(['end'])
    drag(column('r0', 0), 'drop')
    await frame()
    expect(ids()).toEqual([[[ALONE, TEXT]], [[CALLOUT], [EVENTS]], [[], []]])
    expect(said()).toBe('Text moved to section 1, place 2 in column 1.')
    await settle()
    expect(saved).toHaveBeenCalledTimes(1)
  })

  it('does not let a full column of another section take the drop, and Escape ends with nothing moved', async () => {
    await mountNodes(page(twelve))
    const before = store.layout
    drag(handle(TEXT), 'dragstart')
    expect(drag(column('r2', 1), 'dragover').defaultPrevented).toBe(false)
    expect(landing()).toEqual(['full'])
    expect(drag(column('r2', 0), 'dragover').defaultPrevented).toBe(true)
    // The browser ends an HTML drag with dragend and no drop on Escape.
    drag(handle(TEXT), 'dragend')
    expect(landing()).toEqual([])
    expect(store.layout).toBe(before)
    expect(said()).toBe('Text stayed where it was.')
  })
})

describe('Space page builder, a drag between sections on the type-keyed store', () => {
  it('saves a long press drop in another section through the Space draft save', async () => {
    const rows = [
      { id: 'r0', columns: 1 as const, cells: [['editorial']] },
      { id: 'r1', columns: 2 as const, cells: [['text', 'callout'], ['events']] },
    ]
    await act(async () => {
      root.render(<SpaceCanvasEditorMount slug="acme" rows={rows} content={{ text: { text: 'Left words' } }} />)
    })
    finger(tile('text'), 'pointerdown')
    hold()
    under(tile('editorial'))
    finger(tile('text'), 'pointermove')
    finger(tile('text'), 'pointerup')
    await settle()
    expect(saveSpaceGridLayout).toHaveBeenCalled()
    const [slug, layout] = saveSpaceGridLayout.mock.calls.at(-1)!
    expect(slug).toBe('acme')
    const sent = layout as { rows: { cells: string[][] }[]; content: Record<string, unknown> }
    expect(sent.rows.map((row) => row.cells)).toEqual([[['text', 'editorial']], [['callout'], ['events']]])
    expect(sent.content.text).toEqual({ text: 'Left words' })
    expect(said()).toBe('Text moved to section 1, place 1 in column 1.')
  })
})
