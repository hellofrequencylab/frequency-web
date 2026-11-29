'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'
import { importQrCampaignAction, importRegularsHuntAction } from '@/app/(main)/hunts/edition-actions'
import { Button } from '@/components/ui/button'

// THE IMPORT DOORS (FH-044T): start a Trail draft from a Regulars hunt (the host Space's hunts screen) or
// from a QR campaign (/admin/qr). The action is the gate: it refuses while HUNTS_AUTHORING_ENABLED is
// off, and each reads the legacy rows through its own owner or staff check. The draft is private and
// carries the shape only, so the notices say what did not come across. The screens that mount this
// render it only while authoring is on. No em dashes.

type Source = { kind: 'regulars'; spaceId: string; legacyHuntId: string } | { kind: 'qr_campaign'; challengeId: string }
type Done = { huntId: string; notices: string[] }

export function ImportTrailButton({ source }: { source: Source }) {
  const [pending, start] = useTransition()
  const [done, setDone] = useState<Done | null>(null)
  const [error, setError] = useState<string | null>(null)

  function run() {
    setError(null)
    start(async () => {
      const result =
        source.kind === 'regulars'
          ? await importRegularsHuntAction({ spaceId: source.spaceId, legacyHuntId: source.legacyHuntId })
          : await importQrCampaignAction({ challengeId: source.challengeId })
      if ('error' in result) {
        setError(result.error)
        return
      }
      setDone(result.data)
    })
  }

  if (done) {
    return (
      <div role="status" className="space-y-2 rounded-card border border-border bg-surface-elevated p-3">
        <p className="text-body-sm font-semibold text-text">Your Trail draft is ready. Nobody can see it until you publish.</p>
        {done.notices.length > 0 && (
          <ul className="list-disc space-y-1 pl-5 text-body-sm text-muted">
            {done.notices.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
        <Link href={`/hunts/edit/${done.huntId}`} className="text-body-sm font-semibold text-primary hover:underline">
          Open the draft
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-1">
      <Button size="sm" variant="secondary" disabled={pending} onClick={run}>
        {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
        Start a Trail from this
      </Button>
      {error ? (
        <p role="alert" className="text-body-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}
