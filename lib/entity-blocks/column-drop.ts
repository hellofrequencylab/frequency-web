// WHERE A DRAGGED BLOCK LANDS (PROG-E6H, PROG-E6J), on its own so a client chunk can take it (PROG-E6L). PURE: no
// React, no DOM and no block registry. `node-ops.ts` re-exports everything here, so the Space page builder reads
// the rule where it always did; the /pages/canvas layer tree reads it from here, because node-ops carries the
// block registry and the canvas chunk must not.

import { reorder } from '@/lib/builder/gesture'

/** The most blocks one column holds. One more would be dropped when the page is normalized. */
export const MAX_STACK = 12

/** A place in a section a dragged block is dropped on: before the block now at `index` of column `col`
 *  (index = the column's length is its end). Counted before the dragged block leaves, as a drop sees it. */
export type ColumnDrop = { rowId: string; col: number; index: number }

/** Where a DRAGGED block lands (PROG-E6H), the twin of `columnMoveTarget` for a drop: a place inside its own
 *  column, or any place in another column, of its own section or of any other section (PROG-E6J). `rows`
 *  carries block KEYS only, so both canvas stores answer through this one function. The order inside a
 *  column is the shared drag rule (`reorder`, lib/builder/gesture.ts). Null, so nothing moves, when the
 *  block is not placed, the section or the column does not exist, the block would land where it already is,
 *  or the column that would take it is at the stack cap (normalizing would drop the block that just
 *  arrived), exactly as the button refuses. Another section is a landing place because a move adds nothing
 *  to the page: the per-type limits and the live data section caps count the whole page, not a section. */
export function dropMoveTarget(
  rows: readonly { id: string; cells: readonly (readonly string[])[] }[],
  key: string,
  drop: ColumnDrop,
): ColumnDrop | null {
  const row = rows.find((r) => r.id === drop.rowId)
  const home = rows.find((r) => r.cells.some((cell) => cell.includes(key)))
  const stack = row?.cells[drop.col]
  if (!row || !home || !stack || !Number.isInteger(drop.index) || drop.index < 0) return null
  if (home !== row || home.cells.findIndex((cell) => cell.includes(key)) !== drop.col) {
    if (stack.length >= MAX_STACK) return null
    return { rowId: row.id, col: drop.col, index: Math.min(drop.index, stack.length) }
  }
  const at = stack.indexOf(key)
  const index = reorder(stack, at, Math.min(drop.index, stack.length)).indexOf(key)
  return index === at ? null : { rowId: row.id, col: drop.col, index }
}
