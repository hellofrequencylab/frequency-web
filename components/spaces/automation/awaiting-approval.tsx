'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { isError } from '@/lib/action-result'
import { answerDripApproval, undoDripApproval } from '@/lib/spaces/automation-actions'
import { announceApprovalYes } from './approval-nudge'

// ASK ME FIRST (EMAIL-132). The emails an ask-first sequence is holding for the owner. Each one says who it is for,
// which email it is and how long it has waited. Send lets it go out on the next look (every send rule still
// applies); Skip lets that one email pass by and the sequence moves on. An email nobody answers within 48 hours
// passes by on its own. An answer can be taken back for 10 seconds (EMAIL-142, screen S4). No em dashes, no hex.

export interface AwaitingApprovalRow {
  enrollmentId: string
  email: string
  name: string | null
  sequenceName: string
  stepOrder: number
  subject: string
  waitingSince: string
}

const UNDO_SECONDS = 10

function waited(since: string): string {
  const hours = Math.max(0, Math.floor((Date.now() - Date.parse(since)) / 3_600_000))
  if (!Number.isFinite(hours) || hours < 1) return 'Waiting less than an hour'
  return hours === 1 ? 'Waiting 1 hour' : `Waiting ${hours} hours`
}

function Row({ row, spaceId, slug, readOnly }: { row: AwaitingApprovalRow; spaceId: string; slug: string; readOnly: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  // The answer just given and the seconds left to take it back. At 0 the list refreshes and the row is gone.
  const [given, setGiven] = useState<{ choice: 'send' | 'skip'; left: number } | null>(null)

  useEffect(() => {
    if (!given) return
    if (given.left <= 0) {
      router.refresh()
      return
    }
    const t = setTimeout(() => setGiven({ ...given, left: given.left - 1 }), 1000)
    return () => clearTimeout(t)
  }, [given, router])

  function answer(choice: 'send' | 'skip') {
    setError(null)
    start(async () => {
      const res = await answerDripApproval(spaceId, slug, row.enrollmentId, choice)
      if (isError(res)) setError(res.error)
      else {
        setGiven({ choice, left: UNDO_SECONDS })
        if (choice === 'send') announceApprovalYes()
      }
    })
  }

  function undo() {
    setError(null)
    start(async () => {
      const res = await undoDripApproval(spaceId, slug, row.enrollmentId)
      if (isError(res)) {
        setError(res.error)
        setGiven(null)
        router.refresh()
      } else setGiven(null)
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
      {!readOnly && given && (
        <div className="flex flex-wrap items-center gap-3" role="status">
          <p className="text-body-sm text-text">
            {given.choice === 'send' ? `Sending in ${given.left} seconds.` : `Skipping in ${given.left} seconds.`}
          </p>
          <Button size="sm" variant="secondary" disabled={pending} onClick={undo}>
            Undo
          </Button>
        </div>
      )}
      {!readOnly && !given && (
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
