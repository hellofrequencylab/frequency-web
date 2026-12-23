'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { isError } from '@/lib/action-result'
import { cancelScheduledSpaceCampaign } from '@/lib/spaces/campaigns-actions'

/** Stop a scheduled campaign from the campaign list. It goes back to a draft, so the owner can edit it
 *  and choose a new time. A cancel that arrives too late says so (the server only matches a waiting row). */
export function CancelScheduledSend({
  spaceId,
  slug,
  campaignId,
  subject,
}: {
  spaceId: string
  slug: string
  campaignId: string
  subject: string
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function cancel() {
    if (pending) return
    setError(null)
    start(async () => {
      try {
        const res = await cancelScheduledSpaceCampaign(spaceId, slug, campaignId)
        if (isError(res)) setError(res.error)
      } catch {
        setError('Could not cancel the send. Try again.')
      }
      router.refresh()
    })
  }

  return (
    <div className="mt-1">
      <Button type="button" variant="secondary" size="xs" onClick={cancel} disabled={pending}>
        {pending ? 'Canceling' : 'Cancel send'}
        <span className="sr-only"> for {subject}</span>
      </Button>
      {error && (
        <p role="alert" className="mt-1 text-meta text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
