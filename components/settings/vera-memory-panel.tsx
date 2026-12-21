'use client'

import { useState, useTransition } from 'react'
import { manageMyMemory } from '@/app/(main)/settings/notifications/memory-actions'
import { isError } from '@/lib/action-result'
import type { MemoryReview, MemoryChange } from '@/lib/ai/memory'
import { Input } from '@/components/ui/field'
import { Button } from '@/components/ui/button'

const labels = { interests: 'Interest', goals: 'Goal', neighborhood: 'Neighborhood', constraints: 'Preference' }
const sources = { editor: 'Page editor', settings: 'Edited here', intake: 'Getting started', chat: 'Chat' }

export function VeraMemoryPanel() {
  const [memory, setMemory] = useState<MemoryReview | null>()
  const [pending, start] = useTransition()
  const [message, setMessage] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [editing, setEditing] = useState<number | null>(null)
  const [value, setValue] = useState('')

  function review(change?: MemoryChange) {
    setMessage('')
    // A new review must prove access again. A failed edit still needs its retry text.
    if (!change) {
      setMemory(undefined)
      setEditing(null)
      setValue('')
      setConfirm(false)
    }
    start(async () => {
      try {
        const result = await manageMyMemory(change)
        if (isError(result)) return setMessage(result.error)
        setMemory(result.data)
        setEditing(null)
        setValue('')
        setConfirm(false)
        if (change) setMessage(change.kind === 'edit' ? 'Saved.' : 'Removed from saved memory.')
      } catch {
        setMessage('Could not verify your saved details. Refresh to check again.')
      }
    })
  }

  return (
    <section className="space-y-3 py-3">
      <h3 className="text-body-sm font-bold text-text">What Vera remembers</h3>
      <p className="text-body-sm text-muted">
        Changes apply to new chats and the next time you check your saved layout. Your profile and current conversation stay as they are.
      </p>
      <Button type="button" variant="secondary" disabled={pending} onClick={() => review()}>
        {memory === undefined ? 'Review saved details' : 'Refresh details'}
      </Button>
      <p role="status" className="text-meta text-muted">{pending ? 'Checking…' : message}</p>
      {memory === null && <p className="text-body-sm text-muted">No saved memory.</p>}
      {memory && (
        <fieldset disabled={pending} className="min-w-0 space-y-3">
          <ul className="divide-y divide-border">
            {memory.entries.map(({ field, index, value: detail, origin }, i) => (
              <li key={field + index} className="flex flex-wrap items-center gap-2 py-2">
                <div className="min-w-0 grow basis-48">
                  <p className="text-meta text-muted">
                    {labels[field]} · {origin ? sources[origin.source] + ' · ' + origin.date : 'Source and date unavailable'}
                  </p>
                  {editing === i ? (
                    <Input className="w-full"
                      aria-label={'Edit ' + labels[field]} maxLength={500} value={value} onChange={e => setValue(e.target.value)} />
                  ) : <p className="break-words text-body-sm text-text">{detail}</p>}
                </div>
                {editing === i ? (
                  <>
                    <Button type="button" onClick={() => review({ kind: 'edit', revision: memory.revision, field, index, value })}>Save</Button>
                    <Button type="button" variant="ghost" onClick={() => { setEditing(null); setValue('') }}>Cancel</Button>
                  </>
                ) : (
                  <>
                    <Button type="button" variant="secondary" aria-label={'Edit ' + detail}
                      onClick={() => { setEditing(i); setValue(detail); setConfirm(false) }}>Edit</Button>
                    <Button type="button" variant="ghost" aria-label={'Forget ' + detail}
                      onClick={() => review({ kind: 'forget', revision: memory.revision, field, index })}>Forget</Button>
                  </>
                )}
              </li>
            ))}
          </ul>
          {memory.summary && <p className="break-words text-body-sm text-muted">Vera’s summary · {memory.summary}</p>}
          {confirm ? (
            <div className="space-y-2">
              <p className="text-body-sm text-text">Erase all saved details and Vera’s summary? This cannot be undone.</p>
              <Button type="button" variant="danger" onClick={() => review({ kind: 'clear', revision: memory.revision })}>Erase all</Button>
              <Button type="button" variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button>
            </div>
          ) : <Button type="button" variant="dangerOutline" onClick={() => setConfirm(true)}>Clear saved memory</Button>}
        </fieldset>
      )}
    </section>
  )
}
