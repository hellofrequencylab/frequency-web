// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { moveInTree, type LayerSlot, type LayerTree } from '@/lib/builder/canvas-tree'
import { LayerList } from './layer-list'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// PROG-E6K. The /pages/canvas layer tree takes the website Layers keyboard model: one tab stop that follows focus,
// arrows that walk every row, Enter to pick, Delete to remove, and Alt and Left or Right (with a pointer twin on the
// selected row) to send a block to the neighbouring column. Driven the way a person drives it, measured on what the
// list reports and on where focus is.

const TREE: LayerTree = [
  { id: 'r1', label: 'Row 1', columns: [[{ id: 'a', label: 'Callout' }, { id: 'b', label: 'Paragraph' }]] },
  { id: 'r2', label: 'Side by side', columns: [[{ id: 'c', label: 'Banner' }], [{ id: 'd', label: 'Events' }]] },
]
const twelve = Array.from({ length: 12 }, (_, i) => ({ id: `f${i}`, label: `Text ${i + 1}` }))

let root: ReturnType<typeof createRoot> | null = null
let host: HTMLElement
const onMove = vi.fn(), onSelect = vi.fn(), onRemove = vi.fn()
/** The list over a tree that takes its own moves, as the canvas does. */
function Live({ start, selected = null, remove = true }: { start: LayerTree; selected?: string | null; remove?: boolean }) {
  const [tree, setTree] = useState(start)
  const [picked, setPicked] = useState(selected)
  return (
    <LayerList
      layers={[]} onChange={vi.fn()} tree={tree} selectedId={picked}
      onSelect={(id) => { onSelect(id); setPicked(id) }}
      onMove={(id: string, to: LayerSlot) => { onMove(id, to); setTree((now) => moveInTree(now, id, to)) }}
      onRemove={remove ? onRemove : undefined}
    />
  )
}
const mount = async (ui: React.ReactNode) => {
  onMove.mockClear(); onSelect.mockClear(); onRemove.mockClear()
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => root!.render(ui))
}
afterEach(async () => { await act(async () => root?.unmount()); root = null; host?.remove() })

const name = (id: string) => host.querySelector<HTMLElement>(`[data-layer="${id}"] [data-layer-name]`)!
const stops = () => Array.from(host.querySelectorAll<HTMLElement>('[data-layer-name]')).filter((el) => el.tabIndex === 0).map((el) => el.closest('[data-layer]')!.getAttribute('data-layer'))
const press = async (el: Element, key: string, mods: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mods })
  await act(async () => { el.dispatchEvent(event) })
  return event
}
const focus = (el: HTMLElement) => act(async () => { el.focus() })
const said = () => host.querySelector('[role="status"]')?.textContent
const order = () => Array.from(host.querySelectorAll('[data-layer]')).map((el) => el.getAttribute('data-layer'))
const button = (label: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)

describe('one tab stop', () => {
  it('is the selected block, else the first, and the buttons of every other row are out of the tab order', async () => {
    await mount(<Live start={TREE} />)
    expect(stops()).toEqual(['a'])
    expect(button('Move Callout down')!.tabIndex).toBe(0)
    expect(button('Move Paragraph down')!.tabIndex).toBe(-1)
    expect(button('Edit Banner')!.tabIndex).toBe(-1)
    await act(async () => root!.render(<Live key="again" start={TREE} selected="c" />))
    expect(stops()).toEqual(['c'])
    expect(name('c').getAttribute('aria-current')).toBe('true')
  })

  it('follows focus, whichever part of a row takes it', async () => {
    await mount(<Live start={TREE} selected="c" />)
    await focus(name('b'))
    expect(stops()).toEqual(['b'])
    await focus(button('Move Events up')!)
    expect(stops()).toEqual(['d'])
    expect(button('Move Events up')!.tabIndex).toBe(0)
  })
})

