'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { updateVacancyAlert } from '@/lib/spaces/booking-actions'

export function BookingWaitlist({ spaceId, serviceId, initial }: { spaceId: string; serviceId: string; initial: boolean }) {
  const router = useRouter()
  const [joined, setJoined] = useState(initial)
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  return <div className="rounded-card border border-border bg-surface p-4 text-body-sm text-text">
    <p role="status" className="font-semibold">{joined ? 'You’re on the waitlist.' : 'Looking for another time?'}</p>
    <p className="mb-3 mt-1 text-muted">For 30 days, watch this service for cancellations with any host. We’ll send one alert to your notification bell if updates are on. You decide whether to book.</p>
    <Button type="button" variant="secondary" disabled={pending} onClick={() => start(async () => {
      setError('')
      try {
        const result = await updateVacancyAlert(spaceId, serviceId, !joined)
        if ('error' in result) setError(result.error)
        else { setJoined(!joined); router.refresh() }
      } catch { setError('We could not confirm this change. Refresh to check your waitlist.') }
    })}>{pending ? 'Saving…' : joined ? 'Leave waitlist' : 'Join waitlist'}</Button>
    {error && <p role="alert" className="mt-2 text-danger">{error}</p>}
  </div>
}
