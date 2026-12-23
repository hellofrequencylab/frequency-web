'use client'

// SCANS WAITING TO SEND, on the door scanner and on /scan. Sends what this phone kept while it had no
// connection (lib/events/door-queue.ts), and says what the server decided. A scan leaves the phone only
// once it is decided. Renders nothing when nothing is waiting and nothing was just sent.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import { DOOR_QUEUE_EVENT, forgetScans, listQueuedScans, type QueuedScan } from '@/lib/events/door-queue'
import { syncDoorScans } from '@/app/(main)/scan/door/[slug]/actions'

const RETRY_MS = 20_000
const BATCH = 25

type Tally = { admitted: number; duplicate: string[]; review: number; not_a_ticket: number }
const EMPTY: Tally = { admitted: 0, duplicate: [], review: 0, not_a_ticket: 0 }
type Stuck = 'offline' | 'signed_out' | 'forbidden' | 'retry' | null

function subscribe(change: () => void) {
  window.addEventListener(DOOR_QUEUE_EVENT, change)
  window.addEventListener('storage', change)
  return () => {
    window.removeEventListener(DOOR_QUEUE_EVENT, change)
    window.removeEventListener('storage', change)
  }
}
const none = () => 0

const STUCK: Record<Exclude<Stuck, null>, string> = {
  offline: 'No connection yet. They send when you are back online.',
  signed_out: 'Sign in again to send them.',
  forbidden: 'This account cannot send them. Sign in as the person who scanned them.',
  retry: 'Some did not save. Trying again soon.',
}

export function DoorQueue({
  eventId,
  onCounts,
}: {
  eventId?: string
  onCounts?: (counts: { in: number; total: number }) => void
}) {
  const count = useCallback(() => {
    try {
      return listQueuedScans(window.localStorage, eventId).length
    } catch {
      return 0
    }
  }, [eventId])
  const waiting = useSyncExternalStore(subscribe, count, none)
  const [sending, setSending] = useState(false)
  const [stuck, setStuck] = useState<Stuck>(null)
  const [tally, setTally] = useState<Tally>(EMPTY)
  const running = useRef(false)

  const send = useCallback(async () => {
    if (running.current) return
    let store: Storage
    try {
      store = window.localStorage
    } catch {
      return
    }
    const scans = listQueuedScans(store, eventId)
    if (!scans.length) return
    running.current = true
    setSending(true)
    let problem: Stuck = null
    try {
      const groups = new Map<string, QueuedScan[]>()
      for (const s of scans) groups.set(`${s.eventId}|${s.shift ?? ''}`, [...(groups.get(`${s.eventId}|${s.shift ?? ''}`) ?? []), s])
      for (const group of groups.values()) {
        for (let i = 0; i < group.length; i += BATCH) {
          const part = group.slice(i, i + BATCH)
          const res = await syncDoorScans(part[0].eventId, part[0].shift, part.map(({ id, token, scannedAt }) => ({ id, token, scannedAt })))
          if (!res.ok) {
            problem = res.error
            break
          }
          const done = res.scans.filter((s) => s.outcome !== 'retry')
          if (done.length < part.length) problem = 'retry'
          setTally((t) => ({
            admitted: t.admitted + done.filter((s) => s.outcome === 'admitted').length,
            duplicate: [...t.duplicate, ...done.filter((s) => s.outcome === 'duplicate').map((s) => s.holderName ?? 'Guest')],
            review: t.review + done.filter((s) => s.outcome === 'review').length,
            not_a_ticket: t.not_a_ticket + done.filter((s) => s.outcome === 'not_a_ticket').length,
          }))
          forgetScans(store, done.map((s) => s.id))
          if (res.counts) onCounts?.(res.counts)
        }
      }
    } catch {
      problem = 'offline'
    } finally {
      running.current = false
      setSending(false)
      setStuck(problem)
    }
  }, [eventId, onCounts])

  useEffect(() => {
    const online = () => void send()
    const first = setTimeout(online, 0)
    const timer = setInterval(online, RETRY_MS)
    window.addEventListener('online', online)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
      window.removeEventListener('online', online)
    }
  }, [send])

  const sent = tally.admitted + tally.duplicate.length + tally.review + tally.not_a_ticket
  if (!waiting && !sent) return null
  const names = tally.duplicate.slice(0, 3).join(', ') + (tally.duplicate.length > 3 ? ` and ${tally.duplicate.length - 3} more` : '')

  return (
    <div role="status" className="space-y-2 rounded-card bg-surface p-3 text-body-sm text-text">
      {waiting > 0 && (
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="font-bold">{waiting === 1 ? '1 scan waiting to send' : `${waiting} scans waiting to send`}</p>
            <p className="text-muted">{stuck ? STUCK[stuck] : 'Keep this page open until they send.'}</p>
          </div>
          <Button size="sm" variant="secondary" disabled={sending} onClick={() => void send()}>
            {sending ? 'Sending' : 'Send now'}
          </Button>
        </div>
      )}
      {sent > 0 && (
        <div className="flex items-start justify-between gap-3">
          <ul>
            {tally.admitted > 0 && <li>{tally.admitted} checked in from offline scans.</li>}
            {tally.duplicate.length > 0 && <li>Already in before the scan was sent: {names}.</li>}
            {tally.review > 0 && <li>{tally.review} sent to the host to review. Nobody was checked in from {tally.review === 1 ? 'it' : 'them'}.</li>}
            {tally.not_a_ticket > 0 && <li>{tally.not_a_ticket} not a ticket for this event.</li>}
          </ul>
          <Button size="sm" variant="ghost" onClick={() => setTally(EMPTY)}>
            Done
          </Button>
        </div>
      )}
    </div>
  )
}
