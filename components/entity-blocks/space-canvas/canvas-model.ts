import { useMemo } from 'react'
import { profilePaletteForKind, type EntityBlockDef } from '@/lib/entity-blocks/registry'
import {
  addRow,
  moveRow,
  nudgeBox,
  placeBlock,
  placedIds,
  removeBlock,
  removeRow,
  setRowHeaderOn,
  setRowSplit,
  setRowTitle,
  type BuilderLayout,
  type RowSplit,
} from '@/lib/entity-blocks/rows-ops'
import { addNode, canPlaceType, columnMoveTarget, dropMoveTarget, moveNodeAcross, moveNodeTo, nudgeNode, removeNode, type ColumnDrop } from '@/lib/entity-blocks/node-ops'
import {
  addNodeRow,
  moveNodeRow,
  removeNodeRow,
  setNodeRowHeaderOn,
  setNodeRowSplit,
  setNodeRowTitle,
} from '@/lib/entity-blocks/node-row-ops'
import { useProfileLayout } from '@/components/entity-blocks/profile-layout-context'
import { useNodeLayout } from '@/components/entity-blocks/node-layout-store'
import { nodeContentFor, resetNodeDeviceField, setNodeDeviceField } from '@/lib/builder/node-device-edit'
import { getNode } from '@/lib/entity-blocks/node-ops'
import type { BlockNode } from '@/lib/entity-blocks/node-tree'
import type { BuilderDevice } from '@/lib/builder/state'

// THE CANVAS MODEL (E0 task 12b, ADR-1852). What the on-canvas Space editor needs from whichever store drives
// it, in one shape: sections of blocks, each block with a KEY (its type on the live store, its node id on the
// node store), its TYPE (what it is) and its content bag, plus the operations the editor performs. The
// editor view is written once against this; `useLegacyCanvasModel` adapts the type-keyed store and
// `useNodeCanvasModel` the node store (ADR-1835), so the node path is a second adapter, not a second copy of
// a 550-line editor. A key is only ever compared and used as a React key or a Map key, never as a property
// name to write through (CodeQL js/remote-property-injection).

export interface CanvasBlock {
  key: string
  type: string
  content: Record<string, unknown>
  /** The node id, on the node store only; the canvas block selects by it. */
  nid?: string
}
export interface CanvasRow {
  id: string
  columns: number
  ratio?: string
  title?: string
  cells: CanvasBlock[][]
}
export interface CanvasModel {
  seeded: boolean
  saving: boolean
  rows: CanvasRow[]
  /** The palette types that can still be added (not placed on the live store; under their cap on the node store). */
  addable: EntityBlockDef[]
  addSection: () => void
  removeSection: (rowId: string) => void
  moveSection: (from: number, to: number) => void
  split: (rowId: string, split: RowSplit) => void
  sectionTitle: (rowId: string, value: string) => void
  /** Place a block of `type`; returns the key of the block to select. */
  place: (type: string, rowId: string, col: number) => string | null
  remove: (key: string) => void
  nudge: (key: string, delta: -1 | 1) => void
  /** The column index a block lands in when it moves one column over inside its section (-1 left, +1
   *  right), or null when there is nowhere to go (one column, already at that edge, the column is full). */
  acrossTarget: (key: string, direction: -1 | 1) => number | null
  /** Move a block one column over, to the end of that column. A no-op where `acrossTarget` is null. */
  across: (key: string, direction: -1 | 1) => void
  /** Where a dragged block lands when dropped on `drop` (a place in its own section or any other), or null
   *  when the drop is refused (the place it already has, a full column, a place that does not exist). */
  dropTarget: (key: string, drop: ColumnDrop) => ColumnDrop | null
  /** Drop a dragged block there. A no-op where `dropTarget` is null. */
  dropAt: (key: string, drop: ColumnDrop) => void
  setField: (key: string, field: string, value: unknown) => void
  /** Per-device settings (PROG-E5D), on the node store only. Absent on the type-keyed store, which has none:
   *  the editor then shows no device switcher and no notes. `fields` reads and writes for `device`. */
  devices?: {
    device: BuilderDevice
    setDevice: (device: BuilderDevice) => void
    /** Moves when words the canvas already shows were replaced from outside (a Reset to desktop). */
    epoch: number
    /** The stored node behind a block, for the notes that say where each setting comes from. */
    node: (key: string) => BlockNode | null
    /** Take one setting of a block back to desktop on the device in view. */
    reset: (key: string, field: string) => void
  }
}

