'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { isError } from '@/lib/action-result'
import { makeEventZoomMeetingAction } from '@/app/(main)/events/zoom-actions'

// MAKE A ZOOM MEETING (LIVE-3926). Shown on an online event that has no join link yet. The meeting is
// made on the signed-in host's connected Zoom and its link fills the Join link field.

export function EventZoomButton({ eventId, slug, onMade }: { eventId: string; slug: string; onMade: (url: string) => void }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const make = () =>
    startTransition(async () => {
      setError(null)
      const res = await makeEventZoomMeetingAction(eventId, slug)
      if (isError(res)) setError(res.error)
      else onMade(res.data.joinUrl)
    })

  return (
    <div className="space-y-1.5">
      <Button type="button" variant="secondary" size="sm" onClick={make} disabled={pending}>
        {pending ? 'Making the meeting…' : 'Make a Zoom meeting'}
      </Button>
      <p className={`text-2xs ${error ? 'text-danger' : 'text-muted'}`}>
        {error ?? 'Uses your connected Zoom. Only people who are in see the link.'}
      </p>
    </div>
  )
}
