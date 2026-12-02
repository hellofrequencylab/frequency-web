'use client'

import { useEffect, useRef } from 'react'

// DRAG A SIDE DRAWER WIDER OR NARROWER (owner 2026-12-02: "make the drawer draggable to make larger /
// smaller"). A grab bar on the drawer's left edge. Dragging sets `--drawer-w` on the drawer panel (the
// nearest [role=dialog]), which the panel reads as its max width at sm and up; on a phone the drawer stays
// full screen and the bar is hidden. The width is kept per person in this browser (localStorage, under
// `storageKey`) and comes back the next time any drawer with that key opens. Double-click or Enter resets;
// arrow keys nudge it 32px.

const MIN_WIDTH = 360
const EDGE_GAP = 48

function clampWidth(n: number): number {
  const max = Math.max(MIN_WIDTH, (typeof window === 'undefined' ? 1440 : window.innerWidth) - EDGE_GAP)
  return Math.round(Math.min(Math.max(n, MIN_WIDTH), max))
}

function readStored(key: string): number | null {
  try {
    const n = parseInt(window.localStorage.getItem(key) ?? '', 10)
    return Number.isFinite(n) ? clampWidth(n) : null
  } catch {
    return null
  }
}

function store(key: string, width: number | null): void {
  try {
    if (width === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, String(width))
  } catch {
    // Best effort: a private window keeps the width for this drawer only.
  }
}

function apply(panel: HTMLElement | null, width: number | null): void {
  if (!panel) return
  if (width === null) panel.style.removeProperty('--drawer-w')
  else panel.style.setProperty('--drawer-w', `${width}px`)
}

export function DrawerResizeHandle({ storageKey, label = 'Resize this drawer' }: { storageKey: string; label?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ startX: number; startWidth: number } | null>(null)
  const panel = () => ref.current?.closest<HTMLElement>('[role="dialog"]') ?? null

  useEffect(() => {
    apply(panel(), readStored(storageKey))
  }, [storageKey])

  const nowWidth = () => panel()?.getBoundingClientRect().width ?? MIN_WIDTH

  return (
    <div
      ref={ref}
      role="separator"
      aria-orientation="vertical"
      aria-label={`${label}. Arrow keys resize; Enter resets. Drag to resize, double-click to reset.`}
      tabIndex={0}
      title="Drag to resize. Double-click to reset."
      data-drawer-resize
      className="group absolute inset-y-0 left-0 z-10 hidden w-3 -translate-x-1/2 cursor-col-resize touch-none items-center justify-center focus-visible:outline-none sm:flex"
      onDoubleClick={() => {
        store(storageKey, null)
        apply(panel(), null)
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          const next = clampWidth(nowWidth() + (e.key === 'ArrowLeft' ? 32 : -32))
          apply(panel(), next)
          store(storageKey, next)
        } else if (e.key === 'Enter' || e.key === 'Home') {
          e.preventDefault()
          store(storageKey, null)
          apply(panel(), null)
        }
      }}
      onPointerDown={(e) => {
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { startX: e.clientX, startWidth: nowWidth() }
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return
        // The drawer is pinned right, so dragging its left edge left makes it wider.
        apply(panel(), clampWidth(d.startWidth + (d.startX - e.clientX)))
      }}
      onPointerUp={(e) => {
        if (!drag.current) return
        drag.current = null
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
        store(storageKey, clampWidth(nowWidth()))
      }}
    >
      <span aria-hidden className="h-12 w-1 rounded-pill bg-border transition-colors group-hover:bg-border-strong group-focus-visible:bg-primary" />
    </div>
  )
}
