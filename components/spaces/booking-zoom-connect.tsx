'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { isError } from '@/lib/action-result'
import { connectZoom, disconnectZoom, type ZoomStatus } from '@/lib/integrations/zoom/actions'

// YOUR ZOOM (BOOK-024). The signed-in person connects their own Zoom account once. A service set to
// "Zoom, a new meeting each time" then makes a meeting on the account of whoever hosts each booking.
// The status comes from the server; Zoom's consent screen comes back with ?zoom=<word>, said once here.
// Copy runs CONTENT-VOICE: plain labels, no em/en dashes. Tokens only.

const RETURN_LINES: Record<string, string> = {
  connected: 'Zoom is connected. New bookings for Zoom services get their own meeting.',
  cancelled: 'Nothing was connected. Zoom said no, or the screen was closed.',
  expired: 'That connect link ran out. Start again from here.',
  failed: 'Zoom did not finish the connection. Try again in a moment.',
  unavailable: 'Zoom is not set up on Frequency yet.',
}

export function BookingZoomConnect({ slug, status }: { slug: string; status: ZoomStatus }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [line, setLine] = useState<{ text: string; tone: 'muted' | 'danger' } | null>(() => {
    const back = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('zoom')
    return back && RETURN_LINES[back] ? { text: RETURN_LINES[back], tone: back === 'connected' ? 'muted' : 'danger' } : null
  })

  const connect = () =>
    startTransition(async () => {
      const res = await connectZoom(slug)
      if (isError(res)) setLine({ text: res.error, tone: 'danger' })
      else window.location.assign(res.data.url)
    })

  const disconnect = () =>
    startTransition(async () => {
      const res = await disconnectZoom()
      setLine(isError(res) ? { text: res.error, tone: 'danger' } : { text: 'Zoom is disconnected. Zoom services use their backup link.', tone: 'muted' })
      router.refresh()
    })

  let note: string
  if (!status.ready) note = 'Zoom is not set up on Frequency yet. Services set to Zoom use their backup link for now.'
  else if (status.state === 'connected') note = `Connected${status.email ? ` as ${status.email}` : ''}. Your Zoom bookings get their own meeting.`
  else if (status.state === 'broken') note = status.lastError ?? 'Zoom stopped accepting this connection. Connect Zoom again.'
  else note = 'Connect your Zoom so the bookings you host get their own meeting link.'

  return (
    <div className="space-y-3 rounded-card border border-border bg-surface p-4">
      <p className={`text-body-sm ${status.state === 'broken' ? 'text-danger' : 'text-text'}`}>{note}</p>
      {status.ready ? (
        <div className="flex flex-wrap gap-2">
          {status.state === 'connected' ? (
            <Button variant="secondary" size="sm" onClick={disconnect} disabled={pending}>
              Disconnect Zoom
            </Button>
          ) : (
            <Button size="sm" onClick={connect} disabled={pending}>
              {status.state === 'broken' ? 'Connect Zoom again' : 'Connect Zoom'}
            </Button>
          )}
        </div>
      ) : null}
      {line ? (
        <p role="status" className={`text-meta ${line.tone === 'danger' ? 'text-danger' : 'text-muted'}`}>
          {line.text}
        </p>
      ) : null}
    </div>
  )
}
