'use client'

import { useLayoutEffect, useRef } from 'react'

// The enclosing field is keyed by library. Retire its callbacks synchronously when
// React replaces it, even if the user returns to the same Space before a save finishes.
export function useActiveImageSession() {
  const active = useRef(false)
  useLayoutEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])
  return active
}
