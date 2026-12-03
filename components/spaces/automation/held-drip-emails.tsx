'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input, Textarea } from '@/components/ui/field'
import { isError, type ActionResult } from '@/lib/action-result'
import { checkDripDraft } from '@/lib/spaces/drip-check'
import type { HeldDripEmail } from '@/lib/spaces/drip-held'
import { fixHeldDripEmail, skipHeldDripEmail } from '@/lib/spaces/automation-actions'

// HELD BY THE EMAIL CHECK (LIVE-3052). Each email the drip runner refused to send, as the person would read it, with
// why. Fix it here (the check runs live as you type, and Save is off until it passes), or stop that person's
// sequence. A saved fix is that person's own copy of the step; the step itself is untouched. No em dashes, no hex.

function HeldRow({ row, spaceId, slug, readOnly }: { row: HeldDripEmail; spaceId: string; slug: string; readOnly: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [subject, setSubject] = useState(row.draft.subject)
  const [body, setBody] = useState(row.draft.body)
  const [error, setError] = useState<string | null>(null)
  const check = checkDripDraft({ subject, body }, { to: row.email, fullName: row.fullName, orgName: row.fullName, frequencyVoice: row.frequencyVoice })

  function run(fn: () => Promise<ActionResult<unknown>>) {
    setError(null)
    start(async () => {
      const res = await fn()
      if (isError(res)) setError(res.error)
      else router.refresh()
    })
  }

  return (
    <li className="space-y-2 rounded-card border border-border bg-surface p-4 lift-1">
      <div className="min-w-0">
        <p className="truncate text-body-sm font-semibold text-text">{row.email}</p>
        <p className="truncate text-meta text-muted">
          {row.sequenceName} · step {row.stepOrder}
        </p>
      </div>
      {row.reasons.length > 0 && (
        <p className="text-meta text-muted">Held because: {row.reasons.join(' ')}</p>
      )}
      <Input aria-label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} disabled={readOnly || pending} />
      <Textarea aria-label="Email" rows={9} value={body} onChange={(e) => setBody(e.target.value)} disabled={readOnly || pending} />
      <ul className="space-y-0.5">
        {check.blocks.length === 0 ? (
          <li className="text-meta text-success">Passes the email check.</li>
        ) : (
          check.blocks.map((b, i) => (
            <li key={i} className="text-meta text-danger">
              Fix: {b.detail}
            </li>
          ))
        )}
      </ul>
      {error && <p className="text-body-sm text-danger">{error}</p>}
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" disabled={pending || check.blocks.length > 0} onClick={() => run(() => fixHeldDripEmail(spaceId, slug, row.enrollmentId, { subject, body }))}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save and send on schedule'}
          </Button>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => skipHeldDripEmail(spaceId, slug, row.enrollmentId))}>
            Stop emails to this person
          </Button>
        </div>
      )}
    </li>
  )
}

export function HeldDripEmails({ spaceId, slug, rows, readOnly = false }: { spaceId: string; slug: string; rows: HeldDripEmail[]; readOnly?: boolean }) {
  if (rows.length === 0) return null
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <HeldRow key={r.enrollmentId} row={r} spaceId={spaceId} slug={slug} readOnly={readOnly} />
      ))}
    </ul>
  )
}
