'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { isError } from '@/lib/action-result'
import { answerDripApproval } from '@/lib/spaces/automation-actions'

// ASK ME FIRST (EMAIL-132). The emails an ask-first sequence is holding for the owner. Each one says who it is for,
// which email it is and how long it has waited. Send lets it go out on the next look (every send rule still
// applies); Skip lets that one email pass by and the sequence moves on. An email nobody answers within 48 hours
// passes by on its own. No em dashes, no hex.

export interface AwaitingApprovalRow {
  enrollmentId: string
  email: string
  name: string | null
  sequenceName: string
  stepOrder: number
  subject: string
  waitingSince: string
}

function waited(since: string): string {
  const hours = Math.max(0, Math.floor((Date.now() - Date.parse(since)) / 3_600_000))
  if (!Number.isFinite(hours) || hours < 1) return 'Waiting less than an hour'
  return hours === 1 ? 'Waiting 1 hour' : `Waiting ${hours} hours`
}

function Row({ row, spaceId, slug, readOnly }: { row: AwaitingApprovalRow; spaceId: string; slug: string; readOnly: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function answer(choice: 'send' | 'skip') {
    setError(null)
    start(async () => {
      const res = await answerDripApproval(spaceId, slug, row.enrollmentId, choice)
      if (isError(res)) setError(res.error)
      else router.refresh()
    })
  }

  return (
    <li className="space-y-2 rounded-card border border-border bg-surface p-4 lift-1">
      <div className="min-w-0">
        <p className="truncate text-body-sm font-semibold text-text">{row.subject || `Email ${row.stepOrder}`}</p>
        <p className="truncate text-meta text-muted">
          To {row.name ? `${row.name} (${row.email})` : row.email} · {row.sequenceName}, email {row.stepOrder}
        </p>
        <p className="text-meta text-muted">{waited(row.waitingSince)}</p>
      </div>
      {error && <p className="text-body-sm text-danger">{error}</p>}
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" disabled={pending} onClick={() => answer('send')}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Send'}
          </Button>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => answer('skip')}>
            Skip this one
          </Button>
        </div>
      )}
    </li>
  )
}

export function AwaitingApproval({
  spaceId,
  slug,
  rows,
  readOnly = false,
}: {
  spaceId: string
  slug: string
  rows: AwaitingApprovalRow[]
  readOnly?: boolean
}) {
  if (rows.length === 0) return null
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <Row key={r.enrollmentId} row={r} spaceId={spaceId} slug={slug} readOnly={readOnly} />
      ))}
    </ul>
  )
}