describe('arrows, Home and End', () => {
  it('walk every row in reading order, across columns and rows, and move nothing', async () => {
    await mount(<Live start={TREE} />)
    await focus(name('a'))
    expect((await press(name('a'), 'ArrowDown')).defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(name('b'))
    await press(name('b'), 'ArrowDown')
    expect(document.activeElement).toBe(name('c'))
    await press(name('c'), 'ArrowDown')
    expect(document.activeElement).toBe(name('d'))
    expect(stops()).toEqual(['d'])
    // The last row: nowhere further, and the key is left to the browser.
    expect((await press(name('d'), 'ArrowDown')).defaultPrevented).toBe(false)
    await press(name('d'), 'Home')
    expect(document.activeElement).toBe(name('a'))
    await press(name('a'), 'End')
    expect(document.activeElement).toBe(name('d'))
    await press(name('d'), 'ArrowUp')
    expect(document.activeElement).toBe(name('c'))
    expect(onMove).not.toHaveBeenCalled()
  })

  it('work on the flat list too', async () => {
    await mount(<LayerList layers={[{ id: 'a', label: 'Banner' }, { id: 'b', label: 'Story' }]} onChange={vi.fn()} />)
    expect(stops()).toEqual(['a'])
    await focus(name('a'))
    await press(name('a'), 'End')
    expect(document.activeElement).toBe(name('b'))
    expect(stops()).toEqual(['b'])
  })
})

describe('Enter, Space and Delete', () => {
  it('pick the row for the inspector, from the row and not from a button inside it', async () => {
    await mount(<Live start={TREE} />)
    expect((await press(name('b'), 'Enter')).defaultPrevented).toBe(true)
    expect(onSelect).toHaveBeenLastCalledWith('b')
    await press(name('c'), ' ')
    expect(onSelect).toHaveBeenLastCalledWith('c')
    onSelect.mockClear()
    expect((await press(button('Move Callout down')!, 'Enter')).defaultPrevented).toBe(false)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('remove the block, say so, and pass focus to the next row', async () => {
    await mount(<Live start={TREE} />)
    await focus(name('b'))
    expect((await press(name('b'), 'Delete')).defaultPrevented).toBe(true)
    expect(onRemove.mock.calls).toEqual([['b']])
    expect(said()).toBe('Paragraph removed')
    expect(document.activeElement).toBe(name('c'))
    // The last row passes focus back to the one before it.
    await press(name('d'), 'Backspace')
    expect(onRemove).toHaveBeenLastCalledWith('d')
    expect(document.activeElement).toBe(name('c'))
    // A button inside the row keeps Delete for itself.
    await press(button('Edit Callout')!, 'Delete')
    expect(onRemove).toHaveBeenCalledTimes(2)
  })

  it('leave Delete alone on a page that cannot change', async () => {
    await mount(<Live start={TREE} remove={false} />)
    expect((await press(name('b'), 'Delete')).defaultPrevented).toBe(false)
    expect(onRemove).not.toHaveBeenCalled()
    expect(host.textContent).not.toContain('Delete takes it off the page')
  })
})

describe('a move across columns', () => {
  it('sends the block to the end of the neighbouring column on Alt and an arrow, says so, and keeps focus on it', async () => {
    await mount(<Live start={TREE} />)
    await focus(name('c'))
    expect((await press(name('c'), 'ArrowRight', { altKey: true })).defaultPrevented).toBe(true)
    expect(onMove.mock.calls).toEqual([['c', { rowId: 'r2', col: 1, index: 1 }]])
    expect(order()).toEqual(['a', 'b', 'd', 'c'])
    expect(said()).toBe('Banner moved to column 2')
    expect(document.activeElement).toBe(name('c'))
    await press(name('c'), 'ArrowLeft', { altKey: true })
    expect(onMove).toHaveBeenLastCalledWith('c', { rowId: 'r2', col: 0, index: 0 })
    expect(said()).toBe('Banner moved to column 1')
    expect(document.activeElement).toBe(name('c'))
  })

  it('always takes Alt and Left or Right on a row, so Back never fires, and moves nothing with nowhere to go', async () => {
    await mount(<Live start={TREE} />)
    // A one column row, the left edge, and a button inside a row.
    expect((await press(name('a'), 'ArrowLeft', { altKey: true })).defaultPrevented).toBe(true)
    expect((await press(name('a'), 'ArrowRight', { altKey: true })).defaultPrevented).toBe(true)
    expect((await press(name('c'), 'ArrowLeft', { altKey: true })).defaultPrevented).toBe(true)
    expect((await press(button('Edit Callout')!, 'ArrowLeft', { altKey: true })).defaultPrevented).toBe(true)
    expect(onMove).not.toHaveBeenCalled()
  })

  it('refuses a column that already holds 12 blocks', async () => {
    const full: LayerTree = [{ id: 'r1', label: 'Row 1', columns: [[{ id: 'a', label: 'Callout' }], twelve] }]
    await mount(<Live start={full} selected="a" />)
    expect((await press(name('a'), 'ArrowRight', { altKey: true })).defaultPrevented).toBe(true)
    expect(onMove).not.toHaveBeenCalled()
    expect(host.querySelector('[data-across]')).toBeNull()
  })

  it('gives the selected row Move left and Move right at 44px, only the sides that exist', async () => {
    await mount(<Live start={TREE} selected="c" />)
    expect(host.querySelectorAll('[data-across]')).toHaveLength(1)
    const right = button('Move Banner right')!
    expect(right.className).toContain('min-h-11')
    expect(right.className).toContain('min-w-11')
    expect(button('Move Banner left')).toBeNull()
    await act(async () => right.click())
    expect(onMove.mock.calls).toEqual([['c', { rowId: 'r2', col: 1, index: 1 }]])
    expect(said()).toBe('Banner moved to column 2')
    // Now in the right column: only Move left is offered.
    expect(button('Move Banner right')).toBeNull()
    expect(button('Move Banner left')).not.toBeNull()
    // A block in a one column row, selected, has neither.
    await act(async () => button('Edit Callout')!.click())
    expect(host.querySelector('[data-across]')).toBeNull()
  })
})

describe('the moves that were there before', () => {
  it('still move a block along its column and past its end with Alt and Up or Down', async () => {
    await mount(<Live start={TREE} />)
    await press(name('a'), 'ArrowDown', { altKey: true })
    expect(onMove).toHaveBeenLastCalledWith('a', { rowId: 'r1', col: 0, index: 1 })
    await press(name('a'), 'ArrowDown', { altKey: true })
    expect(onMove).toHaveBeenLastCalledWith('a', { rowId: 'r2', col: 0, index: 0 })
    expect(document.activeElement).toBe(name('a'))
  })
})
