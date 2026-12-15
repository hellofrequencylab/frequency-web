'use client'

import { useState, useTransition, type KeyboardEvent } from 'react'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/field'
import { isError, type ActionResult } from '@/lib/action-result'
import { MAX_LABELS, MAX_LABEL_LENGTH, cleanLabels } from '@/lib/work-views/labels'

// LABELS YOU CAN EDIT (build brief 2026-12-15, step 4). One row of labels with a box to add another.
// It saves on change like every field in the panel: the row shows the new set at once, and goes back
// to what the server last accepted, with the reason, when the write is refused.

export function LabelsField({
  labels,
  onSave,
  what,
  readOnly = false,
}: {
  labels: readonly string[]
  /** Writes the whole set; the answer is the set as stored. */
  onSave: (next: string[]) => Promise<ActionResult<{ labels: string[] }>>
  /** What the labels are on, for the accessible names: "this project", or the to-do's title. */
  what: string
  readOnly?: boolean
}) {
  const [shown, setShown] = useState<string[]>(() => [...labels])
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const write = (next: string[]) => {
    const was = shown
    setError(null)
    setShown(next)
    start(async () => {
      const res = await onSave(next)
      if (isError(res)) {
        setShown(was)
        setError(res.error)
      } else setShown(res.data.labels)
    })
  }
  const add = () => {
    const next = cleanLabels([...shown, draft])
    setDraft('')
    if (next.length !== shown.length) write(next)
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    add()
  }

  if (readOnly && shown.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-2" data-labels-field>
      <span className="text-meta text-muted">Labels</span>
      {shown.map((label) => (
        <Badge key={label} tone="neutral" className="inline-flex items-center gap-1">
          {label}
          {readOnly ? null : (
            <button
              type="button"
              className="rounded-pill px-1 text-muted hover:text-text"
              aria-label={`Remove the label ${label} from ${what}`}
              disabled={pending}
              onClick={() => write(shown.filter((l) => l !== label))}
            >
              ×
            </button>
          )}
        </Badge>
      ))}
      {readOnly || shown.length >= MAX_LABELS ? null : (
        <Input
          aria-label={`Add a label to ${what}`}
          className="w-36"
          value={draft}
          maxLength={MAX_LABEL_LENGTH}
          placeholder="Add a label"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKey}
          onBlur={() => (draft.trim() ? add() : undefined)}
        />
      )}
      {error ? (
        <p role="alert" className="w-full text-body-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}
