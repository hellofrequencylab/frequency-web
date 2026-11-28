'use client'

import { useState, type DragEvent } from 'react'

// DRAG A DEAL BETWEEN STAGES (SCAN-1390). One small hook shared by the Console board and a Space's
// own board, so the two behave the same. Native HTML drag and drop, no library: a card is the drag
// source, a stage column is the drop target. Touch screens and keyboards do not fire these events,
// so both boards KEEP their one-tap move buttons; this is the faster path for a mouse, not the only one.

export function useDragDeal(onMove: (dealId: string, stageId: string) => void) {
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)

  function reset() {
    setDragging(null)
    setOver(null)
  }

  return {
    /** The deal being dragged, for dimming its card. */
    dragging,
    /** The stage under the pointer, for lighting its column. */
    over,
    /** Spread on a card. `fromStageId` lets a drop on the card's own column be ignored. */
    cardProps(dealId: string, enabled = true) {
      return {
        draggable: enabled,
        onDragStart(e: DragEvent) {
          e.dataTransfer.setData('text/plain', dealId)
          e.dataTransfer.effectAllowed = 'move'
          setDragging(dealId)
        },
        onDragEnd: reset,
      }
    },
    /** Spread on a stage column. `holds` says whether the dragged deal already sits in this stage. */
    columnProps(stageId: string, holds: (dealId: string) => boolean) {
      return {
        onDragOver(e: DragEvent) {
          if (!dragging) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          if (over !== stageId) setOver(stageId)
        },
        onDragLeave(e: DragEvent) {
          // Leaving for a child of the same column is not leaving.
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
          if (over === stageId) setOver(null)
        },
        onDrop(e: DragEvent) {
          e.preventDefault()
          const dealId = e.dataTransfer.getData('text/plain') || dragging
          reset()
          if (dealId && !holds(dealId)) onMove(dealId, stageId)
        },
      }
    },
  }
}
