'use client'

import { useState, useTransition } from 'react'
import { Check, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { approveEventRsvpFromManage, declineEventRsvpFromManage } from './actions'

// One-tap approve for a pending RSVP. Calm framing: approving lets the guest in,
// it never forces them 'going' (the capacity trigger still has the final say).
export function ApproveButton({
  eventId,
  slug,
  rsvpId,
}: {
  eventId: string
  slug: string
  rsvpId: string
}) {
  const [pending, start] = useTransition()
  return (
    <Button
      size="sm"
      onClick={() => start(() => approveEventRsvpFromManage(eventId, slug, rsvpId))}
      disabled={pending}
    >
      <Check className="h-3.5 w-3.5" />
      {pending ? 'Approving…' : 'Approve'}
    </Button>
  )
}

/** One-tap decline, beside Approve. The person gets a short kind note and may ask again later. */
export function DeclineButton({ eventId, slug, rsvpId, name }: { eventId: string; slug: string; rsvpId: string; name: string }) {
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        aria-label={`Decline ${name}`}
        onClick={() => start(async () => setError((await declineEventRsvpFromManage(eventId, slug, rsvpId)).error ?? null))}
        disabled={pending}
      >
        <X className="h-3.5 w-3.5" />
        {pending ? 'Declining…' : 'Decline'}
      </Button>
      {error && <span role="alert" className="text-meta font-medium text-danger">{error}</span>}
    </>
  )
}
