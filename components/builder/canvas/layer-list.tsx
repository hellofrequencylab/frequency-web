'use client'

// THE LAYER LIST (PROG-E6A): the page's sections as a reorderable list. A finger arms a drag with a long press on the
// row or a tap-and-drag on the grip; a keyboard moves a row with Alt+Arrow; the Up and Down buttons do the same with no
// gesture at all. Every target is 44px and nothing waits on hover. The math is lib/builder/gesture.ts; this is the wiring.
//
// ROWS (PROG-E6D): with `onRow`, each row of the tree carries its own tools: Up and Down, a column picker, Add a row
// below, and Remove row. A picker choice that would drop a column holding blocks is shown but cannot be picked, and only
// an empty row offers Remove, so a row change never moves a block out of sight.
//
// THE LAYER TREE (PROG-E6B): given `tree`, the same rows are drawn nested as the page holds them, a row, its columns,
// and each column's blocks. A drag reorders a block inside its own column. Up, Down and Alt+Arrow do that too, and at
// a column's end they carry the block into the next column or row (lib/builder/canvas-tree.ts stepSlot), so every
// place on the page is reachable with no drag at all. Each move is reported as a slot through `onMove`.
//
// THE KEYBOARD MODEL (PROG-E6K): the website Layers one (lib/sites/editor/layer-focus.ts), which the Space page
// builder rail also uses. The whole list is one tab stop (a roving tabindex: the row last focused, else the selected
// block, else the first); Up and Down walk every row in reading order, Home and End jump to the ends; Enter or Space
// picks the row for the inspector; Delete or Backspace takes the block off the page and passes focus on; Alt and
// Left or Right sends it to the end of the neighbouring column of its row and keeps focus on it, and is always
// taken, so the browser's Back never fires. The selected row carries Move left and Move right for a pointer.
//
// THE DRAG ON THE TREE (PROG-E6L): a block is dragged to any column, of its own row or another. A finger or a pen
// holds its name still and then drags, through the one long press hook the website Layers and the Space page
// builder rail use (lib/builder/use-layer-touch-drag.ts), so the list scrolls near its edge while a block is held;
// a mouse drags the row (the browser's own drag, as in those two). Every block (the place just before it) and every
// column (its end, so an empty one can be filled) carries its target as data (lib/sites/editor/layer-touch.ts), and
// both pointers end in one drop, decided by the Space page builder's drop rule (dropSlot, canvas-tree.ts). The flat
// list, which has one column and no document, keeps the first drag (PROG-E6A).

