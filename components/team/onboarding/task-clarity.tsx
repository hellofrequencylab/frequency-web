'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/field'
import { isError } from '@/lib/action-result'
import { reportUnclearTaskAction } from '@/app/(main)/journeys/[slug]/play/task-actions'

// "Was this clear?" under a task. Yes says thanks and sends nothing. No opens one short note, and the note
// goes to the Help gaps list so the task gets fixed.
export function TaskClarity({ slug, itemId }: { slug: string; itemId: string }) {
  const [state, setState] = useState<'ask' | 'note' | 'thanks'>('ask')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  if (state === 'thanks') return <p className="text-body-sm text-muted">Thanks. That helps us keep this sharp.</p>

  function send() {
    start(async () => {
      const res = await reportUnclearTaskAction(slug, itemId, note)
      if (isError(res)) setError(res.error)
      else setState('thanks')
    })
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-body-sm font-semibold text-text">Was this clear?</p>
        <Button type="button" variant="ghost" size="xs" onClick={() => setState('thanks')}>
          Yes
        </Button>
        <Button type="button" variant="ghost" size="xs" aria-expanded={state === 'note'} onClick={() => setState('note')}>
          Not really
        </Button>
      </div>
      {state === 'note' && (
        <div className="space-y-2">
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            maxLength={400}
            aria-label="What was unclear?"
            placeholder="What was unclear?"
            aria-invalid={error ? true : undefined}
          />
          {error && (
            <p role="alert" className="mu-err">
              {error}
            </p>
          )}
          <Button type="button" size="sm" onClick={send} disabled={pending || !note.trim()}>
            {pending ? 'Sending…' : 'Send'}
          </Button>
        </div>
      )}
    </div>
  )
}
