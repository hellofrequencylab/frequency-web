'use client'

import { useState, useTransition, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Input, Textarea, labelClasses } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { isError, type ActionResult } from '@/lib/action-result'
import { shortDateLabel } from '@/lib/calendar/short-date'
import { acceptRequest, declineRequest, deferRequest, fileRequest, restoreRequest } from './triage-actions'

// THE TRIAGE DESK (Projects redesign build brief 2026-12-15, step 5). Feature requests wait here, oldest
// first, until someone answers: Accept (pick the owner, it becomes an Active project), Not now (it is
// kept as Deferred) or Won't do (it is archived, with Undo). File a request is the main button.

export interface TriageRequest {
  id: string
  title: string
  notes: string | null
  askedBy: string | null
  askedOn: string
}

export function TriageDesk({
  slug,
  requests,
  team,
  viewerId,
}: {
  slug: string
  requests: readonly TriageRequest[]
  team: readonly { id: string; name: string }[]
  viewerId: string | null
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [filing, setFiling] = useState(false)
  const [title, setTitle] = useState('')
  const [notes, setNotes] = useState('')
  // The request whose owner is being picked, and the pick.
  const [accepting, setAccepting] = useState<string | null>(null)
  const [owner, setOwner] = useState(viewerId && team.some((m) => m.id === viewerId) ? viewerId : (team[0]?.id ?? ''))
  // The last Won't do, so it can be taken back.
  const [declined, setDeclined] = useState<{ id: string; title: string } | null>(null)

  const run = (work: () => Promise<ActionResult<unknown>>, after?: () => void) => {
    setError(null)
    start(async () => {
      const res = await work()
      if (isError(res)) setError(res.error)
      else {
        after?.()
        router.refresh()
      }
    })
  }
  const file = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    run(
      () => fileRequest(slug, title, notes),
      () => {
        setTitle('')
        setNotes('')
        setFiling(false)
      },
    )
  }

  return (
    <div className="space-y-5" data-triage-desk>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-body-sm text-muted">
          {requests.length === 0 ? 'No requests are waiting.' : `${requests.length} ${requests.length === 1 ? 'request is' : 'requests are'} waiting for an answer. The oldest is first.`}
        </p>
        {filing ? null : (
          <Button type="button" onClick={() => setFiling(true)} data-triage-file-open>
            File a request
          </Button>
        )}
      </div>

      {filing ? (
        <form onSubmit={file} className="space-y-3 rounded-card border border-border bg-surface p-4" data-triage-file>
          <div className="grid gap-1">
            <label htmlFor="triage-title" className={labelClasses}>
              What are you asking for?
            </label>
            <Input id="triage-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="One line, such as: Export the guest list" />
          </div>
          <div className="grid gap-1">
            <label htmlFor="triage-notes" className={labelClasses}>
              Why it matters (optional)
            </label>
            <Textarea id="triage-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending || !title.trim()}>
              {pending ? 'Filing' : 'File the request'}
            </Button>
            <Button type="button" variant="ghost" disabled={pending} onClick={() => setFiling(false)}>
              Cancel
            </Button>
          </div>
          <p className="text-meta text-muted">It waits here until an Admin or Editor answers. It shows nowhere else until then.</p>
        </form>
      ) : null}

      {error ? (
        <p role="alert" className="text-body-sm text-danger">
          {error}
        </p>
      ) : null}
      {declined ? (
        <p role="status" className="flex flex-wrap items-center gap-2 text-body-sm text-text" data-triage-undo>
          <span>{`Archived "${declined.title}".`}</span>
          <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => run(() => restoreRequest(slug, declined.id), () => setDeclined(null))}>
            Undo
          </Button>
        </p>
      ) : null}

      {requests.length === 0 && !filing ? (
        <EmptyState title="Triage is clear" description="A new Feature request waits here until someone accepts it, puts it off or turns it down." />
      ) : (
        <ul className="space-y-3" aria-label="Requests waiting in Triage">
          {requests.map((r) => (
            <li key={r.id} className="space-y-3 rounded-card border border-border bg-surface p-4" data-triage-request={r.id}>
              <div className="min-w-0">
                <p className="break-words text-body font-semibold text-text">{r.title}</p>
                <p className="text-meta text-muted">{`Asked by ${r.askedBy ?? 'a past teammate'} · ${shortDateLabel(r.askedOn)}`}</p>
                {r.notes ? <p className="mt-2 whitespace-pre-line break-words text-body-sm text-text">{r.notes}</p> : null}
              </div>
              {accepting === r.id ? (
                <div className="flex flex-wrap items-end gap-2" data-triage-accept>
                  <div className="grid gap-1">
                    <label htmlFor={`triage-owner-${r.id}`} className={labelClasses}>
                      Who owns it?
                    </label>
                    <Select id={`triage-owner-${r.id}`} wrapperClassName="inline-block w-max max-w-full" value={owner} options={team.map((m) => ({ value: m.id, label: m.name }))} onChange={(e) => setOwner(e.target.value)} />
                  </div>
                  <Button type="button" size="sm" disabled={pending || !owner} onClick={() => run(() => acceptRequest(slug, r.id, owner), () => setAccepting(null))}>
                    Accept and make it Active
                  </Button>
                  <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setAccepting(null)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => setAccepting(r.id)} aria-label={`Accept "${r.title}"`}>
                    Accept
                  </Button>
                  <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => run(() => deferRequest(slug, r.id))} aria-label={`Not now for "${r.title}"`}>
                    Not now
                  </Button>
                  <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => run(() => declineRequest(slug, r.id), () => setDeclined({ id: r.id, title: r.title }))} aria-label={`Won't do "${r.title}"`}>
                    Won&apos;t do
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
