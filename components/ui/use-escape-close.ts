'use client'

import { useEffect, useRef, type RefObject } from 'react'

// Escape for a small menu or panel that hangs off a button. It closes only that panel: the key is taken on the
// way down, so a menu opened inside a Dialog never closes the Dialog with it. Focus goes back to the button.
export function useEscapeClose(open: boolean, onClose: () => void, triggerRef?: RefObject<HTMLElement | null>) {
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])
  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      closeRef.current()
      triggerRef?.current?.focus()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [open, triggerRef])
}
