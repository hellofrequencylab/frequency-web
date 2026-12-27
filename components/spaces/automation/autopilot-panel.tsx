'use client'

import { useId, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Eye, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { IconButton } from '@/components/ui/icon-button'
import { Switch } from '@/components/ui/switch'
import { isError } from '@/lib/action-result'
import { addAutopilot, setAutopilotRow } from '@/lib/spaces/automation-actions'
import { autopilotStatus, type AutopilotRow } from '@/lib/spaces/autopilot-rows'

// AUTOPILOT (EMAIL-139, design screen S2). The follow-ups a Space runs for its moments, one row each: a switch to
// turn it on or off and an eye to read the email. Every one asks the owner first (EMAIL-132), so the page says so
// in place of a mode picker until Send on its own exists with its own limits. A Space with none, or missing some
// that fit it, gets one button to add them (existing Spaces opt in, owner 2026-12-26). 44px targets, no hex, no em
// dashes.

function PreviewDialog({ row, onClose }: { row: AutopilotRow | null; onClose: () => void }) {
  const titleId = useId()
  return (
    <Dialog open={row !== null} onClose={onClose} ariaLabelledBy={titleId} className="max-w-lg" align="bottom">
      <div className="w-full rounded-card border border-border bg-surface p-6 lift-3">
        <h2 id={titleId} className="text-card-title font-semibold text-text">{row?.title}</h2>
        <p className="mb-4 text-body-sm text-muted">{row?.when}. Waits for your OK before it sends.</p>
        <div className="space-y-4">
          {row?.emails.map((e, i) => (
            <article key={i} className="rounded-card border border-border bg-canvas p-4">
              <p className="mb-2 text-body-sm font-semibold text-text">{e.subject}</p>
              <p className="whitespace-pre-line text-body-sm text-text">{e.body}</p>
            </article>
          ))}
        </div>
        <p className="mt-4 text-meta text-muted">To change the words, open it under Drip sequences below.</p>
        <div className="mt-4 flex justify-end">
          <Button size="lg" onClick={onClose}>Looks good</Button>
        </div>
      </div>
    </Dialog>
  )
}

function RowItem({ row, spaceId, slug, readOnly, onPreview }: {
  row: AutopilotRow
  spaceId: string
  slug: string
  readOnly: boolean
  onPreview: () => void
}) {
  const router = useRouter()
  const [on, setOn] = useState(row.on)
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function flip(next: boolean) {
    setOn(next)
    setError(null)
    start(async () => {
      const res = await setAutopilotRow(spaceId, slug, row.sequenceIds, next)
      if (isError(res)) {
        setOn(!next)
        setError(res.error)
      } else router.refresh()
    })
  }

  return (
    <li className="flex items-center gap-3 px-4 py-4">
      <div className="min-w-0 flex-1">
        <p className="text-body font-semibold text-text">{row.title}</p>
        <p className="text-body-sm text-muted">{row.when}</p>
        {error && <p className="text-body-sm text-danger">{error}</p>}
      </div>
      <IconButton label={`Preview ${row.title}`} onClick={onPreview}>
        <Eye className="h-5 w-5" aria-hidden="true" />
      </IconButton>
      <Switch checked={on} pending={pending} disabled={readOnly} onCheckedChange={flip} aria-label={row.title} />
    </li>
  )
}

export function AutopilotPanel({ spaceId, slug, rows, missing, readOnly = false }: {
  spaceId: string
  slug: string
  rows: AutopilotRow[]
  missing: number
  readOnly?: boolean
}) {
  const router = useRouter()
  const [preview, setPreview] = useState<AutopilotRow | null>(null)
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function add() {
    setError(null)
    start(async () => {
      const res = await addAutopilot(spaceId, slug)
      if (isError(res)) setError(res.error)
      else router.refresh()
    })
  }

  const addButton = !readOnly && missing > 0 && (
    <div className="space-y-2">
      <Button size="lg" disabled={pending} onClick={add}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : rows.length === 0 ? 'Turn on Autopilot' : `Add ${missing} more`}
      </Button>
      {error && <p className="text-body-sm text-danger">{error}</p>}
    </div>
  )

  if (rows.length === 0) {
    return (
      <div className="space-y-3 rounded-card border border-border bg-surface p-5">
        <p className="text-body text-text">
          Autopilot sends a short email at the moments that matter: a welcome when someone follows you, a note before
          and after your events, and a check-in after a booking.
        </p>
        <p className="text-body-sm text-muted">
          Each one waits for your OK before it sends. People who unsubscribed, bounced or marked you as spam are always
          left out.
        </p>
        {addButton}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <p className="text-body-sm text-muted" role="status">{autopilotStatus(rows)}. Turn off any you do not want.</p>
      <ul className="divide-y divide-border rounded-card border border-border bg-surface">
        {rows.map((r) => (
          <RowItem key={r.key} row={r} spaceId={spaceId} slug={slug} readOnly={readOnly} onPreview={() => setPreview(r)} />
        ))}
      </ul>
      <p className="text-body-sm text-muted">
        You get to OK each one before it sends. It waits 48 hours, then lets go. Booking and ticket receipts always send
        right away.
      </p>
      {addButton}
      <PreviewDialog row={preview} onClose={() => setPreview(null)} />
    </div>
  )
}
