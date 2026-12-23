'use client'

import { useEffect, useState } from 'react'

// A tab owns its drafts. Never put them in localStorage, a URL or a server action.
// The composer remounts when the operator, Space or conversation changes.
export function useRelayDraft(key: string | undefined) {
  const [text, setText] = useState<string | null>(null)
  useEffect(() => {
    if (!key) return
    if (text !== null) {
      try {
        if (text) sessionStorage.setItem(key, JSON.stringify({ text, expires: Date.now() + 3_600_000 }))
        else sessionStorage.removeItem(key)
      } catch { /* Storage disabled or full. Keep the in-memory editor usable. */ }
      return
    }
    try {
      const stored = sessionStorage.getItem(key)
      if (!stored) return
      const draft = JSON.parse(stored) as { text?: unknown; expires?: unknown }
      const previous = draft?.text
      if (typeof previous === 'string' && typeof draft.expires === 'number' && draft.expires > Date.now()) {
        queueMicrotask(() => setText(current => current ?? previous))
      } else sessionStorage.removeItem(key)
    } catch { /* Never block the composer on stale or unavailable storage. */ }
  }, [key, text])
  function clear() {
    // A send can finish after navigating to another thread. Clear only the submitted version.
    try {
      if (key && JSON.parse(sessionStorage.getItem(key) ?? 'null')?.text === text) sessionStorage.removeItem(key)
    } catch { /* Storage is optional. */ }
    setText('')
  }
  return [text ?? '', (next: string | ((previous: string) => string)) =>
    setText(current => typeof next === 'string' ? next : next(current ?? '')), clear] as const
}
