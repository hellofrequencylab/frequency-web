'use client'

import { useState, useTransition, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input, Textarea, labelClasses } from '@/components/ui/field'
import { isError } from '@/lib/action-result'
import type { PlanPlaybook } from '@/lib/calendar/playbooks'
import { savePlaybook, startPlanFromPlaybook } from './plan-actions'

// THE TEMPLATES, ONE PIECE (SCAN-1403). A Template is a Plan starter (NAMING, ADR-1992): its list with
// "Start from template", and the small form that saves a new one. The calendar desk's Plans tab and the
// Plans page draw this same piece, so the two can never offer different templates or different words.
// The desk passes nothing extra and looks as it always did; the Plans page adds a card look, an empty
// state, and opens the new Plan once it exists.

export function PlanTemplates({
  slug,
  playbooks,
  onError,
  onStarted,
  emptyState,
  look = 'desk',
}: {
  slug: string
  playbooks: PlanPlaybook[]
  /** Where an error goes. Absent, the piece shows it itself. */
  onError?: (message: string) => void
  /** A Plan was started from a template: its id, so a host can open it. */
  onStarted?: (planId: string) => void
  /** What shows when there is no template yet. Absent, the list is simply empty. */
  emptyState?: ReactNode
  /** 'desk' is the calendar desk's plain list; 'cards' is the Plans page's grid of cards. */
  look?: 'desk' | 'cards'
}) {
  const [pending, start] = useTransition()
  const [bookTitle, setBookTitle] = useState('')
  const [bookTasks, setBookTasks] = useState('')
  const [ownError, setOwnError] = useState<string | null>(null)
  const report = (message: string) => (onError ? onError(message) : setOwnError(message))

  const startFrom = (id: string) =>
    start(async () => {
      const res = await startPlanFromPlaybook(slug, id)
      if (isError(res)) report(res.error)
      else onStarted?.(res.data.id)
    })

  return (
    <>
      {playbooks.length === 0 && emptyState ? emptyState : null}
      {look === 'cards' ? (
        playbooks.length > 0 ? (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {playbooks.map((b) => (
              <li key={b.id} className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
                <div className="min-w-0">
                  <p className="truncate text-body font-semibold text-text">{b.title}</p>
                  <p className="text-body-sm text-muted">
                    {b.taskTitles.length === 0 ? 'No to-dos yet' : b.taskTitles.length === 1 ? '1 to-do' : `${b.taskTitles.length} to-dos`}
                  </p>
                </div>
                {b.taskTitles.length > 0 ? (
                  <ul className="space-y-1 text-body-sm text-muted">
                    {b.taskTitles.slice(0, 3).map((t, i) => (
                      <li key={`${i}-${t}`} className="truncate">
                        {t}
                      </li>
                    ))}
                    {b.taskTitles.length > 3 ? <li className="text-subtle">and {b.taskTitles.length - 3} more</li> : null}
                  </ul>
                ) : null}
                <div className="mt-auto">
                  <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => startFrom(b.id)}>
                    Start from template
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : null
      ) : (
        <ul className="space-y-1 text-body-sm">
          {playbooks.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-2">
              <span>{b.title}</span>
              <Button type="button" size="sm" variant="ghost" onClick={() => startFrom(b.id)}>
                Start from template
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-2 md:grid-cols-2">
        <div className="grid gap-1">
          <label htmlFor="playbook-title" className={labelClasses}>
            Template title
          </label>
          <Input id="playbook-title" value={bookTitle} onChange={(e) => setBookTitle(e.target.value)} />
        </div>
        <div className="grid gap-1">
          <label htmlFor="playbook-tasks" className={labelClasses}>
            To-dos, one per line
          </label>
          <Textarea id="playbook-tasks" rows={3} value={bookTasks} onChange={(e) => setBookTasks(e.target.value)} />
        </div>
      </div>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        disabled={pending || !bookTitle.trim()}
        onClick={() =>
          start(async () => {
            const res = await savePlaybook(slug, {
              title: bookTitle,
              eventType: 'workshop',
              taskTitles: bookTasks.split('\n').map((t) => t.trim()).filter(Boolean),
              notes: null,
            })
            if (isError(res)) report(res.error)
            else {
              setBookTitle('')
              setBookTasks('')
            }
          })
        }
      >
        Save as template
      </Button>
      {ownError && (
        <p role="alert" className="text-body-sm text-danger">
          {ownError}
        </p>
      )}
    </>
  )
}
