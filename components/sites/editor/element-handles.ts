// Move and resize handles for named elements (data-el) inside a selected section of the website editor canvas.
//
// Every element a block names becomes a grid item of its layout root (data-el-root) once the author moves one: the root
// opens into the same 12-column grid the public sheet draws (lib/sites/element-layout.ts), groups between the root and the
// element open with display: contents, and each element takes a column, span, row and row span. A drag previews with inline
// styles and only writes on drop; Escape or a lost pointer restores the page untouched. Arrow keys on a handle move by one
// column or row, and resize by one column or eight pixels. Editor only: never imported by a public route.

import { dragElementPlacement, measureElementPlacements, placeElementWithoutOverlap } from '@/lib/sites/editor/layout'
import { ELEMENT_GRID_COLUMN_GAP, ELEMENT_GRID_ROW_GAP, isElementName, type ElementAlign, type ElementPlacement } from '@/lib/sites/element-layout'

type Placements = Record<string, ElementPlacement>

/** The named elements a layout root places: every [data-el] whose ancestors up to the root are only groups. */
export function namedLayoutElements(layoutRoot: HTMLElement): HTMLElement[] {
  return Array.from(layoutRoot.querySelectorAll<HTMLElement>('[data-el]')).filter((node) => {
    if (!isElementName(node.dataset.el ?? '')) return false
    let parent = node.parentElement
    while (parent && parent !== layoutRoot) {
      if (!parent.hasAttribute('data-el-group') || parent.hasAttribute('data-el')) return false
      parent = parent.parentElement
    }
    return parent === layoutRoot
  })
}

/** The groups between a root and its named elements, which open while the grid is live. */
function openGroups(layoutRoot: HTMLElement): HTMLElement[] {
  return Array.from(layoutRoot.querySelectorAll<HTMLElement>('[data-el-group]')).filter((node) => {
    const owner = node.parentElement?.closest('[data-el]')
    return !owner || !layoutRoot.contains(owner)
  })
}

export interface ElementHandleOptions {
  section: HTMLElement
  layoutRoot: HTMLElement
  placements: Placements
  /** A readable name for an element, from the block's field labels. */
  label: (name: string) => string
  /** Where the rows sit in a root taller than its content, once stored; read from the drawing until then. */
  align?: ElementAlign
  /** Writes the section's placements for the current device, with where the rows sit. */
  onPlace: (placements: Placements, align: ElementAlign) => void
  /** Focus survives the re-render a write causes: the key of the handle to refocus, read and cleared by the caller. */
  focusKey: { current: string | null }
  sectionId: string
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Attaches handles to every named element of one layout root. Returns the cleanup. */
export function attachElementHandles({ section, layoutRoot, placements, align: storedAlign, label, onPlace: write, focusKey, sectionId }: ElementHandleOptions): () => void {
  const doc = layoutRoot.ownerDocument
  const view = doc.defaultView
  const elements = namedLayoutElements(layoutRoot)
  if (!view || elements.length === 0) return () => {}
  const cleanup: (() => void)[] = []
  const originalPosition = layoutRoot.style.position
  if (view.getComputedStyle(layoutRoot).position === 'static') layoutRoot.style.position = 'relative'
  cleanup.push(() => { layoutRoot.style.position = originalPosition })
  const groups = openGroups(layoutRoot)
  const rootStyle = { display: layoutRoot.style.display, columns: layoutRoot.style.gridTemplateColumns, columnGap: layoutRoot.style.columnGap, rowGap: layoutRoot.style.rowGap, alignItems: layoutRoot.style.alignItems, alignContent: layoutRoot.style.alignContent }
  // Where the content sits in a root taller than it (LIVE-2623): a full-screen hero draws its copy at the bottom, and opening the
  // grid must not lift it to the top. Read once, from the drawing before any move, unless the section already stored it.
  const measureAlign = (): ElementAlign => {
    const style = view.getComputedStyle(layoutRoot), rect = layoutRoot.getBoundingClientRect()
    const top = rect.top + (parseFloat(style.paddingTop) || 0), bottom = rect.bottom - (parseFloat(style.paddingBottom) || 0)
    const boxes = elements.map((node) => node.getBoundingClientRect()).filter((r) => r.width > 0 || r.height > 0)
    if (!boxes.length) return 'start'
    const above = Math.min(...boxes.map((r) => r.top)) - top, below = bottom - Math.max(...boxes.map((r) => r.bottom))
    if (Math.max(above, below) < 24) return 'start'
    if (above > below * 2) return 'end'
    if (below > above * 2) return 'start'
    return 'center'
  }
  const align: ElementAlign = storedAlign ?? measureAlign()
  /** The open space above the content, which a lift may use up (LIVE-2625). */
  const measureRoom = () => {
    const style = view.getComputedStyle(layoutRoot), rect = layoutRoot.getBoundingClientRect()
    const tops = elements.map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0 || r.height > 0).map((r) => r.top)
    return tops.length ? Math.max(0, Math.min(...tops) - rect.top - (parseFloat(style.paddingTop) || 0)) : 0
  }
  const onPlace = (next: Placements) => write(next, align)
  const groupStyles = groups.map((node) => ({ node, display: node.style.display }))
  const itemStyles = elements.map((node) => ({ node, column: node.style.gridColumn, row: node.style.gridRow, margin: node.style.marginBottom }))
  const allControls: HTMLElement[] = []

