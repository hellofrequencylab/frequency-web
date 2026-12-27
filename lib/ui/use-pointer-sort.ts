'use client'

import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'

// MOVE A ROW BY TOUCH, PEN OR MOUSE (EMAIL-162, plan 4.2). HTML5 drag never fires on iPhone, so a list sorted
// with it cannot be reordered on a phone. This uses pointer events, which every browser sends for a finger, a
// pen and a mouse: press the handle, move past a few pixels, and the row under the pointer becomes the target;
// let go and onMove(source, target) runs. Rows mark themselves with data-sort-id. Keyboard moves stay with the
// caller (arrow keys and the up and down buttons), so this never replaces them.

const START_PX = 6

export function usePointerSort(onMove: (sourceId: string, targetId: string) => void) {
  const [dragId, setDragId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)
  const press = useRef<{ id: string; y: number; moving: boolean } | null>(null)
  const over = useRef<string | null>(null)

  const reset = () => {
    press.current = null
    over.current = null
    setDragId(null)
    setOverId(null)
  }

  const handleProps = (id: string) => ({
    'data-sort-handle': id,
    style: { touchAction: 'none' as const },
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0) return
      press.current = { id, y: e.clientY, moving: false }
      // Keep the moves coming to the handle while the finger leaves it. Some browsers refuse an unknown pointer.
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId)
      } catch {}
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const p = press.current
      if (!p || p.id !== id) return
      if (!p.moving) {
        if (Math.abs(e.clientY - p.y) < START_PX) return
        p.moving = true
        setDragId(id)
      }
      const hit = document.elementFromPoint?.(e.clientX, e.clientY)?.closest('[data-sort-id]')
      const target = hit?.getAttribute('data-sort-id') ?? null
      if (target !== over.current) {
        over.current = target
        setOverId(target)
      }
    },
    onPointerUp: () => {
      const p = press.current
      const target = over.current
      reset()
      if (p?.moving && target && target !== p.id) onMove(p.id, target)
    },
    onPointerCancel: reset,
  })

  return { dragId, overId, handleProps }
}