import { useEffect, useRef, useState, type DragEvent, type HTMLAttributes, type KeyboardEvent, type PointerEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { acrossSlot, canSplit, columnFull, dropSlot, MAX_COLUMN_BLOCKS, ROW_SPLIT_WORDS, ROW_SPLITS, stepSlot, treeLayers, type LayerSlot, type LayerTree, type RowChange, type RowSplit } from '@/lib/builder/canvas-tree'
import { dropIndex, keyboardMove, LONG_PRESS_MS, longPressStep, reorder } from '@/lib/builder/gesture'
import { useLayerTouchDrag } from '@/lib/builder/use-layer-touch-drag'
import { flattenLayers, layerTabStop, planLayerKey } from '@/lib/sites/editor/layer-focus'
import { canDropLayer, isTouchPress, layerDropAttrs, type LayerDropTarget } from '@/lib/sites/editor/layer-touch'

export type Layer = { id: string; label: string; hidden?: true }

/** One reorderable stack of rows: the whole flat list, or one column of the tree. `leave` says whether a row at
 *  this stack's top or bottom has somewhere further to go, and `onLeave` takes it there. */
function LayerRows({
  layers, onReorder, announce, selectedId, onSelect, leave, onLeave, stop, onFocusRow, onRowKey, across, onAcross, held,
}: {
  /** The tree's drag (PROG-E6L), owned by the list around every column: which block is held, which row a drop
   *  would land before, and what each row carries to be dragged and to be a landing place. With it, this stack
   *  runs no drag of its own. */
  held?: { dragging: string | null; before: string | null; row: (id: string, index: number) => HTMLAttributes<HTMLLIElement> }
  /** The one row of the whole list that takes Tab (the roving tabindex). */
  stop: string | null
  onFocusRow: (id: string) => void
  /** A key on a row that is not a move along the stack: focus, pick, remove, or a move across columns. */
  onRowKey: (id: string, e: KeyboardEvent<HTMLElement>) => void
  /** Whether the block has a column on that side that can take it (the selected row draws the buttons). */
  across?: (id: string, direction: -1 | 1) => boolean
  onAcross?: (id: string, direction: -1 | 1) => void
  layers: readonly Layer[]
  onReorder: (next: Layer[], id: string, at: number) => void
  announce: (words: string) => void
  selectedId?: string | null
  onSelect?: (id: string) => void
  leave?: { up: boolean; down: boolean }
  onLeave?: (id: string, by: -1 | 1) => void
}) {
  const [dragging, setDragging] = useState<number | null>(null)
  const [gap, setGap] = useState<number | null>(null)
  const press = useRef(longPressStep({ phase: 'idle' }, { type: 'up' }))
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const list = useRef<HTMLOListElement>(null)

  const clear = () => { if (timer.current) clearTimeout(timer.current); timer.current = null }
  useEffect(() => clear, [])

  const boxes = () => Array.from(list.current?.children ?? []).map((el) => { const r = el.getBoundingClientRect(); return { top: r.top, height: r.height } })
  const commit = (next: Layer[], at: number) => { onReorder(next, next[at].id, at); announce(`${next[at].label}, position ${at + 1} of ${next.length}`) }

  const start = (index: number) => (e: PointerEvent) => {
    press.current = longPressStep(press.current, { type: 'down', x: e.clientX, y: e.clientY, at: e.timeStamp })
    const armAt = e.timeStamp + LONG_PRESS_MS
    timer.current = setTimeout(() => {
      press.current = longPressStep(press.current, { type: 'tick', at: armAt })
      if (press.current.phase === 'armed') { setDragging(index); setGap(index) }
    }, LONG_PRESS_MS)
  }
  const move = (e: PointerEvent) => {
    press.current = longPressStep(press.current, { type: 'move', x: e.clientX, y: e.clientY, at: e.timeStamp })
    if (press.current.phase === 'cancelled') clear()
    if (press.current.phase === 'armed' && dragging !== null) setGap(dropIndex(boxes(), e.clientY))
  }
  const end = () => {
    clear()
    if (dragging !== null && gap !== null) {
      const next = reorder(layers, dragging, gap)
      const at = next.findIndex((l) => l.id === layers[dragging].id)
      if (at !== dragging) commit(next, at)
    }
    press.current = longPressStep(press.current, { type: 'up' })
    setDragging(null)
    setGap(null)
  }
  /** Past this stack's end: -1 or 1 when the row can leave that way, else 0. */
  const beyond = (index: number, by: -1 | 1): -1 | 0 | 1 => (onLeave && ((by < 0 && index === 0 && leave?.up) || (by > 0 && index === layers.length - 1 && leave?.down)) ? by : 0)
  const key = (index: number) => (e: KeyboardEvent<HTMLElement>) => {
    const next = keyboardMove(layers, index, e.key, e.altKey)
    const out = !next && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') ? beyond(index, e.key === 'ArrowUp' ? -1 : 1) : 0
    if (!next && !out) { onRowKey(layers[index].id, e); return }
    e.preventDefault()
    if (next) commit(next, next.findIndex((l) => l.id === layers[index].id))
    else if (out) onLeave?.(layers[index].id, out)
  }
  const step = (index: number, by: -1 | 1) => {
    const next = keyboardMove(layers, index, by < 0 ? 'ArrowUp' : 'ArrowDown', true)
    if (next) commit(next, index + by)
    else if (beyond(index, by)) onLeave?.(layers[index].id, by)
  }

  return (
    <ol ref={list} className="space-y-1">
      {layers.map((layer, i) => {
        // Only the row that holds the tab stop keeps its buttons in the tab order: Tab leaves the list in a few
        // presses however long the page is, and the arrows reach every row.
        const tab = layer.id === stop ? 0 : -1
        const left = selectedId === layer.id && !!across?.(layer.id, -1)
        const right = selectedId === layer.id && !!across?.(layer.id, 1)
        return (
        <li
          key={layer.id}
          data-layer={layer.id}
          data-dragging={(held ? held.dragging === layer.id : dragging === i) ? '' : undefined}
          data-drop-before={(held ? held.before === layer.id : dragging !== null && gap === i && gap !== dragging) ? '' : undefined}
          className="flex min-h-11 flex-wrap items-center gap-2 rounded-control border border-border bg-surface px-3 data-[dragging]:opacity-60 data-[drop-before]:border-t-2 data-[drop-before]:border-t-primary"
          {...(held ? held.row(layer.id, i) : { style: { touchAction: dragging === null ? 'pan-y' : 'none' }, onPointerDown: start(i), onPointerMove: move, onPointerUp: end, onPointerCancel: end })}
          onKeyDown={key(i)}
          onFocus={() => onFocusRow(layer.id)}
        >
          <span className="min-w-0 flex-1 break-words rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-layer-id={held ? layer.id : undefined} data-layer-name="" tabIndex={tab} aria-keyshortcuts={ROW_KEYS} aria-current={selectedId === layer.id ? 'true' : undefined} aria-label={`${layer.label}${layer.hidden ? ', hidden' : ''}, position ${i + 1} of ${layers.length}`}>
            {layer.label}
            {layer.hidden && <span className="ml-2 text-meta text-muted">Hidden</span>}
          </span>
          {onSelect && (
            <Button type="button" size="sm" variant={selectedId === layer.id ? 'primary' : 'secondary'} className="min-h-11 min-w-11" aria-pressed={selectedId === layer.id} aria-label={`Edit ${layer.label}`} tabIndex={tab} onClick={() => onSelect(layer.id)}>Edit</Button>
          )}
          <Button type="button" size="sm" variant="secondary" className="min-h-11 min-w-11" aria-label={`Move ${layer.label} up`} tabIndex={tab} disabled={i === 0 && !beyond(i, -1)} onClick={() => step(i, -1)}>Up</Button>
          <Button type="button" size="sm" variant="secondary" className="min-h-11 min-w-11" aria-label={`Move ${layer.label} down`} tabIndex={tab} disabled={i === layers.length - 1 && !beyond(i, 1)} onClick={() => step(i, 1)}>Down</Button>
          {/* The move across columns for a pointer or a finger, on the selected row only, and only the sides that exist. */}
          {left && <Button type="button" size="sm" variant="secondary" className="min-h-11 min-w-11" data-across="left" aria-label={`Move ${layer.label} left`} tabIndex={tab} onClick={() => onAcross?.(layer.id, -1)}>Move left</Button>}
          {right && <Button type="button" size="sm" variant="secondary" className="min-h-11 min-w-11" data-across="right" aria-label={`Move ${layer.label} right`} tabIndex={tab} onClick={() => onAcross?.(layer.id, 1)}>Move right</Button>}
        </li>
        )
      })}
    </ol>
  )
}

/** What a row announces as its keys, the move keys first. */
const ROW_KEYS = 'Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight Enter Delete'

/** The most rows a page holds (lib/builder/canvas-document.ts MAX_CANVAS_ROWS, kept client-side so this file stays
 *  free of the server document model). */
const MAX_ROWS = 24

/** One row's own tools (PROG-E6D). Every target is 44px and the bar wraps on a phone. */
function RowTools({ tree, index, onRow, announce }: { tree: LayerTree; index: number; onRow: (change: RowChange) => void; announce: (words: string) => void }) {
  const row = tree[index]!
  const empty = row.columns.every((stack) => stack.length === 0)
  const split = row.split ?? 'full'
  return (
    <div className="flex flex-wrap items-center gap-2" data-row-tools="">
      <Button type="button" size="sm" variant="secondary" className="min-h-11 min-w-11" aria-label={`Move ${row.label} up`} disabled={index === 0} onClick={() => { onRow({ kind: 'row-move', rowId: row.id, by: -1 }); announce(`${row.label} moved up`) }}>Up</Button>
      <Button type="button" size="sm" variant="secondary" className="min-h-11 min-w-11" aria-label={`Move ${row.label} down`} disabled={index === tree.length - 1} onClick={() => { onRow({ kind: 'row-move', rowId: row.id, by: 1 }); announce(`${row.label} moved down`) }}>Down</Button>
      <div className="w-44 max-w-full">
        <Select
          aria-label={`Columns in ${row.label}`}
          className="min-h-11"
          value={split}
          options={ROW_SPLITS.map((choice) => ({ value: choice, label: ROW_SPLIT_WORDS[choice], disabled: choice !== split && !canSplit(row, choice) }))}
          onChange={(e) => {
            const next = e.target.value as RowSplit
            if (next !== split && canSplit(row, next)) { onRow({ kind: 'row-split', rowId: row.id, split: next }); announce(`${row.label}: ${ROW_SPLIT_WORDS[next]}`) }
          }}
        />
      </div>
      <Button type="button" size="sm" variant="secondary" className="min-h-11" disabled={tree.length >= MAX_ROWS} onClick={() => { onRow({ kind: 'row-add', at: index + 1 }); announce(`A new row was added below ${row.label}`) }}>Add a row below</Button>
      {empty && tree.length > 1 && (
        <Button type="button" size="sm" variant="ghost" className="min-h-11" aria-label={`Remove ${row.label}`} onClick={() => { onRow({ kind: 'row-remove', rowId: row.id }); announce(`${row.label} removed`) }}>Remove row</Button>
      )}
    </div>
  )
}

/** With `onSelect`, each row also carries an Edit button that picks that layer for the inspector (PROG-E5B).
 *  With `tree` and `onMove`, the rows are nested by row and column and a move is a slot in that tree (PROG-E6B);
 *  `layers` and `onChange` are then not used. With `onRow` as well, each row has its own tools (PROG-E6D). */
export function LayerList({
  layers, onChange, selectedId, onSelect, tree, onMove, onRow, onRemove,
}: {
  /** Take a block off the page (Delete or Backspace on its row). Absent when the page cannot change. */
  onRemove?: (id: string) => void
  layers: readonly Layer[]
  onChange: (next: Layer[]) => void
  selectedId?: string | null
  onSelect?: (id: string) => void
  tree?: LayerTree
  onMove?: (id: string, to: LayerSlot) => void
  onRow?: (change: RowChange) => void
}) {
  const [say, setSay] = useState('')
  const [focusId, setFocusId] = useState<string | null>(null)
  const root = useRef<HTMLElement>(null)
  // A block carried into another column is drawn again there: put the keyboard back on it.
  const refocus = useRef<string | null>(null)
  useEffect(() => {
    if (!refocus.current) return
    root.current?.querySelector<HTMLElement>(`[data-layer="${refocus.current}"] [tabindex]`)?.focus()
    refocus.current = null
  })

  const nested = tree && onMove ? tree : null
  const columns = nested?.flatMap((row) => row.columns.map((_, col) => `${row.id}:${col}`)) ?? []
  const carry = (id: string, by: -1 | 1) => {
    const to = nested && stepSlot(nested, id, by)
    if (!to || !onMove) return
    const row = nested.find((r) => r.id === to.rowId)
    refocus.current = id
    onMove(id, to)
    setSay(`Moved to ${row?.label ?? 'another row'}${row && row.columns.length > 1 ? `, column ${to.col + 1}` : ''}`)
  }

  // Every row in reading order, as the shared Layers rules read a list (PROG-E6K).
  const blocks = nested ? treeLayers(nested) : layers
  const rows = flattenLayers(blocks.map((layer) => ({ id: layer.id, slots: [] })))
  const stop = focusId && rows.some((row) => row.id === focusId) ? focusId : layerTabStop(rows, selectedId ?? null)
  const nameOf = (id: string) => blocks.find((layer) => layer.id === id)?.label ?? 'Block'
  const focusRow = (id: string) => { refocus.current = id; setFocusId(id) }
  const sendAcross = (id: string, direction: -1 | 1) => {
    const to = nested && acrossSlot(nested, id, direction)
    if (!to || !onMove) return
    refocus.current = id
    onMove(id, to)
    setSay(`${nameOf(id)} moved to column ${to.col + 1}`)
  }
  const rowKey = (id: string, e: KeyboardEvent<HTMLElement>) => {
    if (e.defaultPrevented) return
    const plan = planLayerKey(rows, id, 0, e)
    // Alt and Left or Right is taken anywhere on a row, even with no column to go to: left alone it is the
    // browser's Back, which would leave the canvas.
    if (plan?.kind === 'column') { e.preventDefault(); sendAcross(id, plan.direction); return }
    // The rest belong to the row itself, not to a button inside it (Enter on Up is that button's own press).
    const target = e.target as HTMLElement
    if (target !== e.currentTarget && !target.hasAttribute('data-layer-name')) return
    if ((e.key === 'Enter' || e.key === ' ') && !e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
      if (!onSelect) return
      e.preventDefault()
      onSelect(id)
      return
    }
    if (plan?.kind === 'focus') { e.preventDefault(); focusRow(plan.id) }
    // Duplicate, hide and comments stay with the block actions above the inspector; only removal has a row key.
    else if (plan?.kind === 'act' && plan.shortcut === 'delete' && onRemove) {
      e.preventDefault()
      onRemove(id)
      setSay(`${nameOf(id)} removed`)
      if (plan.refocus) focusRow(plan.refocus)
    }
  }
  const rowProps = { stop, onFocusRow: setFocusId, onRowKey: rowKey }

  // ── The drag on the tree (PROG-E6L) ── `over` is the place the drag is on: lit when the block may land there,
  // marked full when that column is at its cap.
  const [over, setOver] = useState<{ key: string; full: boolean } | null>(null)
  const [mouseDrag, setMouseDrag] = useState<string | null>(null)
  const lastPointer = useRef('mouse')
  const placeOf = (target: LayerDropTarget) => (target.parentId !== null && target.slotKey !== null ? { rowId: target.parentId, col: Number(target.slotKey), index: target.index } : null)
  /** What a drag of `id` over the place `key` shows: the slot it lands in, or that the column is full. */
  const weigh = (id: string, key: string, target: LayerDropTarget): { lands: LayerSlot | null; full: boolean } => {
    const place = placeOf(target)
    if (!nested || !place || !canDropLayer(id, { key, target })) return { lands: null, full: false }
    const lands = dropSlot(nested, id, place)
    return { lands, full: !lands && columnFull(nested, id, place) }
  }
  const whereWords = (slot: Pick<LayerSlot, 'rowId' | 'col'>) => {
    const row = nested?.find((r) => r.id === slot.rowId)
    return `${row?.label ?? 'another row'}${row && row.columns.length > 1 ? `, column ${slot.col + 1}` : ''}`
  }
  const dropBlock = (id: string, target: LayerDropTarget, key: string) => {
    const { lands, full } = weigh(id, key, target)
    const place = placeOf(target)
    if (!lands || !onMove) { setSay(full && place ? `${whereWords(place)} is full. ${nameOf(id)} stayed where it was` : `${nameOf(id)} stayed where it was`); return }
    refocus.current = id
    onMove(id, lands)
    setSay(`${nameOf(id)} moved to ${whereWords(lands)}, place ${lands.index + 1}`)
  }
  const touchDrag = useLayerTouchDrag({
    onOver: (key, drag) => {
      const state = key && drag ? weigh(drag.id, key, drag.target) : null
      setOver(key && state && (state.lands || state.full) ? { key, full: state.full } : null)
    },
    onDrop: dropBlock,
  })
  // Escape, or letting go off every landing place, ends the browser's drag with no drop: nothing moved, and said so.
  const endMouseDrag = () => {
    if (mouseDrag) setSay(`${nameOf(mouseDrag)} stayed where it was`)
    setMouseDrag(null)
    setOver(null)
  }
  const landing = (key: string, target: LayerDropTarget) => ({
    ...layerDropAttrs(key, target),
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (!mouseDrag) return
      event.stopPropagation()
      const state = weigh(mouseDrag, key, target)
      if (state.lands) { event.preventDefault(); event.dataTransfer.dropEffect = 'move' }
      const lit = !!state.lands || state.full
      if ((over?.key ?? null) !== (lit ? key : null) || (lit && over?.full !== state.full)) setOver(lit ? { key, full: state.full } : null)
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      if (!mouseDrag) return
      event.preventDefault(); event.stopPropagation()
      const id = mouseDrag
      setMouseDrag(null); setOver(null)
      dropBlock(id, target, key)
    },
  })
  const { style: touchStyle, ...touchHandlers } = touchDrag.handlers
  const dragging = touchDrag.dragging ?? mouseDrag

  return (
    <section ref={root} aria-label="Layers" className="space-y-2">
      <h2 className="text-body-sm font-semibold">Layers</h2>
      {nested ? (
        <>
          <p className="text-meta text-muted">Press and hold a block by its name, then drag it to any column. Up and Down, or Alt and the arrow keys, also carry it into the next column or row.</p>
          <p className="text-meta text-muted">On a keyboard, the arrow keys walk the blocks and Enter picks one. Alt and Left or Right sends it to the next column.{onRemove ? ' Delete takes it off the page.' : ''}</p>
          <ol className="space-y-3" data-layer-tree="" data-dragging={dragging ? '' : undefined} style={touchStyle} {...touchHandlers} onPointerDownCapture={(event) => { lastPointer.current = event.pointerType }}>
            {nested.map((row, rowIndex) => (
              <li key={row.id} data-layer-row={row.id} className="space-y-1">
                <h3 className="text-meta font-semibold text-muted">{row.label}</h3>
                {onRow && <RowTools tree={nested} index={rowIndex} onRow={onRow} announce={setSay} />}
                <ol className={row.columns.length > 1 ? 'grid gap-2 border-l border-border pl-3 md:grid-cols-2' : 'border-l border-border pl-3'}>
                  {row.columns.map((stack, col) => {
                    const at = columns.indexOf(`${row.id}:${col}`)
                    // The column itself is the landing place for its END (so an empty column can be filled); a
                    // block inside it is the place just before that block.
                    const endKey = `${row.id}:${col}`
                    const slotKey = String(col)
                    return (
                      <li key={col} data-layer-column={col} className="min-w-0 space-y-1" {...landing(endKey, { parentId: row.id, slotKey, index: stack.length })}>
                        {row.columns.length > 1 && <h4 className="text-meta text-muted">Column {col + 1}</h4>}
                        {stack.length === 0 && <p className="text-meta text-muted">Empty. Move a block here with Up or Down, or drag one in.</p>}
                        <LayerRows
                          layers={stack}
                          onReorder={(_next, id, index) => onMove?.(id, { rowId: row.id, col, index })}
                          announce={setSay}
                          selectedId={selectedId}
                          onSelect={onSelect}
                          leave={{ up: at > 0, down: at < columns.length - 1 }}
                          onLeave={carry}
                          across={(id, direction) => acrossSlot(nested, id, direction) !== null}
                          onAcross={sendAcross}
                          held={{
                            dragging,
                            before: over && !over.full ? over.key : null,
                            row: (id, index) => ({
                              ...landing(id, { parentId: row.id, slotKey, index }),
                              draggable: true,
                              onDragStart: (event) => {
                                // A finger never starts the browser's drag here: it has the long press.
                                if (isTouchPress(lastPointer.current)) { event.preventDefault(); return }
                                event.stopPropagation()
                                event.dataTransfer.effectAllowed = 'move'
                                event.dataTransfer.setData('text/plain', nameOf(id))
                                setMouseDrag(id)
                              },
                              onDragEnd: endMouseDrag,
                            }),
                          }}
                          {...rowProps}
                        />
                        {over?.key === endKey && (over.full ? (
                          <p data-landing="full" className="rounded-control border border-danger px-2 py-1.5 text-meta font-semibold text-danger">This column is full. It holds {MAX_COLUMN_BLOCKS} blocks.</p>
                        ) : (
                          <div data-landing="end" aria-hidden className="h-1 rounded-pill bg-primary" />
                        ))}
                      </li>
                    )
                  })}
                </ol>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <>
          <p className="text-meta text-muted">Press and hold a row, then drag. On a keyboard, Alt and the arrow keys move it.</p>
          <LayerRows layers={layers} onReorder={(next) => onChange(next)} announce={setSay} selectedId={selectedId} onSelect={onSelect} {...rowProps} />
        </>
      )}
      <p role="status" aria-live="polite" className="sr-only">{say}</p>
    </section>
  )
}
