'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown, ChevronUp, Loader2, Plus, Settings2, Trash2 } from 'lucide-react'
import { entityBlockById } from '@/lib/entity-blocks/registry'
import { blockEditsAllFieldsInRail, fieldsForBlock, type FieldDef } from '@/lib/entity-blocks/block-content'
import type { RowSplit } from '@/lib/entity-blocks/rows-ops'
import { useLegacyCanvasModel, useNodeCanvasModel, type CanvasModel } from './canvas-model'
import { FieldEditor } from '@/components/entity-blocks/block-edit-panel'
import { SpaceCanvasBlock, isCanvasTextField, isCanvasImageField } from './space-canvas-block'
import { Input } from '@/components/ui/field'
import { capsLabel } from '@/components/ui/caps-label'
import { flattenLayers, layerTabStop, planLayerKey } from '@/lib/sites/editor/layer-focus'
import { canDropLayer, isTouchPress, layerDropAttrs, type LayerDropTarget } from '@/lib/sites/editor/layer-touch'
import { useLayerTouchDrag } from '@/lib/builder/use-layer-touch-drag'
import { MAX_STACK, type ColumnDrop } from '@/lib/entity-blocks/node-ops'
import { sectionStepDrop } from '@/lib/entity-blocks/column-drop'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { DeviceSwitcher, NodeDeviceNotes } from '@/components/entity-blocks/node-device-controls'
import { BUILDER_DEVICE_WIDTH } from '@/lib/builder/state'
import { Button } from '@/components/ui/button'

// THE ON-CANVAS WYSIWYG SPACE PAGE EDITOR — the space mirror of the Email Studio canvas editor. A two-pane
// surface over the SHARED entity-layout store (same provider, seed, debounced save + sanitize as the
// existing arranger; nothing about persistence changes):
//   • LEFT (settings-only rail) — the page as a compact list of SECTIONS. A section IS a store row, so it
//     supports the same split-column layout the page already has (its columns are the row's cells). Each
//     section has an editable TITLE (blank renders nothing on the live page), a Full / 50-50 / Main+Side /
//     Side+Main layout picker (the last = the new skinny-left/wide-right column option), and reorder / add /
//     remove. Inside a column, each block is a compact tile that EXPANDS IN PLACE to its STRUCTURAL settings
//     only (url / image / links / toggle / enum primitives / picker) — NO text content is edited here (that
//     happens on the canvas), exactly the isCoreField split the email rail uses.
//   • RIGHT (live canvas) — the space page rendered with every TEXT field an inline-editable slot: click the
//     copy and type. Clicking a block on the canvas AUTO-SELECTS its rail tile and opens its settings (shared
//     `selectedId`); the rail translates so the selected tile lines up with the block on the canvas
//     (railOffset). Photos, links, and structural options are set in the rail.
// Semantic DAWN tokens (no hex), voice canon (no em dashes).

const label = (id: string) => entityBlockById(id)?.label ?? id

/** A field belongs in the settings-only rail when it is NOT edited on the canvas. Mirrors the email
 *  `isCoreField` split: text / textarea copy AND single photos (with their alt) move to the canvas;
 *  everything structural (links / toggle / the enum primitives / picker / gallery) — and the Features /
 *  Cards item STRUCTURE — stays in the rail. */
function isRailField(f: FieldDef): boolean {
  if (isCanvasTextField(f)) return false // inline text edited on the canvas
  if (isCanvasImageField(f)) return false // single photo edited on the canvas via the popup
  if (f.key === 'alt') return false // photo alt is set inside the on-canvas photo popup
  return true
}

/** The canvas column grid for a section, matching the live EntityGrid (even 50/50, lead 66/33, trail
 *  33/66). Stacks on mobile either way. */
function columnsClass(columns: number, ratio: string | undefined): string {
  if (columns === 2) {
    if (ratio === 'lead') return 'sm:grid-cols-[2fr_1fr]'
    if (ratio === 'trail') return 'sm:grid-cols-[1fr_2fr]'
    return 'sm:grid-cols-2'
  }
  return ''
}

/** The canvas editor on the live type-keyed store (the default). */
export function SpaceCanvasEditor(props: { loomScope?: string; focusBlockId?: string }) {
  const model = useLegacyCanvasModel()
  return <SpaceCanvasEditorView model={model} {...props} />
}

/** The canvas editor on the node store (E0 task 12b): the same view, blocks keyed by node id. */
export function NodeSpaceCanvasEditor(props: { loomScope?: string; focusBlockId?: string; deviceSettings?: boolean }) {
  const model = useNodeCanvasModel()
  return <SpaceCanvasEditorView model={model} {...props} />
}

