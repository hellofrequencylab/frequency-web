'use client'

import { useEffect, useRef } from 'react'

// The result of the last Chapters or Enrollment action, said once the page comes back.
//
// It is announced by its role (alert for a refusal, status for a save). It also CATCHES FOCUS
// that the action destroyed: removing a Chapter, or closing enrollment, takes away the very
// control the manager was on, and the browser then drops keyboard focus to the top of the
// document. When that has happened, and only then, focus moves here, so the next Tab carries on
// from the notice instead of from the start of the page. Focus that survived the action (a move
// button that is still there) is never taken away.
//
// Plain words for the short codes the actions come back with.
const ERROR_COPY: Record<string, string> = {
  denied: 'You do not have access to do that here. Your role on this space may have changed.',
  missing: 'Something was missing from that request. Reload the page and try again.',
  circle: 'Pick one of your own live Circles.',
  long: 'That line is too long. Shorten it and save again.',
  failed: 'That did not go through, and nothing was changed. Try again in a moment.',
}
const SAVED_COPY: Record<string, string> = {
  saved: 'Saved.',
  moved: 'Order saved.',
  edge: 'That Chapter is already at that end of your list. Nothing was changed.',
  removed: 'Removed from your Program. The Circle keeps its host, members and events.',
}

export function ActionNotice({ query }: { query: Record<string, string | undefined> }) {
  const error = query.error ? ERROR_COPY[query.error] ?? ERROR_COPY.failed : null
  const savedKey = Object.keys(SAVED_COPY).find((k) => query[k])
  const text = error ?? (savedKey ? SAVED_COPY[savedKey] : null)
  const ref = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    if (!text || !ref.current) return
    const active = document.activeElement
    if (!active || active === document.body) ref.current.focus()
  }, [text])

  if (!text) return null
  return error ? (
    <p ref={ref} tabIndex={-1} role="alert" className="rounded-control border border-danger/30 bg-danger-bg px-3 py-2 text-body-sm text-danger">
      {text}
    </p>
  ) : (
    <p ref={ref} tabIndex={-1} role="status" className="rounded-control border border-success/30 bg-success-bg px-3 py-2 text-body-sm text-success">
      {text}
    </p>
  )
}
