import { describe, expect, it } from 'vitest'
import { acrossSlot, MAX_COLUMN_BLOCKS, moveInTree, treeLayers, type LayerTree } from './canvas-tree'
import { layerColumnTarget } from '@/lib/sites/editor/layer-focus'
import { MAX_STACK } from '@/lib/entity-blocks/node-ops'

// PROG-E6K: where a block goes when it moves one column over on the /pages/canvas layer tree. The rule is the
// website Layers one (layerColumnTarget), read with a row as the holding block.

const tree = (): LayerTree => [
  { id: 'r1', label: 'Row 1', columns: [[{ id: 'a', label: 'Callout' }, { id: 'b', label: 'Paragraph' }]] },
  { id: 'r2', label: 'Side by side', columns: [[{ id: 'c', label: 'Banner' }, { id: 'd', label: 'Text' }], [{ id: 'e', label: 'Events' }]] },
  { id: 'r3', label: 'Row 3', columns: [[], [{ id: 'f', label: 'Links' }]] },
]

describe('acrossSlot', () => {
  it('names the end of the neighbouring column of the same row', () => {
    expect(acrossSlot(tree(), 'c', 1)).toEqual({ rowId: 'r2', col: 1, index: 1 })
    expect(acrossSlot(tree(), 'e', -1)).toEqual({ rowId: 'r2', col: 0, index: 2 })
    // An empty column takes a block.
    expect(acrossSlot(tree(), 'f', -1)).toEqual({ rowId: 'r3', col: 0, index: 0 })
  })
  it('is null with nowhere to go: one column, the edge, or a block that is not on the page', () => {
    expect(acrossSlot(tree(), 'a', 1)).toBeNull()
    expect(acrossSlot(tree(), 'a', -1)).toBeNull()
    expect(acrossSlot(tree(), 'c', -1)).toBeNull()
    expect(acrossSlot(tree(), 'e', 1)).toBeNull()
    expect(acrossSlot(tree(), 'nope', 1)).toBeNull()
  })
  it('never crosses into another row', () => {
    for (const id of treeLayers(tree()).map((layer) => layer.id)) {
      for (const direction of [-1, 1] as const) {
        const to = acrossSlot(tree(), id, direction)
        if (to) expect(tree().find((row) => row.id === to.rowId)!.columns.flat().some((layer) => layer.id === id)).toBe(true)
      }
    }
  })
  it('refuses a column at the stack cap, which is the page store’s own', () => {
    expect(MAX_COLUMN_BLOCKS).toBe(MAX_STACK)
    const full = tree()
    full[1]!.columns[1] = Array.from({ length: MAX_COLUMN_BLOCKS }, (_, i) => ({ id: `x${i}`, label: 'Text' }))
    expect(acrossSlot(full, 'c', 1)).toBeNull()
    full[1]!.columns[1] = full[1]!.columns[1]!.slice(1)
    expect(acrossSlot(full, 'c', 1)).toEqual({ rowId: 'r2', col: 1, index: MAX_COLUMN_BLOCKS - 1 })
  })
  it('answers as the website Layers rule does, and the slot is one moveInTree takes', () => {
    const nodes = tree().map((row) => ({ id: row.id, slots: row.columns.map((stack, col) => ({ key: String(col), children: stack.map((layer) => ({ id: layer.id, slots: [] })) })) }))
    expect(layerColumnTarget(nodes, 'c', 1)).toEqual({ parentId: 'r2', slotKey: '1', index: 1 })
    const moved = moveInTree(tree(), 'c', acrossSlot(tree(), 'c', 1)!)
    expect(moved[1]!.columns.map((stack) => stack.map((layer) => layer.id))).toEqual([['d'], ['e', 'c']])
  })
})
