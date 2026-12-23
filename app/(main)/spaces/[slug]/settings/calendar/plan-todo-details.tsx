'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/field'
import { isError } from '@/lib/action-result'
import { followUpSource, withFollowUpSource } from '@/lib/crm/follow-up-source'
import { todoDetails } from '@/lib/calendar/todo-details'
import { TodoLinkPills } from './plan-todo-links'
import { describeSpaceTodo } from './task-actions'

// WHAT A TO-DO OPENS TO (owner 2026-12-15: "I want todos to be clickable, with a dropdown description,
// links, and details underneath"). The to-do's notes, read as a description and a row of links to tap.
// One box edits both: write a sentence, then a line per link ("Sales page: https://...").

export function PlanTodoDetails({
  slug,
  taskId,
  title,
  notes,
  readOnly = false,
  onSaved,
}: {
  slug: string
  taskId: string
  title: string
  notes: string | null
  readOnly?: boolean
  onSaved?: (notes: string | null) => void
}) {
  const [editing, setEditing] = useState(false)
  const source = followUpSource(notes)
  const [draft, setDraft] = useState(source?.description ?? notes ?? '')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const details = todoDetails(notes)
  const empty = details.lines.length === 0 && details.links.length === 0

  const save = () => {
    setError(null)
    start(async () => {
      const res = await describeSpaceTodo(slug, taskId, draft)
      if (isError(res)) {
        setError(res.error)
        return
      }
      setEditing(false)
      onSaved?.(withFollowUpSource(notes, draft.trim()) || null)
    })
  }

  if (editing) {
    return (
      <div className="plan-todo-edit" data-plan-todo-edit={taskId}>
        <Textarea
          aria-label={`Description and links for "${title}"`}
          rows={5}
          value={draft}
          maxLength={source ? 3999 - source.href.length : 4000}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={'What this to-do asks for.\nSales page: https://...'}
        />
        {source && <p className="text-meta text-muted">The conversation stays linked when you save.</p>}
        <p className="text-meta text-muted">A line with a name and a web address becomes a link to tap.</p>
        {error ? <p className="text-meta text-danger" role="alert">{error}</p> : null}
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={save}>
            Save
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              setDraft(source?.description ?? notes ?? '')
              setError(null)
              setEditing(false)
            }}
          >
            Cancel
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="plan-todo-details" data-plan-todo-details={taskId}>
      {details.lines.length > 0 && (
        <div className="plan-todo-desc" data-plan-todo-desc>
          {details.lines.map((runs, i) => (
            <p key={i}>
              {runs.map((run, j) =>
                run.href ? (
                  <a key={j} href={run.href} target="_blank" rel="noopener noreferrer">
                    {run.text}
                  </a>
                ) : (
                  <span key={j}>{run.text}</span>
                ),
              )}
            </p>
          ))}
        </div>
      )}
      {details.links.length > 0 && (
        <div data-plan-todo-links>
          <TodoLinkPills notes={notes} />
        </div>
      )}
      {empty && readOnly ? <p className="text-meta text-muted">No description yet.</p> : null}
      {!readOnly && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="plan-todo-editbtn"
          onClick={() => {
            setDraft(notes ?? '')
            setEditing(true)
          }}
        >
          {empty ? 'Add a description or links' : 'Edit description and links'}
        </Button>
      )}
    </div>
  )
}
