'use client'

import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { LONG_PRESS_MS, edgeScrollSpeed, edgeScrollStep, longPressStep } from '@/lib/builder/gesture'
import { canDropLayer, isTouchPress, readLayerDrop, type LayerDropTarget } from '@/lib/sites/editor/layer-touch'

type Options = {
  /** The landing place under the finger, by its drop key, or null to clear the marker. `drag` says which
   *  block is held and the place's own target, for a list that refuses some places (a full column). */
  onOver: (key: string | null, drag?: { id: string; target: LayerDropTarget }) => void
  /** The finger lifted over a landing place the block may take. */
  onDrop: (id: string, target: LayerDropTarget, key: string) => void
}

/** The element that scrolls the page itself. */
const pageScroller = (doc: Document): Element => doc.scrollingElement ?? doc.documentElement

/** What scrolls a list of blocks: the nearest box around it that scrolls up and down, else the page. */
function scrollHostOf(list: Element): Element {
  const doc = list.ownerDocument
  for (let node: Element | null = list; node && node !== doc.body && node !== doc.documentElement; node = node.parentElement) {
    const flow = doc.defaultView?.getComputedStyle(node).overflowY
    if ((flow === 'auto' || flow === 'scroll') && node.scrollHeight > node.clientHeight) return node
  }
  return pageScroller(doc)
}

/** The part of the screen that host shows, top and bottom in viewport px. */
function scrollBoxOf(host: Element): { top: number; bottom: number } {
  const height = host.ownerDocument.defaultView?.innerHeight ?? 0
  if (host === pageScroller(host.ownerDocument)) return { top: 0, bottom: height }
  const box = host.getBoundingClientRect()
  return { top: Math.max(0, box.top), bottom: Math.min(height, box.bottom) }
}

/** Long press then drag for a list of blocks, wired once on the list around the rows (PROG-E6): the website
 *  builder's Layers tree and the Space page builder's rail share it, so the gesture cannot drift. The press
 *  starts on a row (`data-layer-id`); a move past the slop before it arms is a scroll and lets go. Once armed,
 *  the page stops scrolling, the row under the finger lights, and lifting drops there. A held block near the
 *  top or bottom edge of what scrolls the list (a panel, else the page) scrolls it (PROG-E6I), at the speed
 *  `edgeScrollSpeed` gives, so a place far up or down the list can be reached without letting go. */
export function useLayerTouchDrag({ onOver, onDrop }: Options) {
  const latest = useRef({ onOver, onDrop })
  useEffect(() => { latest.current = { onOver, onDrop } })
  const press = useRef(longPressStep({ phase: 'idle' }, { type: 'up' }))
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pressed = useRef<string | null>(null)
  const over = useRef<{ key: string; target: LayerDropTarget } | null>(null)
  const swallowClick = useRef(false)
  const [dragging, setDragging] = useState<string | null>(null)
  // Auto scroll: where the finger last was, what scrolls, and the frame that is waiting. A finger held still
  // in the edge zone sends no moves, so the scroll runs on frames and looks up the place under it each time.
  const glide = useRef<{ frame: number | null; x: number; y: number; host: Element | null; at: number | null }>({ frame: null, x: 0, y: 0, host: null, at: null })

  const stopGlide = () => {
    if (glide.current.frame !== null) cancelAnimationFrame(glide.current.frame)
    glide.current = { frame: null, x: 0, y: 0, host: null, at: null }
  }
  const clear = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; stopGlide() }
  /** Light the landing place under the finger (or none), for the block that is held. */
  const lookUnder = (doc: Document, x: number, y: number) => {
    if (!pressed.current) return
    const drop = readLayerDrop(doc.elementFromPoint?.(x, y) ?? null)
    over.current = drop && canDropLayer(pressed.current, drop) ? drop : null
    latest.current.onOver(over.current?.key ?? null, over.current ? { id: pressed.current, target: over.current.target } : undefined)
  }
  const glideFrame = (now: number) => {
    const state = glide.current
    state.frame = null
    const host = state.host
    if (!host || !pressed.current || press.current.phase !== 'armed') return
    const box = scrollBoxOf(host)
    const step = edgeScrollStep(edgeScrollSpeed(state.y, box.top, box.bottom), state.at === null ? 16 : now - state.at)
    state.at = now
    if (!step) { state.at = null; return }
    const before = host.scrollTop
    host.scrollTop = before + step
    // At the end of the list there is nothing left to scroll: wait for the finger to move again.
    if (host.scrollTop === before) { state.at = null; return }
    lookUnder(host.ownerDocument, state.x, state.y)
    state.frame = requestAnimationFrame(glideFrame)
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- clear reads refs only; this is the unmount tidy
  useEffect(() => clear, [])
  // Once armed the drag owns the finger: a touchmove the browser would scroll with is refused.
  useEffect(() => {
    if (!dragging) return
    const hold = (event: TouchEvent) => { if (event.cancelable) event.preventDefault() }
    document.addEventListener('touchmove', hold, { passive: false })
    return () => document.removeEventListener('touchmove', hold)
  }, [dragging])

  const reset = () => {
    clear()
    press.current = longPressStep(press.current, { type: 'up' })
    pressed.current = null
    over.current = null
    setDragging(null)
    latest.current.onOver(null)
  }
  // Escape lets go with nothing moved (a pen, or a tablet with a keyboard). The lift that follows is not a
  // drop, and the click after it is not a pick.
  useEffect(() => {
    if (!dragging) return
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      reset()
      swallowClick.current = true
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset reads refs and stable setters only
  }, [dragging])

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    swallowClick.current = false
    if (!isTouchPress(event.pointerType)) return
    const id = (event.target as HTMLElement).closest<HTMLElement>('[data-layer-id]')?.dataset.layerId
    if (!id) return
    clear()
    pressed.current = id
    press.current = longPressStep(press.current, { type: 'down', x: event.clientX, y: event.clientY, at: event.timeStamp })
    const armAt = event.timeStamp + LONG_PRESS_MS
    timer.current = setTimeout(() => {
      press.current = longPressStep(press.current, { type: 'tick', at: armAt })
      if (press.current.phase === 'armed' && pressed.current) setDragging(pressed.current)
    }, LONG_PRESS_MS)
  }
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (!pressed.current) return
    press.current = longPressStep(press.current, { type: 'move', x: event.clientX, y: event.clientY, at: event.timeStamp })
    if (press.current.phase === 'cancelled') { reset(); return }
    if (press.current.phase !== 'armed') return
    if (!dragging) setDragging(pressed.current)
    lookUnder(event.currentTarget.ownerDocument, event.clientX, event.clientY)
    const state = glide.current
    state.x = event.clientX
    state.y = event.clientY
    state.host ??= scrollHostOf(event.currentTarget)
    if (state.frame === null) state.frame = requestAnimationFrame(glideFrame)
  }
  const onPointerUp = () => {
    const id = pressed.current, drop = over.current, armed = press.current.phase === 'armed'
    reset()
    if (!id || !armed) return
    swallowClick.current = true
    if (drop) latest.current.onDrop(id, drop.target, drop.key)
  }
  // The click that follows a drag is not a pick; the long press menu is not wanted on a row.
  const onClickCapture = (event: MouseEvent<HTMLElement>) => {
    if (!swallowClick.current) return
    swallowClick.current = false
    event.preventDefault(); event.stopPropagation()
  }
  const onContextMenu = (event: MouseEvent<HTMLElement>) => { if (pressed.current) event.preventDefault() }

  return {
    dragging,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: reset, onClickCapture, onContextMenu, style: { touchAction: dragging ? 'none' : 'pan-y' } as const },
  }
}
