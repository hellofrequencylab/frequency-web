// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/app/(main)/spaces/[slug]/settings/profile/actions', () => ({ saveSpaceGridLayout: vi.fn() }))
import { NodeEmailCanvasEditor } from './email-canvas-editor'
import { NodeLayoutProvider, useNodeLayout } from '@/components/entity-blocks/node-layout-store'
import type { NodeLayout } from '@/lib/entity-blocks/node-tree'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// EMAIL-162 (plan 4.2): a block moves by finger, pen or mouse (pointer events), not HTML5 drag, which never
// fires on iPhone. The arrow keys still move it.

const seed: NodeLayout = {
  rows: [
    { id: 'r1', columns: 1, cells: [[{ nid: 'n1', type: 'text', content: { text: 'One' } }]] },
    { id: 'r2', columns: 1, cells: [[{ nid: 'n2', type: 'text', content: { text: 'Two' } }]] },
    { id: 'r3', columns: 1, cells: [[{ nid: 'n3', type: 'text', content: { text: 'Three' } }]] },
  ],
  bench: [],
} as NodeLayout

let root: Root, container: HTMLDivElement
let store: NonNullable<ReturnType<typeof useNodeLayout>>
function Probe() {
  const s = useNodeLayout()!
  useEffect(() => { store = s }, [s])
  useEffect(() => { s.seed(seed) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

beforeEach(async () => {
  Element.prototype.scrollIntoView = vi.fn()
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
  await act(async () => {
    root.render(
      <NodeLayoutProvider save={async () => ({})}>
        <Probe />
        <NodeEmailCanvasEditor />
      </NodeLayoutProvider>,
    )
  })
})
afterEach(async () => { await act(async () => root.unmount()); container.remove() })

const texts = () => store.layout!.rows.map((r) => (r.cells[0][0].content as { text?: string } | undefined)?.text)
const handles = () => [...container.querySelectorAll<HTMLElement>('[data-sort-handle]')]
const rows = () => [...container.querySelectorAll<HTMLElement>('li[data-sort-id]')]
const fire = async (el: Element, type: string, y: number) => {
  await act(async () => { el.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: 10, clientY: y, button: 0 })) })
}

describe('email canvas touch sort (EMAIL-162)', () => {
  it('has no HTML5 draggable handle left', () => {
    expect(container.querySelector('[draggable="true"]')).toBeNull()
    expect(handles()).toHaveLength(3)
  })

  it('moves a block when a finger drags its handle onto another row', async () => {
    const target = rows()[2]
    document.elementFromPoint = vi.fn(() => target)
    const h = handles()[0]
    await fire(h, 'pointerdown', 10)
    await fire(h, 'pointermove', 80)
    await fire(h, 'pointerup', 80)
    expect(texts()).toEqual(['Two', 'Three', 'One'])
  })

  it('does nothing on a tap that never moves', async () => {
    document.elementFromPoint = vi.fn(() => rows()[2])
    const h = handles()[0]
    await fire(h, 'pointerdown', 10)
    await fire(h, 'pointermove', 12)
    await fire(h, 'pointerup', 12)
    expect(texts()).toEqual(['One', 'Two', 'Three'])
  })

  it('still moves with the arrow keys', async () => {
    await act(async () => { handles()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })) })
    expect(texts()).toEqual(['Two', 'One', 'Three'])
  })
})