export function useLegacyCanvasModel(): CanvasModel | null {
  const store = useProfileLayout()
  const placed = useMemo(() => placedIds(store?.rows ?? []), [store?.rows])
  if (!store) return null
  const layout: BuilderLayout = { rows: store.rows, hidden: store.hidden, content: store.content, style: store.style }
  const mutate = (next: BuilderLayout) => store.apply(next)
  return {
    seeded: store.seeded,
    saving: store.saving,
    rows: store.rows.map((row) => ({
      id: row.id,
      columns: row.columns,
      ratio: row.ratio,
      title: row.title,
      cells: row.cells.map((stack) => stack.map((id) => ({ key: id, type: id, content: store.content[id] ?? {} }))),
    })),
    addable: profilePaletteForKind('space').filter((b) => !placed.has(b.id)),
    addSection: () => mutate(addRow(layout)),
    removeSection: (rowId) => mutate(removeRow(layout, rowId)),
    moveSection: (from, to) => {
      if (to < 0 || to >= layout.rows.length) return
      mutate(moveRow(layout, from, to))
    },
    split: (rowId, s) => mutate(setRowSplit(layout, rowId, s)),
    // The section title is WYSIWYG: a non-blank title also turns its live header on; clearing drops both.
    sectionTitle: (rowId, value) => mutate(setRowHeaderOn(setRowTitle(layout, rowId, value), rowId, value.trim().length > 0)),
    place: (type, rowId, col) => {
      mutate(placeBlock(layout, type, rowId, col))
      return type
    },
    remove: (key) => mutate(removeBlock(layout, key)),
    nudge: (key, delta) => mutate(nudgeBox(layout, key, delta)),
    acrossTarget: (key, direction) => columnMoveTarget(layout.rows, key, direction)?.col ?? null,
    across: (key, direction) => {
      const target = columnMoveTarget(layout.rows, key, direction)
      if (target) mutate(placeBlock(layout, key, target.rowId, target.col, target.index))
    },
    dropTarget: (key, drop) => dropMoveTarget(layout.rows, key, drop),
    dropAt: (key, drop) => {
      const target = dropMoveTarget(layout.rows, key, drop)
      if (target) mutate(placeBlock(layout, key, target.rowId, target.col, target.index))
    },
    // patchContent folds over the freshest bag, so two writes in one tick both land.
    setField: (key, field, value) => store.patchContent(key, { [field]: value }),
  }
}

export function useNodeCanvasModel(): CanvasModel | null {
  const store = useNodeLayout()
  if (!store) return null
  const layout = store.layout
  const edit = store.edit
  // The device the builder is on (PROG-E5D). Desktop reads and writes each node's own `content`, as before.
  const device = store.device
  const palette = profilePaletteForKind('space')
  return {
    seeded: store.seeded && !!layout,
    saving: store.saving,
    rows: (layout?.rows ?? []).map((row) => ({
      id: row.id,
      columns: row.columns,
      ratio: row.ratio,
      title: row.title,
      cells: row.cells.map((stack) => stack.map((n) => ({ key: n.nid, type: n.type, content: nodeContentFor(n, device), nid: n.nid }))),
    })),
    addable: layout ? palette.filter((b) => canPlaceType(layout, b.id)) : [],
    addSection: () => edit((l) => addNodeRow(l)),
    removeSection: (rowId) => edit((l) => removeNodeRow(l, rowId)),
    moveSection: (from, to) => {
      if (to < 0 || to >= (layout?.rows.length ?? 0)) return
      edit((l) => moveNodeRow(l, from, to))
    },
    split: (rowId, s) => edit((l) => setNodeRowSplit(l, rowId, s)),
    sectionTitle: (rowId, value) =>
      edit((l) => setNodeRowHeaderOn(setNodeRowTitle(l, rowId, value), rowId, value.trim().length > 0)),
    place: (type, rowId, col) => {
      // `edit` runs the change synchronously over the freshest layout, so the new id is known here.
      let nid: string | null = null
      edit((l) => {
        const out = addNode(l, type, rowId, col)
        nid = out.nid
        return out.layout
      })
      return nid
    },
    remove: (key) => edit((l) => removeNode(l, key)),
    nudge: (key, delta) => edit((l) => nudgeNode(l, key, delta)),
    acrossTarget: (key, direction) =>
      columnMoveTarget((layout?.rows ?? []).map((row) => ({ id: row.id, cells: row.cells.map((stack) => stack.map((n) => n.nid)) })), key, direction)?.col ?? null,
    across: (key, direction) => edit((l) => moveNodeAcross(l, key, direction)),
    dropTarget: (key, drop) =>
      dropMoveTarget((layout?.rows ?? []).map((row) => ({ id: row.id, cells: row.cells.map((stack) => stack.map((n) => n.nid)) })), key, drop),
    dropAt: (key, drop) => edit((l) => moveNodeTo(l, key, drop)),
    setField: (key, field, value) => edit((l) => setNodeDeviceField(l, key, device, field, value)),
    devices: {
      device,
      setDevice: store.setDevice,
      epoch: store.previewEpoch,
      node: (key) => (layout ? getNode(layout, key) : null),
      reset: (key, field) => {
        if (device === 'desktop') return
        edit((l) => resetNodeDeviceField(l, key, device, field))
        store.refreshPreview()
      },
    },
  }
}
