'use client'

import { useSyncExternalStore } from 'react'

// The Email app draws desktop and phone side by side and shows one at 767px (the kit's .em-donly / .em-ponly). A
// dialog drawn twice traps focus only in the one on screen, so it asks which that is. Server render says desktop.
const QUERY = '(max-width: 767px)'

function subscribe(onChange: () => void) {
  const m = window.matchMedia(QUERY)
  m.addEventListener('change', onChange)
  return () => m.removeEventListener('change', onChange)
}

export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false)
}
