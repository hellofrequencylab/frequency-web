'use client'

import { Button } from '@/components/ui/button'
import { useCallback, useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import { useRouter } from 'next/navigation'
import {
  GripVertical,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  MoreHorizontal,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  Inbox,
  MoveRight,
  Check,
  Loader2,
} from 'lucide-react'
import {
  entityBlockById,
  blockSupportsKind,
  profilePaletteForKind,
  MEMBER_CHROME_BLOCK_IDS,
  type EntityBlockDef,
  type EntityKind,
} from '@/lib/entity-blocks/registry'
import {
  starterRows,
  STARTER_LAYOUTS,
  maxColumnsForKind,
  type RowDef,
  type StarterId,
} from '@/lib/entity-blocks/layout'
import {
  addRow,
  removeRow,
  moveRow,
  setRowColumns,
  setRowRatio,
  setRowTitle,
  setRowHeaderOn,
  setRowMargin,
  placeBlock,
  benchBlock,
  hideBlock,
  unhideBlock,
  removeBlock,
  nudgeBox,
  placedIds,
  type BuilderLayout,
} from '@/lib/entity-blocks/rows-ops'
import type { BlockStyle, MarginStep } from '@/lib/entity-blocks/block-content'
import type { NodeLayout } from '@/lib/entity-blocks/node-tree'
import { MarginControl } from './controls/field-controls'
import { getMemberLayoutRailData } from '@/app/(main)/settings/rail-getters'
import { getSpaceLayoutRailData } from '@/app/(main)/spaces/[slug]/manage/rail-getters'
import { useProfileLayout } from './profile-layout-context'
import { setSpaceEditMode } from './space-edit-mode'
import { BlockPicker } from './block-picker'
import { BlockEditPanel } from './block-edit-panel'
import type { BlockPickerData } from './controls/field-controls'
import { Input } from '@/components/ui/field'
import { capsLabel } from '@/components/ui/caps-label'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { VeraSpaceAuthoring } from './vera-space-authoring'
import { SaveErrorOrCapPanel } from './spotlight-cap-panel'

// THE IN-RAIL ENTITY PAGE BUILDER (ADR-516 Phase C member; Phase D generalized to Space; ADR-526 split the
// two kinds). An OUTLINE editor, not a mini-canvas: the live profile/space page behind this same-route
// slide-over is the WYSIWYG surface (LiveProfileGrid). Everything edits the SHARED entity-layout store, so a
// change repaints the page instantly and persists debounced.
//
// ONE component, TWO shapes keyed off maxColumnsForKind(kind):
//   • MEMBER (max 1 column) — a simple single-column BLOCK LIST (ADR-526 P1). No layout editor: no column
//     control, no rows, no ratio. Each block is a strip with on/off, up/down, and a remove-to-Blocks control;
//     an "Add block" picker appends one; a Blocks tray holds the rest. The member profile is always a stacked
//     list, so the chrome (header image, identity, Standing card) owns the frame and the list owns content.
//   • SPACE (max 2 columns) — the freeform ROWS editor (ADR-526 P2): collapsible row strips with a drag
//     handle, a [1][2] column control, a 50/50 · 66/33 ratio toggle on a 2-column row, a collapse chevron
//     and a row menu; each column slot is a pill holding a block (its own control cluster) or a "+ Add
//     block" picker. A Blocks tray holds the blocks not shown.
//
// Reorder is available THREE ways — drag, up/down arrows, and a "Move to" menu — with a real keyboard grab +
// aria-live pattern (the primary touch / AT path). Guards on the store's `kind` so it never seeds the wrong
// store. Space blocks locked behind a function the space lacks are held out of the picker + bench
// (lockedIds). Semantic DAWN tokens, no hex, voice canon (no em dashes).

export const label = (id: string): string => entityBlockById(id)?.label ?? id

type Grab = { kind: 'row'; id: string } | { kind: 'block'; id: string } | null

/** The serializable seed the builder self-fetches: the resolved rows + hidden set, whether the surface has
 *  ever been customized, the owner-match id (the page it may edit), and any function-locked block ids. */
export interface BuilderRailData {
  matchId: string | null
  rows: RowDef[]
  hidden: string[]
  /** Per-block authored content + style (ADR-528). OPTIONAL for older callers, but any caller whose layout
   *  can carry authored content MUST supply them: the shared store's FIRST seed wins, and a rows-only seed
   *  from this builder blanked every authored block on the Space edit canvas whenever the rail mounted
   *  before the live grid (owner report, 2026-07-28 — the published page kept the content while edit mode
   *  showed the empty-state scaffolding). The email studio's LayoutSeeder solved the same race the same way. */
  content?: Record<string, Record<string, unknown>>
  style?: Record<string, BlockStyle>
  customized: boolean
  /** The stored document as nodes, present only while render_path_space_profile is on; the Space rail then
   *  mounts the node page builder (SpacePageBuilderSwitch) instead of this one. */
  nodeLayout?: NodeLayout
  /** The id the live-collaboration channel is named for; present only while EDITOR_COLLAB is on. */
  collabEntityId?: string
  /** True only while SPACE_PAGE_DEVICE_OVERRIDES is on (and the node document is in use): the node page builder
   *  then shows its device switcher, so an owner can set a tablet or phone version the public page will draw. */
  deviceSettings?: boolean
  lockedIds?: string[]
  /** The edit-panel PICKER payload per function-backed block (ADR-573 item 5): the Space's live items + the
   *  create link. Absent on the member builder (no function-backed blocks). */
  pickerData?: Record<string, BlockPickerData>
}

export function EntityPageBuilder({
  pageId,
  kind,
  loadRailData,
  seed,
  editHrefFor,
  paletteBlockIds,
  maxColumns: maxColumnsOverride,
}: {
  /** The page this builder edits (member handle / space slug); guarded against the seed's matchId. */
  pageId: string
  kind: EntityKind
  /** Read-gated seed loader; returns null when the viewer cannot edit (fail-safe → renders nothing).
   *  Skipped entirely when `seed` is supplied (the rail bundle already fetched it — ADR-550). */
  loadRailData: () => Promise<BuilderRailData | null>
  /** A PRE-FETCHED seed from the shared rail bundle (ADR-550). When supplied (including an explicit
   *  `null`, meaning "the viewer cannot edit"), the builder uses it and skips its own loadRailData fetch.
   *  `undefined` keeps the original behavior — the builder self-fetches through loadRailData. */
  seed?: BuilderRailData | null
  /** For a DATA block, the href of that feature's own manager (the edit panel's "Manage" link). */
  editHrefFor?: (blockId: string) => string | null
  /** A narrower palette than the kind's own, in this order (the Space Spotlight: a one-column link page of
   *  `space` blocks, lib/spaces/spotlight.ts). Absent keeps the kind's curated palette. */
  paletteBlockIds?: readonly string[]
  /** A lower column cap than the kind's own (the Space Spotlight is one column on the 2-column `space`
   *  kind). Setting it also turns off the live-page edit mode: this builder is not editing the Space page,
   *  so its rail edits block text itself instead of handing it to the page canvas. */
  maxColumns?: number
}) {
  const store = useProfileLayout()
  // The live Space page canvas is the editing surface only for the Space page builder itself.
  const liveCanvas = kind === 'space' && maxColumnsOverride === undefined
  const router = useRouter()

  const [loading, setLoading] = useState(true)
  const [matchId, setMatchId] = useState<string | null>(null)
  const [lockedIds, setLockedIds] = useState<string[]>([])
  const [pickerData, setPickerData] = useState<Record<string, BlockPickerData>>({})
  const [customized, setCustomized] = useState(false)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const [addingAt, setAddingAt] = useState<{ rowId: string; col: number } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [grab, setGrab] = useState<Grab>(null)
  const [announce, setAnnounce] = useState('')

  // DRAG SURFACE (item 7): whether a row or a block is being dragged right now, kept in STATE (not just the
  // refs below) so the rows editor can light up its drop targets while a drag is live — a column shows as a
  // clear "drop here" zone for a block, a row band for a row. Cleared on drop / drag end.
  const [dragKind, setDragKind] = useState<null | 'row' | 'block'>(null)
  // The id of the row being dragged, in STATE (not the ref) so the render can style the OTHER rows as drop
  // targets without reading a ref during render (react-hooks/refs). The `dragRow` ref stays for the drag
  // event handlers, which may read it outside render.
  const [dragRowId, setDragRowId] = useState<string | null>(null)

  const dragBlock = useRef<string | null>(null)
  const dragRow = useRef<string | null>(null)

  // The active block's open settings panel — scrolled into view when the SELECTION changes on a Space (the
  // owner clicked a block on the live page), so the rail shows the settings for what they clicked. Kept in a
  // ref that only the currently-open panel wrapper claims (see editPanelFor's wrappers below).
  const activePanelRef = useRef<HTMLDivElement | null>(null)
  const prevSelected = useRef<string | null>(null)

  // A DATA block's header/body is server-rendered from the space's LIVE data (offerings, events, team...),
  // so an authored eyebrow/title/body edit to one cannot repaint purely client-side — it needs a server
  // re-render. The OLD approach fired a fixed 900ms timer that RACED the ~600ms debounced save: when the
  // refresh landed before the save persisted, the server re-read the OLD title and "nothing happened" until
  // a later edit finally won the race. Instead, mark the data edit DIRTY and reconcile the INSTANT the save
  // completes — watch the store's `saving` flag fall from true to false, then router.refresh() once. A
  // `reconciling` flag keeps the Saving indicator up from the keystroke through the reconciled paint, so the
  // edit always shows a working state. CONTENT blocks + STYLE never set this — they repaint instantly from
  // the shared store (LiveProfileGrid), with no round-trip (ADR-542).
  const dataDirty = useRef(false)
  const wasSaving = useRef(false)
  const [reconciling, setReconciling] = useState(false)
  useEffect(() => {
    const saving = !!store?.saving
    if (wasSaving.current && !saving && dataDirty.current) {
      dataDirty.current = false
      wasSaving.current = saving
      router.refresh()
      const t = setTimeout(() => setReconciling(false), 500)
      return () => clearTimeout(t)
    }
    wasSaving.current = saving
  }, [store?.saving, router])

  // Seed the shared store from the persisted layout (idempotent — the live preview may have seeded first).
  // Only seed a store of the SAME kind, so a builder mounted beside the wrong provider never pollutes it.
  // When the rail bundle already supplied a `seed` (ADR-550), apply it directly and skip the round-trip.
  useEffect(() => {
    let active = true
    const apply = (d: BuilderRailData | null) => {
      if (!active) return
      setMatchId(d?.matchId ?? null)
      setLockedIds(d?.lockedIds ?? [])
      setPickerData(d?.pickerData ?? {})
      setCustomized(!!d?.customized)
      // Seed content + style WITH the rows: the first seed wins, so a rows-only seed here would blank
      // every authored block on the edit canvas when this builder mounts before the live preview.
      if (d && store?.kind === kind) store.seed(d.rows, d.hidden, d.content, d.style)
      setLoading(false)
    }
    if (seed !== undefined) {
      apply(seed)
      return () => {
        active = false
      }
    }
    loadRailData().then(apply)
    return () => {
      active = false
    }
  }, [store, kind, loadRailData, seed])

  // LIVE-PAGE EDIT MODE (Edit Space): broadcast from THIS builder's lifecycle. It renders (past the owner /
  // kind guard below) only on the Space profile ROOT while the rail is open — exactly when the page should be
  // editable in place. Mounting past the guard turns the page's inline editors on; the rail closing (this
  // unmounts) or the guard failing turns them off. Space only; the member rail never touches the signal.
  const builderActive =
    liveCanvas && !loading && !!store && store.kind === 'space' && matchId != null && matchId === pageId
  useEffect(() => {
    if (!liveCanvas) return
    setSpaceEditMode(builderActive)
    return () => setSpaceEditMode(false)
  }, [liveCanvas, builderActive])

  // CTRL/CMD+Z UNDO (SPACE live-page edit mode): a window keydown that pops the shared store's history stack
  // (the store owns the stack — this only calls `undo`). Active only while the builder is live-editing the
  // page. IGNORED when focus is in a text field (input / textarea / contentEditable) so it never fights the
  // browser's native text undo. Shift+Z (redo) is left to the browser. Listener is torn down on unmount /
  // when edit mode ends.
  useEffect(() => {
    if (kind !== 'space' || !builderActive || !store) return
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || e.shiftKey) return
      const el = e.target as HTMLElement | null
      const tag = el?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || el?.isContentEditable) return
      e.preventDefault()
      store.undo()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [kind, builderActive, store])

  // RAIL FOLLOWS THE SELECTED BLOCK (Space): when the owner clicks a block on the live page, the shared
  // store's selectedId changes and this scrolls that block's open settings panel into view, so the settings
  // box lines up with the edit area. Only fires when the selection actually CHANGES to a block (not on the
  // initial mount, and not on a deselect), and uses `nearest` so it never fights the owner's own scroll.
  const selectedId = kind === 'space' ? (store?.selectedId ?? null) : null
  useEffect(() => {
    if (kind !== 'space') return
    if (selectedId && selectedId !== prevSelected.current) {
      activePanelRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
    prevSelected.current = selectedId
  }, [kind, selectedId])

  const say = useCallback((msg: string) => setAnnounce(msg), [])
  const mutate = useCallback(
    (next: BuilderLayout) => {
      store?.apply(next)
      setCustomized(true)
    },
    [store],
  )

  // Open a block's settings. On a Space the selection is SHARED with the live page (click a block on the page
  // OR a pill here and the same block's settings open), so it routes through the store; the member rail toggles
  // its local editingId as before.
  const onEditBlock = (id: string) => {
    if (kind === 'space') {
      if (store) store.select(store.selectedId === id ? null : id)
    } else {
      setEditingId((m) => (m === id ? null : id))
    }
  }

  if (loading) {
    return <div className="h-40 animate-pulse rounded-card border border-border bg-surface-elevated/50" />
  }
  // Owner + kind gate: the builder edits THIS page's layout, so it mounts only on the page whose match id
  // the read-gated seed returned (your own /people/<handle>, or a Space you manage), and only against a
  // store of its own kind (fail-safe: a non-owner / wrong-kind store renders nothing).
  if (!store || store.kind !== kind || !matchId || matchId !== pageId) return null

  // SHARED SELECTION (Space): the open settings panel follows the store's selected block, so clicking a block
  // on the live page opens its settings HERE (and clicking a pill here highlights it on the page). Derived, not
  // mirrored into state, so there is no effect to churn. The member rail keeps its own local editingId.
  const activeEditId = kind === 'space' ? store.selectedId : editingId

  const maxColumns = Math.min(maxColumnsOverride ?? maxColumnsForKind(kind), maxColumnsForKind(kind))
  const lockedSet = new Set(lockedIds)
  // The curated best-practice palette (ADR-529 → ADR-542): only the per-kind palette blocks are offered.
  // A SPACE never sees Heading/Text/Links/Image (KIND_PALETTE_EXCLUSIONS) — the connected sections + the
  // free-form Callout / Image gallery / Features cover those.
  const palette = (
    paletteBlockIds
      ? paletteBlockIds
          .map((id) => entityBlockById(id))
          .filter((b): b is EntityBlockDef => !!b && blockSupportsKind(b, kind))
      : profilePaletteForKind(kind)
  ).filter((b) => !lockedSet.has(b.id))
  const paletteIds = new Set(palette.map((b) => b.id))
  const layout: BuilderLayout = {
    rows: store.rows,
    hidden: store.hidden,
    content: store.content,
    style: store.style,
  }
  // The derived bench, narrowed to the SAME curated per-kind palette the picker offers (ADR-542). Using the
  // per-kind palette (not the union CORE set) is what keeps a SPACE bench free of Heading/Text/Links/Image:
  // those are in the union core set but excluded from the space palette. A retired/off-palette block that is
  // still placed keeps rendering, but it is never offered back from the bench.
  const bench = store.bench.filter((id) => paletteIds.has(id))
  const placed = placedIds(layout.rows)

  // Every column, as a move target (reading order) — powers the bench "Place in" (a column is a stack now,
  // so every column can always accept another block: ADR-542).
  const emptySlots = layout.rows.flatMap((r, ri) =>
    r.cells.map((_stack, ci) => ({ rowId: r.id, ri, ci })),
  )

  // Every row as a SECTION move target (item 5): the block menu lists these so a block jumps section to
  // section in one tap, no drag needed. A column stack always has room, so `full` is never set.
  const moveTargets = layout.rows.map((r, ri) => ({ rowId: r.id, ri, full: false }))

  // ── Row actions ──
  function onAddRow(at?: number) {
    mutate(addRow(layout, at))
    say('Row added.')
  }
  function onRemoveRow(rowId: string, index: number) {
    mutate(removeRow(layout, rowId))
    say(`Row ${index + 1} removed. Its blocks moved to Blocks.`)
    setOpenMenu(null)
  }
  function onMoveRow(from: number, to: number) {
    if (to < 0 || to >= layout.rows.length || to === from) return
    mutate(moveRow(layout, from, to))
    say(`Row moved to position ${to + 1} of ${layout.rows.length}.`)
  }
  // ONE explicit row-layout picker (ADR-542 item 5): Full (1 column), 50 / 50 (2 even columns), or
  // Main / Side (2 columns, a wider lead column). Full MERGES the row back to one column (setRowColumns
  // folds every box onto the kept column, so nothing is lost — the fix for a block stranded half-width).
  // Both ops compose on ONE layout value so the ratio is not applied to a stale pre-widen snapshot.
  function onSetRowLayout(rowId: string, choice: 'full' | 'even' | 'lead') {
    let next = setRowColumns(layout, rowId, choice === 'full' ? 1 : 2)
    if (choice !== 'full') next = setRowRatio(next, rowId, choice)
    mutate(next)
    say(
      choice === 'full'
        ? 'Row set to full width.'
        : choice === 'lead'
          ? 'Row split into a main and a side column.'
          : 'Row split into two even columns.',
    )
  }

  // Row TITLE + live-header toggle (Fix 5). The title is the row's NAME in the editor (always visible); the
  // toggle decides whether that title ALSO renders as a header on the live page. Both go through `mutate`, so
  // the live preview (LiveProfileGrid reads store.rows) repaints instantly and the change saves debounced.
  function onRowTitle(rowId: string, title: string) {
    mutate(setRowTitle(layout, rowId, title))
  }
  function onRowHeaderOn(rowId: string, on: boolean, index: number) {
    mutate(setRowHeaderOn(layout, rowId, on))
    say(on ? `Row ${index + 1} header shown on the live page.` : `Row ${index + 1} header hidden on the live page.`)
  }
  // Per-row spacing (ADR-569 C3): extra space above / below the whole row band. Repaints via the live preview
  // and saves debounced, like every other row edit.
  function onRowMargin(rowId: string, edge: 'mt' | 'mb', step: MarginStep) {
    mutate(setRowMargin(layout, rowId, edge, step))
  }

  // ── Block actions ──
  function onPlace(blockId: string, rowId: string, col: number) {
    mutate(placeBlock(layout, blockId, rowId, col))
    say(`${label(blockId)} placed.`)
    setAddingAt(null)
    setOpenMenu(null)
  }
  function onBench(blockId: string) {
    mutate(benchBlock(layout, blockId))
    say(`${label(blockId)} moved to Blocks.`)
    setOpenMenu(null)
  }
  function onToggleHide(blockId: string) {
    const hidden = layout.hidden.includes(blockId)
    mutate(hidden ? unhideBlock(layout, blockId) : hideBlock(layout, blockId))
    say(`${label(blockId)} ${hidden ? 'shown' : 'hidden'}.`)
    setOpenMenu(null)
  }
  // Content / style edits (ADR-528 → ADR-542): merge against the FRESHEST store state (store.applyContent /
  // applyStyle read the latest bag, not this render-time `layout` snapshot), so a burst of field edits never
  // clobbers an earlier one ("only the title saved"). The live preview repaints INSTANTLY from the store
  // (LiveProfileGrid renders content client-side) — no router.refresh, no server round-trip.
  function onEditContent(blockId: string, props: Record<string, unknown>) {
    store?.applyContent(blockId, Object.keys(props).length ? props : undefined)
    setCustomized(true)
    // A DATA block's authored header/body needs the server reconcile (see the effect above): flag it dirty
    // and show the working indicator now, so it stays up from this keystroke until the reconciled paint.
    if (entityBlockById(blockId)?.category === 'data') {
      dataDirty.current = true
      setReconciling(true)
    }
  }
  function onEditStyle(blockId: string, style: BlockStyle) {
    store?.applyStyle(blockId, Object.keys(style).length ? style : undefined)
    setCustomized(true)
  }
  function onDelete(blockId: string) {
    mutate(removeBlock(layout, blockId))
    say(`${label(blockId)} removed.`)
    setConfirmDelete(null)
    setOpenMenu(null)
  }

  // ── Section-level block move (item 5): relocate a block to another section straight from its menu, no
  // drag required (so it works on touch too). Fill the target row's first empty slot; if that row is full,
  // drop the block into a fresh section right below it. "New section" appends an empty row at the end and
  // places the block there. Both bail cleanly at the MAX_ROWS cap (addRow is a no-op there).
  function onMoveToSection(blockId: string, rowId: string) {
    const ri = layout.rows.findIndex((r) => r.id === rowId)
    const target = layout.rows[ri]
    if (!target) return
    // A column is a stack (ADR-542), so section 1's first column always has room — append the block there.
    mutate(placeBlock(layout, blockId, rowId, 0))
    say(`${label(blockId)} moved to section ${ri + 1}.`)
    setOpenMenu(null)
  }
  function onMoveToNewSection(blockId: string) {
    const withRow = addRow(layout)
    if (withRow.rows.length === layout.rows.length) {
      say('That is the maximum number of sections.')
      setOpenMenu(null)
      return
    }
    mutate(placeBlock(withRow, blockId, withRow.rows[withRow.rows.length - 1].id, 0))
    say(`${label(blockId)} moved to a new section.`)
    setOpenMenu(null)
  }

  // Block up/down: the MEMBER list (single column, one block per row) moves the whole row; a SPACE column
  // stack nudges the block one step within its column (ADR-542).
  const slotSeq = layout.rows.flatMap((r) =>
    r.cells.flatMap((stack, ci) => stack.map((id) => ({ rowId: r.id, ci, id }))),
  )
  function moveBlockBy(blockId: string, delta: -1 | 1) {
    if (maxColumns === 1) {
      const from = layout.rows.findIndex((r) => (r.cells[0] ?? []).includes(blockId))
      if (from < 0) return
      mutate(moveRow(layout, from, from + delta))
      say(`${label(blockId)} moved ${delta < 0 ? 'up' : 'down'}.`)
      return
    }
    // SPACE: find the block's position, then move it — within its column stack when it can, otherwise ACROSS
    // to the adjacent row (same column when that row has it), so up/down carries a section from row to row.
    let ri = -1
    let ci = -1
    let pi = -1
    for (let r = 0; r < layout.rows.length && ri < 0; r++) {
      for (let c = 0; c < layout.rows[r].cells.length; c++) {
        const idx = layout.rows[r].cells[c].indexOf(blockId)
        if (idx >= 0) {
          ri = r
          ci = c
          pi = idx
          break
        }
      }
    }
    if (ri < 0) return
    const stack = layout.rows[ri].cells[ci]
    if ((delta < 0 && pi > 0) || (delta > 0 && pi < stack.length - 1)) {
      mutate(nudgeBox(layout, blockId, delta))
      say(`${label(blockId)} moved ${delta < 0 ? 'up' : 'down'}.`)
      return
    }
    const targetRow = layout.rows[ri + delta]
    if (!targetRow) {
      // At the top / bottom edge of the layout. A block SHARING its row (a 2-column row, or a stacked
      // column) must never dead-end here (bug: "moved the Team box, cut to half size, now it's stuck") —
      // give it a full-width escape by spawning a fresh 1-column row just beyond the edge and moving it
      // there. A block already alone in its own full-width row at the edge is genuinely at the end (its
      // up/down control is disabled), so nothing to do. Bails cleanly at the MAX_ROWS cap.
      const soloFullWidth = layout.rows[ri].columns === 1 && stack.length === 1
      if (soloFullWidth) return
      const insertAt = delta < 0 ? ri : ri + 1
      const withRow = addRow(layout, insertAt)
      if (withRow.rows.length === layout.rows.length) {
        say('That is the maximum number of sections.')
        return
      }
      mutate(placeBlock(withRow, blockId, withRow.rows[insertAt].id, 0))
      say(`${label(blockId)} moved to a new full-width section.`)
      return
    }
    const targetCol = Math.min(ci, targetRow.columns - 1)
    // Moving up drops the block at the FOOT of the target row's column; moving down at its HEAD.
    const at = delta < 0 ? (targetRow.cells[targetCol]?.length ?? 0) : 0
    mutate(placeBlock(layout, blockId, targetRow.id, targetCol, at))
    say(`${label(blockId)} moved to section ${ri + delta + 1}.`)
  }

  // Member (single-column list): add a block as a new 1-column row at the end. No rows UI is exposed, so
  // the member never manages rows directly — placing a block just appends its strip to the list.
  function onAddMemberBlock(blockId: string) {
    const withRow = addRow(layout)
    const newRow = withRow.rows[withRow.rows.length - 1]
    mutate(placeBlock(withRow, blockId, newRow.id, 0))
    say(`${label(blockId)} added.`)
    setAddingAt(null)
  }

  function onStarter(id: StarterId) {
    mutate({ rows: starterRows(kind, id), hidden: [] })
    say(`Started from the ${id} layout.`)
  }
  function onBlank() {
    mutate({ rows: [{ id: `r${Math.random().toString(36).slice(2, 8)}`, columns: 1, cells: [[]] }], hidden: [] })
    say('Started from blank.')
  }

  // ── Drag and drop ──
  function dropOnSlot(e: DragEvent, rowId: string, col: number) {
    e.preventDefault()
    e.stopPropagation()
    const id = dragBlock.current
    dragBlock.current = null
    setDragKind(null)
    if (id) onPlace(id, rowId, col)
  }
  function dropOnRow(e: DragEvent, toIndex: number) {
    e.preventDefault()
    const rowId = dragRow.current
    dragRow.current = null
    setDragRowId(null)
    setDragKind(null)
    if (rowId) {
      const from = layout.rows.findIndex((r) => r.id === rowId)
      if (from >= 0) onMoveRow(from, toIndex)
    }
  }

  // ── Keyboard grab (rows + blocks share the Enter-grab / arrow-move / Escape-cancel pattern) ──
  function rowHandleKey(e: KeyboardEvent, rowId: string, index: number) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (grab?.kind === 'row' && grab.id === rowId) {
        setGrab(null)
        say('Row dropped.')
      } else {
        setGrab({ kind: 'row', id: rowId })
        say(`Grabbed row ${index + 1}. Use the arrow keys to move it, Enter to drop, Escape to cancel.`)
      }
      return
    }
    if (grab?.kind === 'row' && grab.id === rowId) {
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        onMoveRow(index, index - 1)
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        onMoveRow(index, index + 1)
      } else if (e.key === 'Escape') {
        setGrab(null)
        say('Move cancelled.')
      }
    }
  }
  function blockHandleKey(e: KeyboardEvent, blockId: string) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (grab?.kind === 'block' && grab.id === blockId) {
        setGrab(null)
        say('Block dropped.')
      } else {
        setGrab({ kind: 'block', id: blockId })
        say(`Grabbed ${label(blockId)}. Use the arrow keys to move it, Enter to drop, Escape to cancel.`)
      }
      return
    }
    if (grab?.kind === 'block' && grab.id === blockId) {
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        moveBlockBy(blockId, -1)
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        moveBlockBy(blockId, 1)
      } else if (e.key === 'Escape') {
        setGrab(null)
        say('Move cancelled.')
      }
    }
  }

  // The inline edit panel for a block (ADR-528): content fields (content block) / on-off + quick fields +
  // manage link (data block), plus style controls. Rendered right under the block's pill when it is open.
  const editPanelFor = (id: string) =>
    activeEditId === id ? (
      <BlockEditPanel
        id={id}
        content={store.content[id] ?? {}}
        style={store.style[id] ?? {}}
        hidden={layout.hidden.includes(id)}
        editHref={editHrefFor?.(id) ?? null}
        pickerData={pickerData[id]}
        // Every image field in this panel opens the ONE Loom picker, locked to the library being edited: the
        // Space (by slug — the Loom re-resolves + re-gates it server-side) or the member's own uploads.
        loomScope={kind === 'space' ? pageId : 'mine'}
        // A SPACE page can re-seed a block's copy from its master profile (task #17); the action
        // re-resolves + re-gates the slug server-side. A member page has no seeded profile behind it.
        reseedSlug={kind === 'space' ? pageId : undefined}
        // A Space's page is the live editing canvas, so its rail is SETTINGS-ONLY: the block's text + single
        // photos are edited on the page, not here (the isCoreField split). The member rail keeps text inline.
        contentOnCanvas={liveCanvas}
        onContent={(props) => onEditContent(id, props)}
        onStyle={(s) => onEditStyle(id, s)}
        onToggleHide={() => onToggleHide(id)}
      />
    ) : null

  // Starters (the wireframe seeds) are a SPACE affordance only — the member profile is a fixed single-
  // column list with no layout to seed, so it never shows them.
  const showStarters =
    maxColumns > 1 && (!customized || layout.rows.every((r) => r.cells.every((stack) => stack.length === 0)))

  // The MEMBER list: the placed blocks in reading order (each is its own 1-column row). Drives the simple
  // block-list view; empty when the member has benched everything.
  const memberBlocks = layout.rows
    .map((r) => r.cells[0]?.[0] ?? null)
    .filter((s): s is string => s !== null)

  // Member drag-reorder: dropping a dragged block onto another moves its row to that block's position.
  function memberDropOn(targetBlockId: string) {
    const id = dragBlock.current
    dragBlock.current = null
    if (!id || id === targetBlockId) return
    const from = layout.rows.findIndex((r) => r.cells[0]?.[0] === id)
    const to = layout.rows.findIndex((r) => r.cells[0]?.[0] === targetBlockId)
    if (from < 0 || to < 0) return
    mutate(moveRow(layout, from, to))
    say(`${label(id)} moved.`)
  }

  const header = (
    <header className="flex items-center justify-between gap-2">
      <div>
        <h3 className="text-body-sm font-bold text-text">Your page</h3>
        <p className="text-meta text-muted">
          {maxColumns > 1
            ? 'Arrange the blocks on your page into rows and columns. Changes save on their own.'
            : 'Turn blocks on or off and set their order. Changes save on their own.'}
        </p>
      </div>
      {store.saving || reconciling ? (
        <span className="flex items-center gap-1 text-2xs text-muted" role="status" aria-live="polite">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> Saving
        </span>
      ) : (
        <span className="flex items-center gap-1 text-2xs text-muted" role="status" aria-live="polite">
          <Check className="h-3 w-3 text-success" aria-hidden /> Saved
        </span>
      )}
    </header>
  )

  return (
    <section className="min-w-0 space-y-3" aria-label="Profile page builder">
      {/* Live region — reorder + placement announcements (the primary AT path). */}
      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>

      {header}

      <SaveErrorOrCapPanel error={store.error} capReached={store.capReached} />

      {/* Starters — schematic wireframe thumbnails, shown on a default / empty layout (no lock). */}
      {showStarters && (
        <div className="space-y-2 rounded-card border border-border bg-surface-elevated/40 p-3">
          <p className={capsLabel('text-2xs font-semibold text-muted')}>Start with a layout</p>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(STARTER_LAYOUTS[kind]) as StarterId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => onStarter(id)}
                className="group rounded-control border border-border bg-surface p-1.5 text-left transition-colors hover:border-primary"
              >
                <StarterThumb rows={STARTER_LAYOUTS[kind][id]} />
                <span className="mt-1 block text-center text-2xs font-medium capitalize text-muted group-hover:text-text">
                  {id}
                </span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onBlank}
            className="text-meta font-medium text-primary-strong hover:underline"
          >
            Start from blank
          </button>
        </div>
      )}

      {/* MEMBER (single-column block LIST, ADR-526 P1): no rows, no columns. Each placed block is a strip
          with on/off + up/down + a menu; an "Add block" row appends an unplaced one. */}
      {maxColumns === 1 && (
        <div className="space-y-3">
          {memberBlocks.length === 0 ? (
            <p className="rounded-card border border-dashed border-border px-3 py-6 text-center text-meta text-muted">
              No blocks on your page yet. Add one below.
            </p>
          ) : (
            <ol className="space-y-2">
              {memberBlocks.map((id, index) => (
                <li
                  key={id}
                  onDragOver={(e) => dragBlock.current && e.preventDefault()}
                  onDrop={() => memberDropOn(id)}
                >
                  <BlockPill
                    id={id}
                    hidden={layout.hidden.includes(id)}
                    grabbed={grab?.kind === 'block' && grab.id === id}
                    menuOpen={openMenu === `block:${id}`}
                    editing={activeEditId === id}
                    canUp={index > 0}
                    canDown={index < memberBlocks.length - 1}
                    sections={[]}
                    currentRowId={null}
                    confirmDelete={confirmDelete === id}
                    onDragStart={() => (dragBlock.current = id)}
                    onDragEnd={() => (dragBlock.current = null)}
                    onHandleKey={(e) => blockHandleKey(e, id)}
                    onEdit={() => onEditBlock(id)}
                    onUp={() => moveBlockBy(id, -1)}
                    onDown={() => moveBlockBy(id, 1)}
                    onToggleMenu={() => setOpenMenu((m) => (m === `block:${id}` ? null : `block:${id}`))}
                    onMoveToSection={() => {}}
                    onMoveToNewSection={() => {}}
                    onToggleHide={() => onToggleHide(id)}
                    onBench={() => onBench(id)}
                    onAskDelete={() => setConfirmDelete(id)}
                    onCancelDelete={() => setConfirmDelete(null)}
                    onConfirmDelete={() => onDelete(id)}
                  />
                  {editPanelFor(id)}
                </li>
              ))}
            </ol>
          )}

          {bench.length > 0 && (
            <section
              aria-label="Add a block"
              className="space-y-2 rounded-card border border-border bg-surface-elevated/40 p-2"
            >
              <p className={capsLabel('px-1 text-2xs font-semibold text-muted')}>Add a block</p>
              <ul className="flex flex-wrap gap-1.5">
                {bench.map((id) => (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => onAddMemberBlock(id)}
                      className="flex items-center gap-1 rounded-pill border border-dashed border-border bg-surface px-2.5 py-1 text-2xs font-semibold text-text transition-colors hover:border-primary hover:text-primary-strong"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden /> {label(id)}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {/* SPACE (rows + up-to-2 columns, ADR-526 P2): the freeform rows editor. */}
      {maxColumns > 1 && (
        <>
      {liveCanvas && (
        <VeraSpaceAuthoring
          key={pageId} kind="legacy" base={layout} palette={paletteIds} events={lockedSet.has('events') ? [] : pickerData.events?.items ?? []}
          canUndo={store.canUndo} onUndo={store.undo}
          apply={next => {
            if (!store.applyReviewed(layout, next)) return false
            setCustomized(true)
            return true
          }}
        />
      )}
      {/* ARRANGE controls ON TOP (ADR-536, owner directive): the primary "Add row" action leads the editor,
          above the rows it creates, so building the page reads top-down. Add a row at the end (natural
          reading order); the row's own controls then split it and place blocks. */}
      <button
        type="button"
        onClick={() => onAddRow()}
        className="mb-2 flex w-full items-center justify-center gap-1.5 rounded-control border border-dashed border-border py-2.5 text-body-sm font-semibold text-muted transition-colors hover:border-primary hover:text-text"
      >
        <Plus className="h-4 w-4" aria-hidden /> Add row
      </button>
      {/* The rows outline. */}
      <ol className="space-y-2">
        {layout.rows.map((row, index) => {
          const isCollapsed = collapsed.has(row.id)
          const grabbed = grab?.kind === 'row' && grab.id === row.id
          return (
            <li
              key={row.id}
              onDragOver={(e) => dragRow.current && e.preventDefault()}
              onDrop={(e) => dropOnRow(e, index)}
              className={`rounded-card border bg-surface transition-colors ${
                grabbed
                  ? 'border-primary ring-1 ring-primary'
                  : // While a DIFFERENT row is dragged, every other row reads as a reorder drop target (item 7).
                    dragKind === 'row' && dragRowId !== row.id
                    ? 'border-dashed border-primary/40'
                    : 'border-border'
              }`}
            >
              {/* Row strip. The grip leads as the clear grab affordance (item 7): a bordered handle chip, so it
                  reads as draggable at a glance rather than a bare icon. */}
              <div className="flex items-center gap-1 px-2 py-1.5">
                <button
                  type="button"
                  draggable
                  onDragStart={() => {
                    dragRow.current = row.id
                    setDragRowId(row.id)
                    setDragKind('row')
                  }}
                  onDragEnd={() => {
                    dragRow.current = null
                    setDragRowId(null)
                    setDragKind(null)
                  }}
                  onKeyDown={(e) => rowHandleKey(e, row.id, index)}
                  aria-label={`Reorder row ${index + 1}. Press Enter to grab, then use the arrow keys.`}
                  aria-pressed={grabbed}
                  className="shrink-0 cursor-grab rounded-md border border-border p-1 text-subtle transition-colors hover:border-border-strong hover:bg-surface-elevated hover:text-text active:cursor-grabbing"
                >
                  <GripVertical className="h-4 w-4" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCollapsed((s) => {
                      const n = new Set(s)
                      if (n.has(row.id)) n.delete(row.id)
                      else n.add(row.id)
                      return n
                    })
                  }
                  aria-expanded={!isCollapsed}
                  aria-label={isCollapsed ? `Expand row ${index + 1}` : `Collapse row ${index + 1}`}
                  className="shrink-0 rounded p-1 text-subtle hover:bg-surface-elevated hover:text-text"
                >
                  {isCollapsed ? <ChevronRight className="h-4 w-4" aria-hidden /> : <ChevronDown className="h-4 w-4" aria-hidden />}
                </button>

                {/* ONE explicit row-layout picker (ADR-542 item 5): Full · 50/50 · Main/Side, each with a
                    small diagram. Choosing Full merges the row back to a single column (nothing lost). */}
                <RowLayoutPicker
                  index={index}
                  columns={row.columns}
                  ratio={row.ratio}
                  onChoose={(choice) => onSetRowLayout(row.id, choice)}
                />

                {/* Row TITLE (Fix 5): an always-visible editable name so the operator can identify the row.
                    Placeholder shows the positional "Row N" until they name it. The eye toggle beside it
                    controls whether this title ALSO renders as a header on the live page (default off). */}
                <Input
                  variant="seamless"
                  type="text"
                  value={row.title ?? ''}
                  placeholder={`Row ${index + 1}`}
                  aria-label={`Title for row ${index + 1}`}
                  onChange={(e) => onRowTitle(row.id, e.target.value)}
                  className="min-w-0 flex-1 truncate rounded border border-transparent px-1 py-0.5 text-2xs text-text hover:border-border focus:border-border-strong"
                />
                <button
                  type="button"
                  aria-label={
                    row.headerOn
                      ? `Hide row ${index + 1} header on the live page`
                      : `Show row ${index + 1} header on the live page`
                  }
                  aria-pressed={!!row.headerOn}
                  title={row.headerOn ? 'Header shows on the live page' : 'Header hidden on the live page'}
                  disabled={!row.title}
                  onClick={() => onRowHeaderOn(row.id, !row.headerOn, index)}
                  className={`shrink-0 rounded p-1 transition-colors disabled:opacity-30 ${
                    row.headerOn ? 'text-primary-strong' : 'text-subtle hover:text-text'
                  }`}
                >
                  {row.headerOn ? <Eye className="h-3.5 w-3.5" aria-hidden /> : <EyeOff className="h-3.5 w-3.5" aria-hidden />}
                </button>

                {/* Row up/down */}
                <button
                  type="button"
                  aria-label={`Move row ${index + 1} up`}
                  disabled={index === 0}
                  onClick={() => onMoveRow(index, index - 1)}
                  className="shrink-0 rounded p-1 text-subtle hover:bg-surface-elevated hover:text-text disabled:opacity-30"
                >
                  <ChevronUp className="h-4 w-4" aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label={`Move row ${index + 1} down`}
                  disabled={index === layout.rows.length - 1}
                  onClick={() => onMoveRow(index, index + 1)}
                  className="shrink-0 rounded p-1 text-subtle hover:bg-surface-elevated hover:text-text disabled:opacity-30"
                >
                  <ChevronDown className="h-4 w-4" aria-hidden />
                </button>

                {/* Row menu */}
                <div className="relative shrink-0">
                  <button
                    type="button"
                    aria-label={`Row ${index + 1} menu`}
                    aria-expanded={openMenu === `row:${row.id}`}
                    onClick={() => setOpenMenu((m) => (m === `row:${row.id}` ? null : `row:${row.id}`))}
                    className="rounded p-1 text-subtle hover:bg-surface-elevated hover:text-text"
                  >
                    <MoreHorizontal className="h-4 w-4" aria-hidden />
                  </button>
                  {openMenu === `row:${row.id}` && (
                    <Menu>
                      {/* The row layout (Full · 50/50 · Main/Side) is the strip's own picker now; the menu
                          carries the per-row SPACING control (ADR-569 C3) + the destructive action. */}
                      <div className="space-y-1.5 px-2.5 py-2">
                        <p className={capsLabel('text-3xs font-semibold text-muted')}>Spacing</p>
                        <MarginControl
                          top={row.mt ?? 'none'}
                          bottom={row.mb ?? 'none'}
                          onTop={(v) => onRowMargin(row.id, 'mt', v)}
                          onBottom={(v) => onRowMargin(row.id, 'mb', v)}
                        />
                      </div>
                      <MenuItem onClick={() => onRemoveRow(row.id, index)} danger>
                        <Trash2 className="h-3.5 w-3.5" aria-hidden /> Delete row
                      </MenuItem>
                    </Menu>
                  )}
                </div>
              </div>

              {/* Columns — each holds a STACK of blocks (ADR-542); a drop appends to the column. */}
              {!isCollapsed && (
                <div className={`grid gap-1.5 px-2 pb-2 ${row.columns > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {row.cells.map((stack, col) => (
                    <div
                      key={`${row.id}-${col}`}
                      className={`space-y-1.5 rounded-control transition-colors ${
                        // While a block is dragged, every column reads as a clear "drop here" zone (item 7), so
                        // the operator drops a block without hunting for a target. Ring + tint ONLY (never a
                        // padding / size change): mutating a drop zone's box mid-drag makes the browser abort
                        // the drag, which is exactly what broke drop. ring-inset draws inside the box, no reflow.
                        dragKind === 'block' ? 'bg-primary/5 ring-1 ring-inset ring-primary/40' : ''
                      }`}
                      onDragOver={(e) => dragBlock.current && e.preventDefault()}
                      onDrop={(e) => dropOnSlot(e, row.id, col)}
                    >
                      {stack.map((id) => (
                        <div key={id} ref={activeEditId === id ? activePanelRef : undefined}>
                          <BlockPill
                            id={id}
                            hidden={layout.hidden.includes(id)}
                            grabbed={grab?.kind === 'block' && grab.id === id}
                            menuOpen={openMenu === `block:${id}`}
                            editing={activeEditId === id}
                            canUp={slotSeq.findIndex((s) => s.id === id) > 0}
                            canDown={slotSeq.findIndex((s) => s.id === id) < slotSeq.length - 1}
                            sections={moveTargets}
                            currentRowId={row.id}
                            confirmDelete={confirmDelete === id}
                            onDragStart={() => {
                              dragBlock.current = id
                              setDragKind('block')
                            }}
                            onDragEnd={() => {
                              dragBlock.current = null
                              setDragKind(null)
                            }}
                            onHandleKey={(e) => blockHandleKey(e, id)}
                            onEdit={() => onEditBlock(id)}
                            onUp={() => moveBlockBy(id, -1)}
                            onDown={() => moveBlockBy(id, 1)}
                            onToggleMenu={() => setOpenMenu((m) => (m === `block:${id}` ? null : `block:${id}`))}
                            onMoveToSection={(rid) => onMoveToSection(id, rid)}
                            onMoveToNewSection={() => onMoveToNewSection(id)}
                            onToggleHide={() => onToggleHide(id)}
                            onBench={() => onBench(id)}
                            onAskDelete={() => setConfirmDelete(id)}
                            onCancelDelete={() => setConfirmDelete(null)}
                            onConfirmDelete={() => onDelete(id)}
                          />
                          {editPanelFor(id)}
                        </div>
                      ))}
                      {addingAt && addingAt.rowId === row.id && addingAt.col === col ? (
                        <BlockPicker
                          palette={palette}
                          taken={new Set([...placed, ...layout.hidden])}
                          onPick={(bid) => onPlace(bid, row.id, col)}
                          onClose={() => setAddingAt(null)}
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setAddingAt({ rowId: row.id, col })}
                          className={`flex w-full items-center justify-center gap-1 rounded-control border border-dashed px-2 py-3 text-meta font-medium transition-colors hover:border-primary hover:text-text ${
                            // A dragged block turns every add slot into an obvious drop hint (item 7).
                            dragKind === 'block' ? 'border-primary text-primary-strong' : 'border-border text-muted'
                          }`}
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden />{' '}
                          {dragKind === 'block' ? 'Drop here' : 'Add block'}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

            </li>
          )
        })}
      </ol>

      {/* Blocks tray (the "not shown" set) */}
      <BlocksTray
        bench={bench}
        emptySlots={emptySlots}
        openMenu={openMenu}
        onToggleMenu={(id) => setOpenMenu((m) => (m === `bench:${id}` ? null : `bench:${id}`))}
        onDragStart={(id) => {
          dragBlock.current = id
          setDragKind('block')
        }}
        onDragEnd={() => {
          dragBlock.current = null
          setDragKind(null)
        }}
        onPlace={(id, t) => onPlace(id, t.rowId, t.ci)}
      />

      {/* NOTE: the persistent publish bar is rendered by the LiveProfileGrid (the page body), NOT here. This
          builder lives inside the admin rail, which slides in on a `transform` that traps a `position: fixed`
          child inside its box (clipping the bar out of view). Rendering it in the page body pins it to the
          viewport correctly. This builder still drives edit mode (setSpaceEditMode) + Ctrl+Z undo above. */}
        </>
      )}
    </section>
  )
}

/** The MEMBER page builder — the caller's own /people/<handle> layout. Kept as the Phase C export name so
 *  the personal Layout rail module + its wiring are unchanged; it adapts the member seed getter into the
 *  generic shape (matchId = the handle). The chrome-owned blocks (about/stats, ADR-522) are locked out of
 *  the palette + bench so a member cannot add a duplicate of the bio / Standing card the profile already
 *  renders. */
export function ProfilePageBuilder({ pageHandle }: { pageHandle: string }) {
  const load = useCallback(async (): Promise<BuilderRailData | null> => {
    const d = await getMemberLayoutRailData()
    return d
      ? {
          matchId: d.handle,
          rows: d.rows,
          hidden: d.hidden,
          content: d.content,
          style: d.style,
          customized: d.customized,
          lockedIds: [...MEMBER_CHROME_BLOCK_IDS],
        }
      : null
  }, [])
  return <EntityPageBuilder pageId={pageHandle} kind="member" loadRailData={load} />
}

/** The SPACE page builder — a Space's public-profile layout, mounted in the `space.layout` rail surface on
 *  the Space profile ROOT (ADR-516 Phase D). Adapts the owner-gated space seed getter (matchId = the slug;
 *  function-locked blocks are held out of the picker + bench). */
export function SpacePageBuilder({
  slug,
  seed,
}: {
  slug: string
  seed?: BuilderRailData | null
}) {
  const load = useCallback(async (): Promise<BuilderRailData | null> => {
    const d = await getSpaceLayoutRailData(slug)
    return d
      ? {
          matchId: d.slug,
          rows: d.rows,
          hidden: d.hidden,
          content: d.content,
          style: d.style,
          customized: d.customized,
          lockedIds: d.lockedIds,
          pickerData: d.pickerData,
          nodeLayout: d.nodeLayout,
        }
      : null
  }, [slug])
  // The block editor's image fields (Callout image, Image gallery) all open the Loom, scoped to this Space
  // (EntityPageBuilder derives that from `kind` + `pageId`), so there is no upload path to inject here.
  return (
    <EntityPageBuilder
      pageId={slug}
      kind="space"
      loadRailData={load}
      seed={seed}
      // A DATA block's "Manage" link points at that FEATURE's own admin area (ADR-529 item 4) — its content
      // + settings live there. Unmapped data blocks fall back to the Space console; content blocks get none.
      editHrefFor={(blockId) => spaceBlockAdminHref(slug, blockId)}
    />
  )
}

/** The admin-area path for a Space DATA block (ADR-529 item 4). Each function-backed block links to its own
 *  manager; a data block with no dedicated manager falls back to the console; a content block gets none. */
const SPACE_BLOCK_ADMIN_PATH: Record<string, string> = {
  about: 'manage?section=settings',
  contact: 'manage?section=settings',
  reviews: 'manage?section=settings',
  offerings: 'settings/offerings',
  booking: 'settings/offerings#availability',
  team: 'settings/members',
}
export function spaceBlockAdminHref(slug: string, blockId: string): string | null {
  const path = SPACE_BLOCK_ADMIN_PATH[blockId]
  if (path) return `/spaces/${slug}/${path}`
  return entityBlockById(blockId)?.category === 'data' ? `/spaces/${slug}/manage` : null
}

// ── The per-block control cluster ──
export function BlockPill({
  id,
  type,
  hidden,
  grabbed,
  menuOpen,
  editing,
  canUp,
  canDown,
  sections,
  currentRowId,
  confirmDelete,
  onDragStart,
  onDragEnd,
  onHandleKey,
  onEdit,
  onUp,
  onDown,
  onToggleMenu,
  onMoveToSection,
  onMoveToNewSection,
  onToggleHide,
  onBench,
  onAskDelete,
  onCancelDelete,
  onConfirmDelete,
}: {
  id: string
  /** The registry block type, when `id` is a node id (the node builder); the label reads it. */
  type?: string
  hidden: boolean
  grabbed: boolean
  menuOpen: boolean
  editing: boolean
  canUp: boolean
  canDown: boolean
  /** Every row as a section move target (item 5); empty for the member single-column list. */
  sections: { rowId: string; ri: number; full: boolean }[]
  /** The row this block currently sits in — excluded from the move-to list. Null on the member list. */
  currentRowId: string | null
  confirmDelete: boolean
  onDragStart: () => void
  onDragEnd: () => void
  onHandleKey: (e: KeyboardEvent) => void
  onEdit: () => void
  onUp: () => void
  onDown: () => void
  onToggleMenu: () => void
  onMoveToSection: (rowId: string) => void
  onMoveToNewSection: () => void
  onToggleHide: () => void
  onBench: () => void
  onAskDelete: () => void
  onCancelDelete: () => void
  onConfirmDelete: () => void
}) {
  return (
    <div
      className={`flex items-center gap-1 border bg-surface-elevated/60 px-1.5 py-1.5 ${
        // While its settings panel is open the pill fuses to it: keep the top corners rounded but square the
        // bottom and drop the bottom border so the header + settings read as ONE surface, no seam (item 3). The
        // panel below pulls up (-mt-px) with no top border, so the left / right borders run straight through.
        editing ? 'rounded-t-control rounded-b-none border-b-0' : 'rounded-control'
      } ${grabbed ? 'border-primary ring-1 ring-primary' : 'border-border'} ${hidden ? 'opacity-60' : ''}`}
    >
      <button
        type="button"
        draggable
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onKeyDown={onHandleKey}
        aria-label={`Reorder ${label(type ?? id)}. Press Enter to grab, then use the arrow keys.`}
        aria-pressed={grabbed}
        className="shrink-0 cursor-grab rounded p-0.5 text-subtle hover:text-text"
      >
        <GripVertical className="h-4 w-4" aria-hidden />
      </button>
      {/* The label is a button: clicking a block opens its inline EDIT panel (content + style). */}
      <button
        type="button"
        onClick={onEdit}
        aria-label={`Edit ${label(type ?? id)}`}
        aria-expanded={editing}
        className="min-w-0 flex-1 truncate text-left text-meta font-semibold text-text transition-colors hover:text-primary-strong"
      >
        {label(type ?? id)}
        {hidden && <span className="ml-1 text-2xs font-normal text-muted">(hidden)</span>}
      </button>
      <button
        type="button"
        aria-label={`Move ${label(type ?? id)} up`}
        disabled={!canUp}
        onClick={onUp}
        className="shrink-0 rounded p-0.5 text-subtle hover:text-text disabled:opacity-30"
      >
        <ChevronUp className="h-3.5 w-3.5" aria-hidden />
      </button>
      <button
        type="button"
        aria-label={`Move ${label(type ?? id)} down`}
        disabled={!canDown}
        onClick={onDown}
        className="shrink-0 rounded p-0.5 text-subtle hover:text-text disabled:opacity-30"
      >
        <ChevronDown className="h-3.5 w-3.5" aria-hidden />
      </button>
      <div className="relative shrink-0">
        <button
          type="button"
          aria-label={`${label(type ?? id)} menu`}
          aria-expanded={menuOpen}
          onClick={onToggleMenu}
          className="rounded p-0.5 text-subtle hover:text-text"
        >
          <MoreHorizontal className="h-3.5 w-3.5" aria-hidden />
        </button>
        {menuOpen && (
          <Menu>
            {confirmDelete ? (
              <div className="px-2.5 py-2">
                <p className="mb-1.5 text-meta text-text">Remove {label(type ?? id)} for good?</p>
                <div className="flex gap-1.5">
                  <Button type="button" onClick={onConfirmDelete} variant="danger" size="xs">
                    Remove
                  </Button>
                  <Button type="button" onClick={onCancelDelete} variant="secondary" size="xs">
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {sections.length > 0 && (
                  <>
                    <p className={capsLabel('px-2.5 pt-1.5 text-3xs font-semibold text-muted')}>Move to section</p>
                    {sections
                      .filter((s) => s.rowId !== currentRowId)
                      .map((s) => (
                        <MenuItem key={s.rowId} onClick={() => onMoveToSection(s.rowId)}>
                          <MoveRight className="h-3.5 w-3.5" aria-hidden /> Section {s.ri + 1}
                          {s.full && <span className="ml-auto text-3xs text-muted">full</span>}
                        </MenuItem>
                      ))}
                    <MenuItem onClick={onMoveToNewSection}>
                      <Plus className="h-3.5 w-3.5" aria-hidden /> New section
                    </MenuItem>
                  </>
                )}
                <MenuItem onClick={onToggleHide}>
                  {hidden ? <Eye className="h-3.5 w-3.5" aria-hidden /> : <EyeOff className="h-3.5 w-3.5" aria-hidden />}
                  {hidden ? 'Show' : 'Hide'}
                </MenuItem>
                <MenuItem onClick={onBench}>
                  <Inbox className="h-3.5 w-3.5" aria-hidden /> Move to Blocks
                </MenuItem>
                <MenuItem onClick={onAskDelete} danger>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden /> Remove
                </MenuItem>
              </>
            )}
          </Menu>
        )}
      </div>
    </div>
  )
}

// ── The Blocks tray (the derived "not shown" set) ──
export function BlocksTray({
  bench,
  typeOf,
  emptySlots,
  openMenu,
  onToggleMenu,
  onDragStart,
  onDragEnd,
  onPlace,
}: {
  bench: string[]
  /** Maps a bench key to its block type when the keys are node ids. Identity when omitted. */
  typeOf?: (key: string) => string
  emptySlots: { rowId: string; ri: number; ci: number }[]
  openMenu: string | null
  onToggleMenu: (id: string) => void
  onDragStart: (id: string) => void
  onDragEnd: () => void
  onPlace: (id: string, t: { rowId: string; ci: number }) => void
}) {
  const [open, setOpen] = useState(true)
  return (
    <div className="rounded-card border border-border bg-surface-elevated/40 p-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-1 py-0.5 text-left"
      >
        <span className="flex items-center gap-1.5 text-meta font-semibold text-text">
          {open ? <ChevronDown className="h-3.5 w-3.5" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden />}
          Blocks (not shown)
          <span className="rounded-pill bg-surface px-1.5 py-0.5 text-3xs font-semibold text-muted">{bench.length}</span>
        </span>
      </button>
      {open && (
        <div className="mt-1.5">
          {bench.length === 0 ? (
            <p className="px-1 py-1 text-2xs text-muted">Every block is on your page.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {bench.map((id) => (
                <div key={id} className="relative">
                  <div className="flex items-center gap-1 rounded-pill border border-border bg-surface px-2 py-1">
                    <button
                      type="button"
                      draggable
                      onDragStart={() => onDragStart(id)}
                      onDragEnd={onDragEnd}
                      aria-label={`Drag ${label(typeOf ? typeOf(id) : id)} onto an empty slot`}
                      className="cursor-grab text-subtle hover:text-text"
                    >
                      <GripVertical className="h-3.5 w-3.5" aria-hidden />
                    </button>
                    <span className="text-2xs font-semibold text-text">{label(typeOf ? typeOf(id) : id)}</span>
                    <button
                      type="button"
                      aria-label={`Place ${label(typeOf ? typeOf(id) : id)}`}
                      aria-expanded={openMenu === `bench:${id}`}
                      onClick={() => onToggleMenu(id)}
                      className="text-subtle hover:text-text"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </div>
                  {openMenu === `bench:${id}` && (
                    <Menu>
                      <p className={capsLabel('px-2.5 pt-1.5 text-3xs font-semibold text-muted')}>Place in</p>
                      {emptySlots.length === 0 ? (
                        <p className="px-2.5 py-1.5 text-2xs text-muted">No empty slots. Add a row or widen one.</p>
                      ) : (
                        emptySlots.map((t) => (
                          <MenuItem key={`${t.rowId}-${t.ci}`} onClick={() => onPlace(id, t)}>
                            <MoveRight className="h-3.5 w-3.5" aria-hidden /> Row {t.ri + 1}, column {t.ci + 1}
                          </MenuItem>
                        ))
                      )}
                    </Menu>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Small primitives ──
export function Menu({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute right-0 z-20 mt-1 min-w-44 rounded-card border border-border bg-surface p-1 lift-3">
      {children}
    </div>
  )
}
export function MenuItem({ children, onClick, danger = false }: { children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-2 rounded-control px-2.5 py-1.5 text-left text-meta font-medium transition-colors ${
        danger ? 'text-danger hover:bg-danger-bg' : 'text-text hover:bg-surface-elevated'
      }`}
    >
      {children}
    </button>
  )
}

// ── The row layout picker (ADR-542 item 5) ──
type RowLayoutChoice = 'full' | 'even' | 'lead'
/** The three row layouts, each with a tiny visual diagram: Full (one column), 50 / 50 (two even), and
 *  Main / Side (a wide lead column + a rail). Full always returns a split row to a single column. */
export function RowLayoutPicker({
  index,
  columns,
  ratio,
  onChoose,
}: {
  index: number
  columns: number
  ratio: string | undefined
  onChoose: (choice: RowLayoutChoice) => void
}) {
  // Which layout is active. A 2-column row with a wider column (lead, or the legacy trail) reads as
  // Main / Side; an even / unset 2-column row is 50 / 50; anything else is Full.
  const active: RowLayoutChoice =
    columns >= 2 ? (ratio === 'lead' || ratio === 'trail' ? 'lead' : 'even') : 'full'
  const options: { choice: RowLayoutChoice; label: string; bars: string[] }[] = [
    { choice: 'full', label: 'Full width', bars: ['flex-1'] },
    { choice: 'even', label: '50 / 50', bars: ['flex-1', 'flex-1'] },
    { choice: 'lead', label: 'Main and side', bars: ['flex-[2]', 'flex-1'] },
  ]
  return (
    <SegmentedControl
      size="xs"
      label={`Layout for row ${index + 1}`}
      value={active}
      onChange={onChoose}
      segments={options.map(({ choice, label, bars }) => ({
        value: choice,
        ariaLabel: label,
        title: label,
        className: 'w-8',
        // The sketch takes the segment's own text colour when chosen, so it reads on whatever fill the kit paints.
        label: (
          <span className="flex w-full gap-0.5" aria-hidden>
            {bars.map((b, i) => (
              <span key={i} className={`h-3 rounded-[1px] ${b} ${active === choice ? 'bg-current' : 'bg-border-strong'}`} />
            ))}
          </span>
        ),
      }))}
    />
  )
}

/** A schematic wireframe of a starter layout: each row a strip, split into its column count. */
function StarterThumb({ rows }: { rows: readonly RowDef[] }) {
  return (
    <div className="flex flex-col gap-0.5" aria-hidden>
      {rows.map((row) => (
        <div key={row.id} className="flex gap-0.5">
          {Array.from({ length: row.columns }).map((_, i) => (
            <div key={i} className="h-2 flex-1 rounded-sm bg-primary/30" />
          ))}
        </div>
      ))}
    </div>
  )
}
