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

/** The place a block is offered when Alt and Up or Down runs past the end of its column (LIVE-4630): the
 *  keyboard way across sections. Up from the first place of a column asks for the END of the same column of
 *  the section above; Down from the last place asks for the START of the same column of the section below
 *  (the column number is clamped to the columns that section has). Null while the block still has room to
 *  move inside its own column (the ordinary nudge), when there is no section that way, or the block is not
 *  placed. This only names the place: whether the block may land there is `dropMoveTarget`'s, the one drop
 *  rule the pointer drags use, so a full column refuses the same way it refuses a drag. */
export function sectionStepDrop(
  rows: readonly { id: string; cells: readonly (readonly string[])[] }[],
  key: string,
  direction: -1 | 1,
): ColumnDrop | null {
  const at = rows.findIndex((r) => r.cells.some((cell) => cell.includes(key)))
  if (at < 0) return null
  const col = rows[at].cells.findIndex((cell) => cell.includes(key))
  const stack = rows[at].cells[col]
  const index = stack.indexOf(key)
  if (direction === -1 ? index > 0 : index < stack.length - 1) return null
  const next = rows[at + direction]
  if (!next || next.cells.length === 0) return null
  const to = Math.min(col, next.cells.length - 1)
  return { rowId: next.id, col: to, index: direction === -1 ? next.cells[to].length : 0 }
}
