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
import type { NodeLayout } from '@/lib/entity-blocks/node-tree'
import { sectionStepDrop } from '@/lib/entity-blocks/column-drop'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// LIVE-4630: a keyboard way across sections in the Space page builder rail. Alt and Up or Down past the end
// of a block's column moves it into the section above or below, through the drag's own drop rule, said for a
// screen reader, refused with a reason at a full column, and saved through the one draft write.

const TEXT = 'ntext000001', CALLOUT = 'ncallout001', ALONE = 'nalone00001'
const page = (left?: { nid: string; type: string }[]): NodeLayout => ({
  rows: [
    { id: 'r0', columns: 1, cells: [[{ nid: ALONE, type: 'editorial' }]] },
    { id: 'r1', columns: 2, cells: [left ?? [{ nid: TEXT, type: 'text', content: { text: 'Left words' } }, { nid: CALLOUT, type: 'callout' }], []] },
  ],
  bench: [],
})
const twelve = Array.from({ length: 12 }, (_, i) => ({ nid: `nfull${String(i).padStart(6, '0')}`, type: 'text' }))

let root: Root, container: HTMLDivElement
let store: NonNullable<ReturnType<typeof useNodeLayout>>
function Probe() { const s = useNodeLayout()!; useEffect(() => { store = s }, [s]); return null }
const saved = vi.fn(async (_layout: NodeLayout) => ({}))

beforeEach(() => {
  vi.useFakeTimers()
  saved.mockClear(); saveSpaceGridLayout.mockClear()
  Element.prototype.scrollIntoView = vi.fn()
  globalThis.ResizeObserver = class { constructor(_callback?: unknown) {} observe() {} disconnect() {} unobserve() {} } as never
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
})
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.useRealTimers(); vi.unstubAllGlobals() })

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
const cells = () => store.layout!.rows.map((row) => row.cells.map((stack) => stack.map((n) => n.nid)))
const said = () => container.querySelector('[role="status"].sr-only')?.textContent
const frame = () => act(async () => { await vi.advanceTimersByTimeAsync(20) })
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(700) })
async function press(target: HTMLElement, key: string) {
  const event = new KeyboardEvent('keydown', { key, altKey: true, bubbles: true, cancelable: true })
  await act(async () => { target.dispatchEvent(event) })
  await frame()
  return event
}

describe('sectionStepDrop', () => {
  const rows = [
    { id: 'r0', cells: [['a']] },
    { id: 'r1', cells: [['b', 'c'], ['d']] },
  ]
  it('names the end of the column above and the start of the column below, clamping the column', () => {
    expect(sectionStepDrop(rows, 'b', -1)).toEqual({ rowId: 'r0', col: 0, index: 1 })
    expect(sectionStepDrop(rows, 'd', -1)).toEqual({ rowId: 'r0', col: 0, index: 1 })
    expect(sectionStepDrop(rows, 'a', 1)).toEqual({ rowId: 'r1', col: 0, index: 0 })
  })
  it('leaves a block with room in its own column, at the first or last section, or not placed', () => {
    expect(sectionStepDrop(rows, 'b', 1)).toBeNull()
    expect(sectionStepDrop(rows, 'c', -1)).toBeNull()
    expect(sectionStepDrop(rows, 'a', -1)).toBeNull()
    expect(sectionStepDrop(rows, 'c', 1)).toBeNull()
    expect(sectionStepDrop(rows, 'zz', 1)).toBeNull()
  })
})

describe('Space page builder rail, a keyboard move across sections', () => {
  it('moves a block down into the next section with Alt and Down past its column end, says so, and saves once', async () => {
    await mountNodes()
    const event = await press(tile(ALONE), 'ArrowDown')
    expect(event.defaultPrevented).toBe(true)
    expect(cells()).toEqual([[[]], [[ALONE, TEXT, CALLOUT], []]])
    expect(said()).toBe('Editorial section moved to section 2, place 1 in column 1.')
    expect(document.activeElement).toBe(tile(ALONE))
    await settle()
    expect(saved).toHaveBeenCalledTimes(1)
    expect(saved.mock.calls[0][0].rows[1].cells[0].map((n) => n.nid)).toEqual([ALONE, TEXT, CALLOUT])
  })

  it('moves a block up into the section above with Alt and Up from the top of its column', async () => {
    await mountNodes()
    await press(tile(TEXT), 'ArrowUp')
    expect(cells()).toEqual([[[ALONE, TEXT]], [[CALLOUT], []]])
    expect(store.layout!.rows[0].cells[0][1].content).toEqual({ text: 'Left words' })
    expect(said()).toBe('Text moved to section 1, place 2 in column 1.')
  })

  it('still nudges inside the column while there is room, and moves nothing past the first section', async () => {
    await mountNodes()
    await press(tile(TEXT), 'ArrowDown')
    expect(cells()).toEqual([[[ALONE]], [[CALLOUT, TEXT], []]])
    const before = store.layout
    expect((await press(tile(ALONE), 'ArrowUp')).defaultPrevented).toBe(true)
    expect(store.layout).toBe(before)
  })

  it('refuses a column at the 12 block cap and says why', async () => {
    await mountNodes(page(twelve))
    const before = store.layout
    await press(tile(ALONE), 'ArrowDown')
    expect(store.layout).toBe(before)
    expect(said()).toBe('Column 1 of section 2 is full. Editorial section stayed where it was.')
    await settle()
    expect(saved).not.toHaveBeenCalled()
  })

  it('moves a block on the type-keyed store too, through the same Space draft save', async () => {
    const rows = [
      { id: 'r0', columns: 1 as const, cells: [['editorial']] },
      { id: 'r1', columns: 2 as const, cells: [['text', 'callout'], []] },
    ]
    await act(async () => {
      root.render(<SpaceCanvasEditorMount slug="acme" rows={rows} content={{ text: { text: 'Left words' } }} />)
    })
    await press(tile('text'), 'ArrowUp')
    await settle()
    expect(saveSpaceGridLayout).toHaveBeenCalled()
    const sent = saveSpaceGridLayout.mock.calls.at(-1)![1] as { rows: { cells: string[][] }[] }
    expect(sent.rows[0].cells).toEqual([['editorial', 'text']])
    expect(sent.rows[1].cells).toEqual([['callout'], []])
  })
})
