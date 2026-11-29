import { describe, expect, it } from 'vitest'
import { columnFull, dropSlot, MAX_COLUMN_BLOCKS, moveInTree, type LayerTree } from './canvas-tree'
import { dropMoveTarget, MAX_STACK } from '@/lib/entity-blocks/node-ops'
import * as rule from '@/lib/entity-blocks/column-drop'

// PROG-E6L: where a block dragged on the /pages/canvas layer tree lands. The rule is the Space page builder's drop
// rule, read on the canvas tree; a drop names a place as a drag sees it, and the answer is the slot a move takes.

const tree = (): LayerTree => [
  { id: 'r1', label: 'Row 1', columns: [[{ id: 'a', label: 'Callout' }, { id: 'b', label: 'Paragraph' }, { id: 'c', label: 'Text' }]] },
  { id: 'r2', label: 'Side by side', columns: [[{ id: 'd', label: 'Banner' }], []] },
]
const ids = (t: LayerTree) => t.map((row) => row.columns.map((stack) => stack.map((layer) => layer.id)))
const drop = (id: string, rowId: string, col: number, index: number) => dropSlot(tree(), id, { rowId, col, index })

describe('dropSlot', () => {
  it('lands in another column of the row, and in another row, at the place dropped on', () => {
    expect(drop('d', 'r2', 1, 0)).toEqual({ rowId: 'r2', col: 1, index: 0 })
    expect(drop('a', 'r2', 0, 0)).toEqual({ rowId: 'r2', col: 0, index: 0 })
    expect(drop('a', 'r2', 0, 9)).toEqual({ rowId: 'r2', col: 0, index: 1 })
    expect(drop('d', 'r1', 0, 1)).toEqual({ rowId: 'r1', col: 0, index: 1 })
  })
  it('answers a slot the tree takes as it is: the block ends up before the one it was dropped on', () => {
    // Down its own column: dropped on c (index 2), a ends up between b and c.
    const down = drop('a', 'r1', 0, 2)!
    expect(down).toEqual({ rowId: 'r1', col: 0, index: 1 })
    expect(ids(moveInTree(tree(), 'a', down))[0]).toEqual([['b', 'a', 'c']])
    const up = drop('c', 'r1', 0, 0)!
    expect(ids(moveInTree(tree(), 'c', up))[0]).toEqual([['c', 'a', 'b']])
    expect(ids(moveInTree(tree(), 'a', drop('a', 'r1', 0, 3)!))[0]).toEqual([['b', 'c', 'a']])
    expect(ids(moveInTree(tree(), 'b', drop('b', 'r2', 0, 0)!))).toEqual([[['a', 'c']], [['b', 'd'], []]])
  })
  it('is null for the place the block already has, and for a row or a column that is not there', () => {
    expect(drop('a', 'r1', 0, 0)).toBeNull()
    expect(drop('a', 'r1', 0, 1)).toBeNull()
    expect(drop('c', 'r1', 0, 3)).toBeNull()
    expect(drop('a', 'r9', 0, 0)).toBeNull()
    expect(drop('a', 'r1', 1, 0)).toBeNull()
    expect(drop('nope', 'r2', 1, 0)).toBeNull()
  })
  it('refuses a column at the cap, and says it is full only for a column that would take one more', () => {
    const full = tree()
    full[1]!.columns[1] = Array.from({ length: MAX_COLUMN_BLOCKS }, (_, i) => ({ id: `x${i}`, label: 'Text' }))
    expect(dropSlot(full, 'd', { rowId: 'r2', col: 1, index: 0 })).toBeNull()
    expect(columnFull(full, 'd', { rowId: 'r2', col: 1 })).toBe(true)
    expect(columnFull(full, 'a', { rowId: 'r2', col: 1 })).toBe(true)
    // A reorder inside the full column adds nothing to it.
    expect(columnFull(full, 'x3', { rowId: 'r2', col: 1 })).toBe(false)
    expect(dropSlot(full, 'x3', { rowId: 'r2', col: 1, index: 0 })).toEqual({ rowId: 'r2', col: 1, index: 0 })
    expect(columnFull(tree(), 'd', { rowId: 'r2', col: 1 })).toBe(false)
    expect(columnFull(full, 'nope', { rowId: 'r2', col: 1 })).toBe(false)
  })
  it('is the Space page builder rule itself, from the module that carries no block registry', () => {
    expect(rule.dropMoveTarget).toBe(dropMoveTarget)
    expect(rule.MAX_STACK).toBe(MAX_STACK)
    expect(MAX_COLUMN_BLOCKS).toBe(MAX_STACK)
  })
})