  /** Opens the grid with inline styles so a drag previews exactly what the public sheet will draw. */
  const openGrid = () => {
    layoutRoot.style.display = 'grid'; layoutRoot.style.gridTemplateColumns = 'repeat(12,minmax(0,1fr))'
    layoutRoot.style.columnGap = ELEMENT_GRID_COLUMN_GAP; layoutRoot.style.rowGap = ELEMENT_GRID_ROW_GAP; layoutRoot.style.alignItems = 'start'; layoutRoot.style.alignContent = align
    for (const node of groups) node.style.display = 'contents'
  }
  const restore = () => {
    layoutRoot.style.display = rootStyle.display; layoutRoot.style.gridTemplateColumns = rootStyle.columns; layoutRoot.style.columnGap = rootStyle.columnGap; layoutRoot.style.rowGap = rootStyle.rowGap; layoutRoot.style.alignItems = rootStyle.alignItems; layoutRoot.style.alignContent = rootStyle.alignContent
    for (const { node, display } of groupStyles) node.style.display = display
    for (const { node, column, row, margin } of itemStyles) { node.style.gridColumn = column; node.style.gridRow = row; node.style.marginBottom = margin }
  }
  const grid = () => {
    const rect = layoutRoot.getBoundingClientRect()
    const style = view.getComputedStyle(layoutRoot)
    const padLeft = parseFloat(style.paddingLeft) || 0, padRight = parseFloat(style.paddingRight) || 0, padTop = parseFloat(style.paddingTop) || 0
    const gap = parseFloat(style.columnGap) || 0
    const width = Math.max(1, rect.width - padLeft - padRight)
    return { left: rect.left + padLeft, top: rect.top + padTop, gap, unit: Math.max(1, (width + gap) / 12) }
  }
  /** Every element's placement: what is stored, else where it is drawn now. */
  const baseline = (): Placements => {
    const { left, top, gap, unit } = grid()
    const measured = measureElementPlacements(elements.map((node) => { const r = node.getBoundingClientRect(); return { key: node.dataset.el!, left: r.left - left, top: r.top - top, width: r.width, height: r.height } }), unit, gap)
    const result: Placements = {}
    for (const node of elements) { const key = node.dataset.el!; result[key] = placements[key] ?? measured[key] }
    return result
  }
  const paint = (resolved: Placements) => {
    for (const node of elements) {
      const p = resolved[node.dataset.el!]
      if (!p) continue
      node.style.gridColumn = `${p.column} / span ${p.span}`
      node.style.gridRow = p.rowSpan && p.rowSpan > 1 ? `${p.row} / span ${p.rowSpan}` : String(p.row)
      node.style.marginBottom = p.lift ? `${p.lift}px` : ''
    }
  }
  /**
   * Free vertical room (LIVE-2625). In a section that draws its content at the bottom, the top row has open space above it that no
   * row can reach, so pulling the top element up keeps space under it instead (and pulling it back down gives that space back
   * before it changes rows). Elsewhere the drag snaps to rows as before.
   */
  const lifted = (initial: ElementPlacement, next: ElementPlacement, base: Placements, dy: number, room: number): ElementPlacement => {
    if (align !== 'end') return next
    const top = Math.min(...Object.values(base).map((p) => p.row))
    const had = initial.lift ?? 0
    const keep = (p: ElementPlacement, lift: number): ElementPlacement => {
      const result: ElementPlacement = { ...p }
      delete result.lift
      return lift > 0 ? { ...result, lift: Math.round(lift) } : result
    }
    if (initial.row === top && dy < 0) return keep({ ...initial, column: next.column, span: next.span }, Math.min(had + room, had - dy))
    if (had > 0 && dy > 0) return dy < had ? keep({ ...initial, column: next.column, span: next.span }, had - dy) : keep(next, 0)
    return next
  }
  /**
   * Shared space between rows (LIVE-2626). Once the heading is lifted, the space under it belongs to the gap between it and the next
   * row, so pulling that next line up takes space from the gap and keeps it under the line instead: the line rises, the heading and
   * everything below stay put. Pulling a lifted line back down gives the space back to the gap above it. A pull past the gap, or a
   * row with no gap above it, moves by rows as before. Only in a section that draws its content at the bottom.
   */
  const shareGap = (base: Placements, key: string, next: ElementPlacement, dy: number): Placements | null => {
    if (align !== 'end' || dy === 0) return null
    const initial = base[key]
    const end = (p: ElementPlacement) => p.row + (p.rowSpan ?? 1) - 1
    const ends = Object.entries(base).filter(([k, p]) => k !== key && end(p) < initial.row).map(([, p]) => end(p))
    if (!ends.length) return null
    const aboveRow = Math.max(...ends)
    const above = Object.keys(base).filter((k) => k !== key && end(base[k]) === aboveRow)
    const withLift = (p: ElementPlacement, lift: number): ElementPlacement => {
      const result: ElementPlacement = { ...p }
      delete result.lift
      return lift > 0 ? { ...result, lift: Math.round(lift) } : result
    }
    const stay = { ...initial, column: next.column, span: next.span }
    const had = initial.lift ?? 0
    const gap = Math.max(0, ...above.map((k) => base[k].lift ?? 0))
    const result: Placements = { ...base }
    if (dy < 0 && gap > 0 && -dy <= gap + 24) {
      const d = Math.min(-dy, gap)
      result[key] = withLift(stay, had + d)
      for (const k of above) result[k] = withLift(base[k], Math.max(0, (base[k].lift ?? 0) - d))
      return result
    }
    if (dy > 0 && had > 0 && dy < had) {
      result[key] = withLift(stay, had - dy)
      for (const k of above) result[k] = withLift(base[k], (base[k].lift ?? 0) + dy)
      return result
    }
    return null
  }
  const frame = (controls: HTMLElement, node: HTMLElement) => {
    const r = node.getBoundingClientRect(), root = layoutRoot.getBoundingClientRect()
    controls.style.left = `${r.left - root.left - layoutRoot.clientLeft}px`; controls.style.top = `${r.top - root.top - layoutRoot.clientTop}px`
    controls.style.width = `${r.width}px`; controls.style.height = `${r.height}px`
  }
  const rowStep = (resolved: Placements) => {
    const rows = Math.max(1, ...Object.values(resolved).map((p) => p.row + (p.rowSpan ?? 1) - 1))
    return Math.max(32, layoutRoot.getBoundingClientRect().height / rows)
  }