function SpaceCanvasEditorView({ model, loomScope, focusBlockId, deviceSettings = false }: {
  /** SPACE_PAGE_DEVICE_OVERRIDES is on (read by the server): show the device switcher and the notes (PROG-E5D). */
  deviceSettings?: boolean
  model: CanvasModel | null
  /** The Loom library every image field / photo slot on this canvas opens into (the Space slug). */
  loomScope?: string
  /** A block to open selected and scroll to (the Pages list's Contact row opens the Contact form). */
  focusBlockId?: string
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [addingAt, setAddingAt] = useState<{ rowId: string; col: number } | null>(null)
  // The rail's block tiles are one tab stop (a roving tabindex, PROG-E6): the tile last focused, else the
  // selected block, else the first. Arrows walk every tile in reading order (section by section, column by
  // column), Alt and Up or Down moves the block inside its column (and past its end into the section above or
  // below, LIVE-4630), Alt and Left or Right sends it to the
  // end of the neighbouring column of its section, Delete or Backspace removes it.
  const [tileFocus, setTileFocus] = useState<string | null>(null)
  // What a move across columns did, said once for a screen reader (the tile itself moves in silence).
  const [moveSaid, setMoveSaid] = useState('')
  // A drag in the rail (PROG-E6H): a mouse drags a tile by its header (HTML drag), a finger or a pen holds
  // it still and then drags (the long press the website Layers uses, one shared hook). Every place a block
  // can land carries its target as data, and both paths end in the same `dropBlock`. A place may be in the
  // block's own section or in any other (PROG-E6J). `over` is the place
  // the drag is on: lit when the block may land there, marked full when the column is at its cap.
  const [over, setOver] = useState<{ key: string; full: boolean } | null>(null)
  const [mouseDrag, setMouseDrag] = useState<string | null>(null)
  const lastPointer = useRef('mouse')

  // Vertical rail alignment (railOffset): when a block is selected (usually by clicking it on the canvas),
  // the LEFT section list translates so the selected tile sits on the SAME horizontal line as the block on
  // the canvas. Measured from layout coordinates (offsetTop / getBoundingClientRect against the shared grid),
  // so it is stable across page scroll; recomputed on selection change, on a tile expanding, and on resize.
  // Maps, not Records: a block key can be a node id, and an object write keyed by it is a CodeQL sink.
  const tileRefs = useRef(new Map<string, HTMLLIElement | null>())
  const blockRefs = useRef(new Map<string, HTMLDivElement | null>())
  const gridRef = useRef<HTMLDivElement | null>(null)
  const listRef = useRef<HTMLOListElement | null>(null)
  const [railOffset, setRailOffset] = useState(0)

  // Every explicit selection bumps this so the align effect RE-FIRES even when the same block is
  // re-clicked. Selecting an already-selected id leaves `selectedId` unchanged, which alone would not
  // re-run the effect, so re-clicking a block (or clicking one after the canvas reflowed) would never
  // re-snap. Keying the effect on this tick makes every click re-align.
  const [alignTick, setAlignTick] = useState(0)
  const selectBlock = useCallback((id: string) => {
    setSelectedId(id)
    setAlignTick((t) => t + 1)
  }, [])
  // Opened for one block TYPE (the Pages list's Contact row): once the store has seeded, select the first
  // block of that type (its key is its type on the live store, its node id on the node store) and bring its
  // tile into view after it mounts.
  const seeded = !!model?.seeded
  const focusKey =
    seeded && focusBlockId
      ? (model!.rows.flatMap((r) => r.cells.flat()).find((b) => b.type === focusBlockId)?.key ?? null)
      : null
  const focused = useRef<string | null>(null)
  useEffect(() => {
    if (!focusKey || focused.current === focusKey) return
    focused.current = focusKey
    setSelectedId(focusKey)
    setAlignTick((t) => t + 1)
  }, [focusKey])
  useEffect(() => {
    if (!selectedId || selectedId !== focused.current) return
    tileRefs.current.get(selectedId)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [selectedId])
  const toggleTile = useCallback((id: string) => {
    setSelectedId((cur) => (cur === id ? null : id))
    setAlignTick((t) => t + 1)
  }, [])

  useLayoutEffect(() => {
    const grid = gridRef.current
    const list = listRef.current
    const align = () => {
      const tile = selectedId ? tileRefs.current.get(selectedId) : null
      const block = selectedId ? blockRefs.current.get(selectedId) : null
      // Below the two-pane breakpoint the rail sits ABOVE the canvas in one column, so there is no line to
      // share: an offset there slides the rail down over the page it edits (seen at 390px, PROG-E6G).
      const sideBySide = !!grid && getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length > 1
      if (!selectedId || !grid || !list || !tile || !block || !sideBySide) {
        setRailOffset(0)
        return
      }
      const gridTop = grid.getBoundingClientRect().top
      const blockTopInGrid = block.getBoundingClientRect().top - gridTop
      const tileTopInList = tile.offsetTop
      const maxOffset = Math.max(0, grid.offsetHeight - list.offsetHeight)
      const next = Math.max(0, Math.min(blockTopInGrid - tileTopInList, maxOffset))
      setRailOffset(next)
    }
    align()
    // Re-align on ANY reflow of the canvas or the rail (an image/font settling, a tile expanding to its
    // settings, a section added/removed, the viewport resizing). Measuring once at selection time is why the
    // snap looked like it "stopped after the first click": the cached offset went stale the moment the layout
    // shifted and nothing recomputed it. A ResizeObserver keeps the selected tile locked to its block. A
    // transform-only translate never changes box size, so this cannot feed back into a loop.
    const ro = new ResizeObserver(() => align())
    if (grid) ro.observe(grid)
    if (list) ro.observe(list)
    window.addEventListener('resize', align)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', align)
    }
  }, [selectedId, alignTick, model?.rows])

  const focusTile = (key: string) => {
    setTileFocus(key)
    requestAnimationFrame(() => tileRefs.current.get(key)?.querySelector<HTMLElement>('[data-layer-id]')?.focus())
  }

  // ── Drag ops ── A landing place is a section's column and an index in it; the model decides what a drop
  // there means (`dropTarget`: any section, never onto the place it has, never into a full column).
  const blockAt = (key: string) => {
    for (const row of model?.rows ?? [])
      for (const [col, stack] of row.cells.entries()) {
        const block = stack.find((b) => b.key === key)
        if (block) return { row, col, block }
      }
    return null
  }
  const placeOf = (target: LayerDropTarget): ColumnDrop | null =>
    target.parentId !== null && target.slotKey !== null ? { rowId: target.parentId, col: Number(target.slotKey), index: target.index } : null
  /** What a drag of `id` over the place `key` shows: where it lands, or that the column is full. */
  const weigh = (id: string, key: string, target: LayerDropTarget): { lands: ColumnDrop | null; full: boolean } => {
    const place = placeOf(target)
    const from = blockAt(id)
    if (!model || !place || !from || !canDropLayer(id, { key, target })) return { lands: null, full: false }
    const lands = model.dropTarget(id, place)
    // Full means the column would have to take one more block: another column, in this section or another.
    const to = model.rows.find((row) => row.id === place.rowId)
    const full = !lands && !!to && (to.id !== from.row.id || from.col !== place.col) && (to.cells[place.col]?.length ?? 0) >= MAX_STACK
    return { lands, full }
  }
  /** "section 2, " when the place is in another section than the block's own (PROG-E6J), else nothing. */
  const sectionSaid = (id: string, place: ColumnDrop, join: (n: number) => string) => {
    const at = model?.rows.findIndex((row) => row.id === place.rowId) ?? -1
    return at >= 0 && blockAt(id)?.row.id !== place.rowId ? join(at + 1) : ''
  }
  const stayed = (id: string, full?: ColumnDrop | null) => {
    const from = blockAt(id)
    const name = from ? label(from.block.type) : 'Block'
    setMoveSaid(full ? `Column ${full.col + 1}${sectionSaid(id, full, (n) => ` of section ${n}`)} is full. ${name} stayed where it was.` : `${name} stayed where it was.`)
  }
  const dropBlock = (id: string, target: LayerDropTarget, key: string) => {
    const from = blockAt(id)
    const place = placeOf(target)
    const { lands, full } = weigh(id, key, target)
    if (!model || !from || !place || !lands) { stayed(id, full ? place : null); return }
    // Read before the drop: after it the block's own section is the one it landed in.
    const section = sectionSaid(id, lands, (n) => `section ${n}, `)
    model.dropAt(id, place)
    setMoveSaid(`${label(from.block.type)} moved to ${section}place ${lands.index + 1} in column ${lands.col + 1}.`)
    focusTile(id)
  }
  const touchDrag = useLayerTouchDrag({
    onOver: (key, drag) => {
      const state = key && drag ? weigh(drag.id, key, drag.target) : null
      setOver(key && state && (state.lands || state.full) ? { key, full: state.full } : null)
    },
    onDrop: dropBlock,
  })
  // Escape, or letting go off every landing place, ends an HTML drag with no drop: nothing moved, and said so.
  const endMouseDrag = () => {
    if (mouseDrag) stayed(mouseDrag)
    setMouseDrag(null)
    setOver(null)
  }
  const mouseHandlers = (key: string, target: LayerDropTarget) => ({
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
  const dragging = touchDrag.dragging ?? mouseDrag
  const { style: touchStyle, ...touchHandlers } = touchDrag.handlers

  if (!model || !model.seeded) {
    return (
      <div className="flex min-h-[320px] items-center justify-center rounded-card border border-border">
        <Loader2 className="h-5 w-5 animate-spin text-subtle" aria-hidden />
      </div>
    )
  }

  // Per-device settings (PROG-E5D): only on the node store and only while the server says the switch is on.
  // Otherwise `device` is desktop and nothing below changes.
  const devices = deviceSettings ? model.devices : undefined
  const device = devices?.device ?? 'desktop'
  const deviceNotes = (key: string): ReactNode => {
    const node = devices && device !== 'desktop' ? devices.node(key) : null
    return node && devices ? <NodeDeviceNotes node={node} device={device} onReset={(field) => devices.reset(key, field)} /> : null
  }

  // ── Block ops ──
  const onPlace = (type: string, rowId: string, col: number) => {
    const key = model.place(type, rowId, col)
    if (key) setSelectedId(key)
    setAddingAt(null)
  }
  const onRemoveBlock = (key: string) => {
    model.remove(key)
    if (selectedId === key) setSelectedId(null)
  }

  const tileRows = flattenLayers(model.rows.flatMap((row) => row.cells.flat().map((block) => ({ id: block.key, slots: [] }))))
  const tileStop = tileFocus && tileRows.some((row) => row.id === tileFocus) ? tileFocus : layerTabStop(tileRows, selectedId)
  // One column over, inside the block's own section (the website Layers rule, on this builder's store). The
  // tile is drawn again in its new column, so focus is handed back to it.
  const onAcross = (key: string, direction: -1 | 1) => {
    const col = model.acrossTarget(key, direction)
    if (col === null) return
    const type = model.rows.flatMap((row) => row.cells.flat()).find((block) => block.key === key)?.type
    model.across(key, direction)
    setMoveSaid(`${type ? label(type) : 'Block'} moved to column ${col + 1}.`)
    focusTile(key)
  }
  // Alt and Up or Down past the end of a column crosses into the section above or below (LIVE-4630). The
  // place is named by `sectionStepDrop`; whether the block may land there is the drag's own rule
  // (`dropTarget`), so a full column refuses and says so, and the move is the drag's one draft write.
  // Returns false when the block still has room in its own column (the ordinary nudge) or no section is there.
  const onStepSection = (key: string, direction: -1 | 1): boolean => {
    const place = sectionStepDrop(model.rows.map((row) => ({ id: row.id, cells: row.cells.map((stack) => stack.map((b) => b.key)) })), key, direction)
    if (!place) return false
    const lands = model.dropTarget(key, place)
    if (!lands) { stayed(key, place); return true }
    const name = label(blockAt(key)?.block.type ?? key)
    const section = sectionSaid(key, lands, (n) => `section ${n}, `)
    model.dropAt(key, place)
    setMoveSaid(`${name} moved to ${section}place ${lands.index + 1} in column ${lands.col + 1}.`)
    return true
  }
  const onTilesKey = (event: KeyboardEvent<HTMLOListElement>) => {
    const key = (event.target as HTMLElement).closest<HTMLElement>('[data-layer-id]')?.dataset.layerId
    if (!key || event.defaultPrevented) return
    const plan = planLayerKey(tileRows, key, 0, event)
    // Duplicate, hide and comments are website builder actions; the Space page builder has none of them.
    if (!plan || (plan.kind === 'act' && plan.shortcut !== 'delete')) return
    event.preventDefault()
    if (plan.kind === 'move') { if (!onStepSection(key, plan.direction)) model.nudge(key, plan.direction); focusTile(key) }
    else if (plan.kind === 'focus') focusTile(plan.id)
    else if (plan.kind === 'act') { onRemoveBlock(key); if (plan.refocus) focusTile(plan.refocus) }
    // Alt and Left or Right is taken even with no column to go to, so the browser's Back never fires.
    else if (plan.kind === 'column') onAcross(key, plan.direction)
  }

  const activeSplit = (columns: number, ratio: string | undefined): RowSplit =>
    columns === 1 ? 'full' : ratio === 'lead' ? 'lead' : ratio === 'trail' ? 'sidebar' : 'even'

  return (
    <div ref={gridRef} className="grid items-start gap-4 lg:grid-cols-[minmax(260px,32%)_minmax(0,1fr)]">
      {/* LEFT — the settings-only section rail. */}
      <aside className="min-w-0 space-y-3" aria-label="Sections and settings">
        <div className="flex items-center justify-between">
          <h3 className="text-body-sm font-bold text-text">Sections</h3>
          <span className="flex items-center gap-1 text-2xs text-muted" role="status" aria-live="polite">
            {model.saving ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> Saving
              </>
            ) : (
              'Saved'
            )}
          </span>
          <span className="sr-only" role="status" aria-live="polite">{moveSaid}</span>
        </div>

        {model.rows.length === 0 ? (
          <p className="rounded-card border border-dashed border-border px-3 py-6 text-center text-meta text-muted">
            This page has no sections yet. Add one below.
          </p>
        ) : (
          <ol
            ref={listRef}
            onKeyDown={onTilesKey}
            {...touchHandlers}
            onPointerDownCapture={(event) => { lastPointer.current = event.pointerType }}
            data-dragging={dragging ? '' : undefined}
            className="relative space-y-2 transition-transform duration-200 ease-out will-change-transform motion-reduce:transition-none"
            style={{ ...touchStyle, transform: railOffset ? `translateY(${railOffset}px)` : undefined }}
          >
            {model.rows.map((row, ri) => (
              <li key={row.id} className="rounded-card border border-border bg-surface">
                {/* Section header: reorder, layout picker, remove. */}
                <div className="flex items-center gap-1 border-b border-border px-2 py-1.5">
                  <span className={capsLabel('min-w-0 flex-1 truncate text-2xs font-semibold text-muted')}>
                    {/* The rail is too narrow for the word beside the layout picker, so it shows the number. */}
                    <span className="sr-only">Section </span>{ri + 1}
                  </span>
                  <SplitPicker active={activeSplit(row.columns, row.ratio)} onChoose={(sp) => model.split(row.id, sp)} />
                  <button
                    type="button"
                    aria-label={`Move section ${ri + 1} up`}
                    disabled={ri === 0}
                    onClick={() => model.moveSection(ri, ri - 1)}
                    className="shrink-0 rounded p-0.5 text-subtle hover:text-text disabled:opacity-30"
                  >
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move section ${ri + 1} down`}
                    disabled={ri === model.rows.length - 1}
                    onClick={() => model.moveSection(ri, ri + 1)}
                    className="shrink-0 rounded p-0.5 text-subtle hover:text-text disabled:opacity-30"
                  >
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove section ${ri + 1}`}
                    onClick={() => model.removeSection(row.id)}
                    className="shrink-0 rounded p-0.5 text-subtle hover:bg-danger-bg hover:text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </div>

                {/* Section title (blank renders nothing on the live page). */}
                <div className="px-2 pt-2">
                  <Input
                    variant="seamless"
                    type="text"
                    value={row.title ?? ''}
                    placeholder="Section title (optional)"
                    aria-label={`Title for section ${ri + 1}`}
                    onChange={(e) => model.sectionTitle(row.id, e.target.value)}
                    className="w-full rounded-md border border-transparent px-1 py-0.5 text-meta font-semibold text-text placeholder:font-normal hover:border-border focus:border-border-strong"
                  />
                </div>

                {/* Columns — each a stack of block tiles + an add-block control. */}
                <div className={`grid gap-1.5 p-2 ${row.columns > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {row.cells.map((stack, col) => {
                    // The column itself is the landing place for its END (so an empty column can be filled);
                    // a tile inside it is the place just before that tile.
                    const endKey = `${row.id}:${col}`
                    const endAt: LayerDropTarget = { parentId: row.id, slotKey: String(col), index: stack.length }
                    return (
                    <div key={`${row.id}-${col}`} className="space-y-1.5" {...layerDropAttrs(endKey, endAt)} {...mouseHandlers(endKey, endAt)}>
                      {stack.length > 0 && (
                      <ul className="space-y-1.5">
                      {stack.map((block, si) => (
                        <BlockTile
                          key={block.key}
                          dropAttrs={layerDropAttrs(block.key, { parentId: row.id, slotKey: String(col), index: si })}
                          dropHandlers={mouseHandlers(block.key, { parentId: row.id, slotKey: String(col), index: si })}
                          landing={over?.key === block.key && !over.full}
                          dragged={dragging === block.key}
                          onDragStart={(event) => {
                            // A finger never starts an HTML drag here: it has the long press.
                            if (isTouchPress(lastPointer.current)) { event.preventDefault(); return }
                            event.stopPropagation()
                            event.dataTransfer.effectAllowed = 'move'
                            event.dataTransfer.setData('text/plain', label(block.type))
                            setMouseDrag(block.key)
                          }}
                          onDragEnd={endMouseDrag}
                          id={block.type}
                          blockKey={block.key}
                          tabStop={block.key === tileStop}
                          onFocusTile={() => setTileFocus(block.key)}
                          active={block.key === selectedId}
                          canUp={si > 0}
                          canDown={si < stack.length - 1}
                          canLeft={model.acrossTarget(block.key, -1) !== null}
                          canRight={model.acrossTarget(block.key, 1) !== null}
                          onAcross={(direction) => onAcross(block.key, direction)}
                          tileRef={(el) => {
                            tileRefs.current.set(block.key, el)
                          }}
                          loomScope={loomScope}
                          content={block.content}
                          notes={deviceNotes(block.key)}
                          onSelect={() => toggleTile(block.key)}
                          onUp={() => model.nudge(block.key, -1)}
                          onDown={() => model.nudge(block.key, 1)}
                          onField={(k, v) => model.setField(block.key, k, v)}
                          onRemove={() => onRemoveBlock(block.key)}
                        />
                      ))}
                      </ul>
                      )}
                      {over?.key === endKey && (over.full ? (
                        <p data-landing="full" className="rounded-control border border-danger px-2 py-1.5 text-2xs font-semibold text-danger">
                          This column is full. It holds {MAX_STACK} blocks.
                        </p>
                      ) : (
                        <div data-landing="end" aria-hidden className={LANDING_LINE} />
                      ))}
                      {addingAt && addingAt.rowId === row.id && addingAt.col === col ? (
                        <AddBlockPalette
                          addable={model.addable}
                          onPick={(bid) => onPlace(bid, row.id, col)}
                          onClose={() => setAddingAt(null)}
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setAddingAt({ rowId: row.id, col })}
                          className="flex w-full items-center justify-center gap-1 rounded-control border border-dashed border-border px-2 py-2 text-2xs font-medium text-muted transition-colors hover:border-primary hover:text-text"
                        >
                          <Plus className="h-3 w-3" aria-hidden /> Add block
                        </button>
                      )}
                    </div>
                    )
                  })}
                </div>
              </li>
            ))}
          </ol>
        )}

        <button
          type="button"
          onClick={() => model.addSection()}
          className="flex w-full items-center justify-center gap-1.5 rounded-control border border-dashed border-border py-2.5 text-body-sm font-semibold text-muted transition-colors hover:border-primary hover:text-text"
        >
          <Plus className="h-4 w-4" aria-hidden /> Add section
        </button>
      </aside>

      {/* RIGHT — the live, clickable space canvas. */}
      <div className="min-w-0 overflow-x-auto rounded-card border border-border bg-surface p-4 sm:p-6" aria-label="Page canvas">
        {devices && (
          <div className="mx-auto mb-4 max-w-sm">
            <DeviceSwitcher device={devices.device} onDevice={devices.setDevice} />
          </div>
        )}
        {model.rows.length === 0 ? (
          <p className="py-10 text-center text-body-sm text-subtle">Add a section to start building your page.</p>
        ) : (
          // On tablet or phone the canvas is held to that device's width and remounts when the device (or a
          // Reset to desktop) changes the words under the in-place editors, which seed once (PROG-E5D).
          <div
            key={device === 'desktop' ? 'desktop' : `${device}-${devices?.epoch ?? 0}`}
            className={device === 'desktop' ? 'space-y-8' : 'mx-auto space-y-8'}
            style={device === 'desktop' ? undefined : { maxWidth: BUILDER_DEVICE_WIDTH[device] }}
            data-device-preview={device === 'desktop' ? undefined : device}
          >
            {model.rows.map((row) => (
              <section key={row.id} className="space-y-4">
                {row.title && (
                  <h2 className="font-display text-lead font-bold uppercase tracking-tight text-text sm:text-page-title">
                    {row.title}
                  </h2>
                )}
                <div className={`grid gap-6 ${columnsClass(row.columns, row.ratio)}`}>
                  {row.cells.map((stack, col) => (
                    <div key={`${row.id}-${col}`} className="space-y-6">
                      {stack.map((block) => (
                        <div
                          key={block.key}
                          ref={(el) => {
                            blockRefs.current.set(block.key, el)
                          }}
                          role="group"
                          onMouseDown={() => selectBlock(block.key)}
                          className={`rounded-control p-2 transition-colors ${
                            block.key === selectedId ? 'bg-primary-bg/30' : 'hover:bg-surface-elevated/40'
                          }`}
                        >
                          <SpaceCanvasBlock
                            id={block.type}
                            nid={block.nid}
                            props={block.content}
                            loomScope={loomScope}
                            onField={(k, v) => model.setField(block.key, k, v)}
                          />
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ── A block tile in the rail: select to expand its SETTINGS-ONLY fields (no text content). ──
function BlockTile({
  id,
  blockKey,
  tabStop,
  onFocusTile,
  active,
  canUp,
  canDown,
  canLeft,
  canRight,
  onAcross,
  dropAttrs,
  dropHandlers,
  landing,
  dragged,
  onDragStart,
  onDragEnd,
  tileRef,
  loomScope,
  content,
  notes,
  onSelect,
  onUp,
  onDown,
  onField,
  onRemove,
}: {
  id: string
  blockKey: string
  /** The one tile in the rail that takes Tab (the roving tabindex). */
  tabStop: boolean
  onFocusTile: () => void
  active: boolean
  canUp: boolean
  canDown: boolean
  /** Whether the section has a column on that side that can take this block. */
  canLeft: boolean
  canRight: boolean
  onAcross: (direction: -1 | 1) => void
  /** This tile as a landing place: a dragged block dropped on it goes just before it. */
  dropAttrs: ReturnType<typeof layerDropAttrs>
  dropHandlers: { onDragOver: (event: DragEvent<HTMLElement>) => void; onDrop: (event: DragEvent<HTMLElement>) => void }
  /** A drag is over this tile and the block may land here: draw the line where it will go. */
  landing: boolean
  /** This tile is the one being dragged. */
  dragged: boolean
  onDragStart: (event: DragEvent<HTMLElement>) => void
  onDragEnd: () => void
  tileRef: (el: HTMLLIElement | null) => void
  loomScope?: string
  content: Record<string, unknown>
  /** On tablet or phone: where each of this block's settings comes from, with its Reset to desktop. */
  notes?: ReactNode
  onSelect: () => void
  onUp: () => void
  onDown: () => void
  onField: (key: string, value: unknown) => void
  onRemove: () => void
}) {
  // A RAIL-ONLY block (RAIL_ONLY_BLOCK_IDS: the Contact form, Links, Embed, Recording) renders a read-only
  // preview on the canvas with no text or photo slots, so every one of its fields is edited here.
  const railOnly = blockEditsAllFieldsInRail(id)
  const fields = railOnly ? fieldsForBlock(id) : fieldsForBlock(id).filter(isRailField)
  return (
    <li
      ref={tileRef}
      {...dropAttrs}
      {...dropHandlers}
      data-dragged={dragged || undefined}
      className={`relative rounded-control border transition-colors ${
        active ? 'border-primary bg-primary-bg/40' : 'border-border bg-surface hover:border-border-strong'
      } ${dragged ? 'opacity-60' : ''}`}
    >
      {landing && <span data-landing="before" aria-hidden className={`pointer-events-none absolute inset-x-0 -top-1.5 ${LANDING_LINE}`} />}
      {/* The header is the drag handle for a mouse; the settings below it stay ordinary fields. */}
      <div className="flex cursor-grab items-center gap-1 px-1.5 py-1.5 active:cursor-grabbing" draggable onDragStart={onDragStart} onDragEnd={onDragEnd}>
        <button
          type="button"
          onClick={onSelect}
          onFocus={onFocusTile}
          aria-current={active}
          aria-expanded={active}
          aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight Delete"
          data-layer-id={blockKey}
          tabIndex={tabStop ? 0 : -1}
          title="Arrows walk the blocks. Alt and an arrow moves this one, up, down (past the end of its column into the next section) or to the next column."
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-meta font-semibold text-text"
        >
          <Settings2 className="h-3.5 w-3.5 shrink-0 text-subtle" aria-hidden />
          <span className="min-w-0 flex-1 truncate">{label(id)}</span>
        </button>
        <button
          type="button"
          aria-label={`Move ${label(id)} up`}
          disabled={!canUp}
          onClick={onUp}
          className="shrink-0 rounded p-0.5 text-subtle hover:text-text disabled:opacity-30"
        >
          <ChevronUp className="h-3.5 w-3.5" aria-hidden />
        </button>
        <button
          type="button"
          aria-label={`Move ${label(id)} down`}
          disabled={!canDown}
          onClick={onDown}
          className="shrink-0 rounded p-0.5 text-subtle hover:text-text disabled:opacity-30"
        >
          <ChevronDown className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>

      {active && (
        <div className="space-y-3 border-t border-border px-2.5 pb-3 pt-2">
          {/* The move across columns, for a pointer or a finger (the keyboard twin is Alt and Left or Right).
              A full 44px target with its words on it; only the sides that exist are offered. */}
          {(canLeft || canRight) && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Move ${label(id)} to another column`}>
              {canLeft && (
                <button type="button" data-across="left" onClick={() => onAcross(-1)} className={ACROSS_BUTTON}>
                  <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden /> Move left<span className="sr-only">, {label(id)}</span>
                </button>
              )}
              {canRight && (
                <button type="button" data-across="right" onClick={() => onAcross(1)} className={ACROSS_BUTTON}>
                  Move right<span className="sr-only">, {label(id)}</span> <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
                </button>
              )}
            </div>
          )}
          {notes}
          {fields.length === 0 ? (
            <p className="text-2xs text-muted">This block has no structural settings. Edit its text on the canvas.</p>
          ) : (
            fields.map((f) => (
              <FieldEditor
                key={f.key}
                field={f}
                value={content[f.key]}
                loomScope={loomScope}
                textOnCanvas={!railOnly}
                onChange={(v) => onField(f.key, v)}
              />
            ))
          )}
          <button
            type="button"
            onClick={onRemove}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-2xs font-semibold text-danger transition-colors hover:bg-danger-bg"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden /> Remove block
          </button>
        </div>
      )}
    </li>
  )
}

/** Where a dragged block will land: a line in the gap it is about to take. */
const LANDING_LINE = 'h-1 rounded-pill bg-primary'

const ACROSS_BUTTON =
  'inline-flex min-h-11 min-w-11 flex-1 items-center justify-center gap-1.5 rounded-control border border-border bg-surface px-2 text-2xs font-semibold text-text transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'

// ── The add-block palette (the space blocks not yet placed). ──
function AddBlockPalette({
  addable,
  onPick,
  onClose,
}: {
  addable: { id: string; label: string; description?: string }[]
  onPick: (id: string) => void
  onClose: () => void
}) {
  if (addable.length === 0) {
    return (
      <div className="rounded-control border border-border bg-surface-elevated/40 p-2 text-2xs text-muted">
        Every block is on your page.{' '}
        <button type="button" onClick={onClose} className="font-semibold text-primary-strong hover:underline">
          Close
        </button>
      </div>
    )
  }
  return (
    <div className="space-y-1.5 rounded-control border border-border bg-surface-elevated/40 p-2">
      <div className="flex items-center justify-between">
        <p className={capsLabel('text-2xs font-semibold text-muted')}>Add a block</p>
        <button type="button" onClick={onClose} className="text-2xs font-semibold text-muted hover:text-text">
          Close
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {addable.map((b) => (
          <Button
            key={b.id}
            type="button"
            onClick={() => onPick(b.id)}
            title={b.description}
            variant="secondary" size="xs"
          >
            <Plus className="h-3 w-3" aria-hidden /> {b.label}
          </Button>
        ))}
      </div>
    </div>
  )
}

// ── The section layout picker: Full / 50-50 / Main+Side / Side+Main (the new skinny-left, wide-right). ──
const SPLIT_OPTIONS: { split: RowSplit; label: string; bars: string[] }[] = [
  { split: 'full', label: 'Full width', bars: ['flex-1'] },
  { split: 'even', label: '50 / 50', bars: ['flex-1', 'flex-1'] },
  { split: 'lead', label: 'Main and side', bars: ['flex-[2]', 'flex-1'] },
  { split: 'sidebar', label: 'Side and main', bars: ['flex-1', 'flex-[2]'] },
]
function SplitPicker({ active, onChoose }: { active: RowSplit; onChoose: (s: RowSplit) => void }) {
  return (
    <SegmentedControl
      size="xs"
      label="Section layout"
      value={active}
      onChange={onChoose}
      segments={SPLIT_OPTIONS.map(({ split, label: l, bars }) => ({
        value: split,
        ariaLabel: l,
        title: l,
        className: 'w-8',
        // The sketch takes the segment's own text colour when chosen, so it reads on whatever fill the kit paints.
        label: (
          <span className="flex w-full gap-0.5" aria-hidden>
            {bars.map((b, i) => (
              <span key={i} className={`h-2.5 rounded-[1px] ${b} ${active === split ? 'bg-current' : 'bg-border-strong'}`} />
            ))}
          </span>
        ),
      }))}
    />
  )
}