  for (const node of elements) {
    const key = node.dataset.el!
    const name = label(key)
    const controls = doc.createElement('div')
    controls.className = 'we-layout-handles'
    controls.dataset.active = 'false'
    controls.dataset.element = key
    controls.style.inset = 'auto'
    frame(controls, node)
    layoutRoot.appendChild(controls)
    allControls.push(controls)
    cleanup.push(() => controls.remove())
    node.dataset.layoutElement = 'true'
    cleanup.push(() => { delete node.dataset.layoutElement })
    const activate = () => { for (const other of section.querySelectorAll<HTMLElement>('.we-layout-handles')) other.dataset.active = String(other === controls) }
    node.addEventListener('click', activate)
    cleanup.push(() => node.removeEventListener('click', activate))
    // The handles sit beside the element, not inside it, so hovering the element reveals them by attribute.
    const enter = () => { controls.dataset.hover = 'true' }, leave = () => { delete controls.dataset.hover }
    node.addEventListener('pointerenter', enter); node.addEventListener('pointerleave', leave)
    cleanup.push(() => { node.removeEventListener('pointerenter', enter); node.removeEventListener('pointerleave', leave) })
    // A button or card is often a link, and a link or picture pressed and pulled starts the browser's own drag (the URL
    // or image follows the pointer) and cancels the element drag (LIVE-3117). Text being typed in keeps its own drag.
    const nativeDrag = (event: DragEvent) => { if (!(event.target as HTMLElement | null)?.closest?.('[contenteditable=true]')) event.preventDefault() }
    node.addEventListener('dragstart', nativeDrag)
    cleanup.push(() => node.removeEventListener('dragstart', nativeDrag))

    for (const resize of [false, true]) {
      const button = doc.createElement('button')
      button.type = 'button'
      button.className = resize ? 'we-resize-handle' : 'we-move-handle'
      button.setAttribute('aria-label', resize ? `Resize ${name}` : `Move ${name}`)
      button.title = resize ? 'Resize: arrow keys change width or height' : 'Move: arrow keys move by a column or a row'
      button.textContent = resize ? '↘' : '⠿'
      const focusId = `${sectionId}:@${key}:${resize}`
      cleanup.push(() => { if (doc.activeElement === button) focusKey.current = focusId })

      const keyboard = (event: KeyboardEvent) => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
        event.preventDefault(); event.stopPropagation(); activate()
        const base = baseline()
        const initial = base[key]
        const { unit } = grid()
        const step = rowStep(base)
        const dx = event.key === 'ArrowLeft' ? -unit : event.key === 'ArrowRight' ? unit : 0
        const dy = (event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0) * (resize ? 8 : step)
        let next = dragElementPlacement(initial, dx, dy, unit, step, resize, initial.height ?? node.getBoundingClientRect().height)
        if (!resize) next = lifted(initial, next, base, dy, measureRoom())
        const shared = resize ? null : shareGap(base, key, next, dy)
        if (shared) onPlace(shared)
        else if (!sameJson(next, initial)) onPlace(placeElementWithoutOverlap(base, key, next))
      }
      button.addEventListener('keydown', keyboard)
      cleanup.push(() => button.removeEventListener('keydown', keyboard))

      const down = (event: PointerEvent) => {
        const target = event.target as HTMLElement
        if (event.button !== 0 || event.isPrimary === false) return
        if (event.currentTarget === node) {
          // Text being typed in keeps the pointer for selecting words.
          if (resize || target.closest('[contenteditable=true]')) return
          // Text grabbed by its body (LIVE-2616): a press that stays put is still a click (select, double-click to edit),
          // so the drag only starts once the pointer travels; media drags at once, as before.
          if (!target.closest('img,video,picture')) {
            const pending = (e: PointerEvent) => {
              if (e.pointerId !== event.pointerId || Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) < 4) return
              settle()
              doc.getSelection()?.removeAllRanges()
              // The click that follows the drop must not select the text the author just let go of.
              const swallow = (c: MouseEvent) => { c.preventDefault(); c.stopPropagation() }
              doc.addEventListener('click', swallow, { capture: true, once: true })
              doc.addEventListener('pointerup', () => view.setTimeout(() => doc.removeEventListener('click', swallow, { capture: true }), 0), { once: true })
              begin(event)
            }
            const settle = () => { doc.removeEventListener('pointermove', pending); doc.removeEventListener('pointerup', settle); doc.removeEventListener('pointercancel', settle) }
            doc.addEventListener('pointermove', pending); doc.addEventListener('pointerup', settle); doc.addEventListener('pointercancel', settle)
            cleanup.push(settle)
            return
          }
        }
        begin(event)
      }
      const begin = (event: PointerEvent) => {
        activate()
        event.preventDefault(); event.stopPropagation()
        button.focus({ preventScroll: true })
        try { button.setPointerCapture(event.pointerId) } catch { /* a synthetic pointer has no capture */ }
        const base = baseline()
        openGrid(); paint(base)
        const { unit } = grid()
        const step = rowStep(base)
        const initial = base[key]
        const initialHeight = node.getBoundingClientRect().height
        const room = measureRoom()
        let next = initial, resolved = base, changed = false
        const move = (e: PointerEvent) => {
          if (e.pointerId !== event.pointerId) return
          if (!changed && Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) < 4) return
          changed = true
          section.dataset.manipulating = 'true'; layoutRoot.dataset.manipulating = 'true'
          doc.getSelection()?.removeAllRanges()
          next = dragElementPlacement(initial, e.clientX - event.clientX, e.clientY - event.clientY, unit, step, resize, initial.height ?? initialHeight)
          if (!resize) next = lifted(initial, next, base, e.clientY - event.clientY, room)
          const shared = resize ? null : shareGap(base, key, next, e.clientY - event.clientY)
          if (shared) next = shared[key]
          resolved = shared ?? placeElementWithoutOverlap(base, key, next)
          paint(resolved)
          if (typeof resolved[key].height === 'number') node.style.minHeight = `${resolved[key].height}px`
          for (const c of allControls) { const owner = elements.find((el) => el.dataset.el === c.dataset.element); if (owner) frame(c, owner) }
        }
        const minHeight = node.style.minHeight
        const stop = () => {
          doc.removeEventListener('pointermove', move); doc.removeEventListener('pointerup', end); doc.removeEventListener('pointercancel', cancel); doc.removeEventListener('keydown', escape, true)
          button.removeEventListener('lostpointercapture', cancel)
          try { if (button.hasPointerCapture?.(event.pointerId)) button.releasePointerCapture(event.pointerId) } catch { /* already released */ }
        }
        const cancel = (e?: PointerEvent) => {
          if (e && e.pointerId !== event.pointerId) return
          stop(); delete section.dataset.manipulating; delete layoutRoot.dataset.manipulating
          restore(); node.style.minHeight = minHeight
          for (const c of allControls) { const owner = elements.find((el) => el.dataset.el === c.dataset.element); if (owner) frame(c, owner) }
        }
        const end = (e: PointerEvent) => { if (e.pointerId !== event.pointerId) return; cancel(); if (changed && !sameJson(next, initial)) onPlace(resolved) }
        const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel() } }
        doc.addEventListener('keydown', escape, true); button.addEventListener('lostpointercapture', cancel)
        doc.addEventListener('pointermove', move); doc.addEventListener('pointerup', end); doc.addEventListener('pointercancel', cancel)
        cleanup.push(cancel)
      }
      button.addEventListener('pointerdown', down)
      if (!resize) node.addEventListener('pointerdown', down)
      cleanup.push(() => { button.removeEventListener('pointerdown', down); if (!resize) node.removeEventListener('pointerdown', down) })
      controls.appendChild(button)
      if (focusKey.current === focusId) { queueMicrotask(() => { if (button.isConnected) button.focus({ preventScroll: true }) }); focusKey.current = null }
    }
  }
  return () => { for (const fn of cleanup.reverse()) fn(); restore() }
}
