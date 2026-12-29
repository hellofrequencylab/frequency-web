'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { sendSpaceEmailNow, unscheduleSpaceEmail } from '@/lib/spaces/email-editor-actions'
import { emailWriteHref } from '@/lib/spaces/email-app-core'
import { UNDO_SECONDS } from '@/lib/spaces/email-review-core'
import { notReachedNote } from '@/lib/spaces/send-limit-note'
import { Icon } from './icons'

// THE 10 SECOND UNDO (EMAIL-193, canvas D5 / P6 "Sent, with a 10 second undo"). Review hands a send here and goes
// back to Emails; the toast counts down with Undo, and only when it reaches zero does the send leave. It lives in the
// Email app's frame, so it keeps counting while the owner moves between Email pages. Leaving Email before the count
// ends sends nothing, which is the safe way round. A schedule gets the same toast, and Undo puts it back to a draft.

interface Held {
  kind: 'send' | 'schedule'
  spaceId: string
  slug: string
  id: string
  /** "Sending to 214 people" or "Scheduled for tomorrow 8:00 AM". */
  words: string
  left: number
}

type Shown =
  | { kind: 'held'; held: Held }
  | { kind: 'busy'; text: string }
  | { kind: 'done'; text: string }
  | { kind: 'failed'; text: string; href: string }

interface Queue {
  holdSend: (h: Omit<Held, 'kind' | 'left'>) => void
  noteScheduled: (h: Omit<Held, 'kind' | 'left'>) => void
}

const QueueContext = createContext<Queue | null>(null)

/** The queue, or null outside the Email app (then Review sends at once, after its own undo). */
export function useSendQueue(): Queue | null {
  return useContext(QueueContext)
}

export function EmailSendQueue({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [shown, setShown] = useState<Shown | null>(null)
  const done = useRef<ReturnType<typeof setTimeout> | null>(null)

  const finish = useCallback((next: Shown | null, clearAfterMs = 0) => {
    if (done.current) clearTimeout(done.current)
    setShown(next)
    if (next && clearAfterMs) done.current = setTimeout(() => setShown(null), clearAfterMs)
  }, [])

  const run = useCallback(
    async (h: Held) => {
      if (h.kind === 'schedule') {
        finish(null)
        return
      }
      finish({ kind: 'busy', text: h.words })
      const res = await sendSpaceEmailNow(h.spaceId, h.slug, h.id)
      if ('error' in res) {
        finish({ kind: 'failed', text: 'That did not go through. Your email is safe and nobody has had it.', href: emailWriteHref(h.slug, { edit: h.id }) })
        return
      }
      const n = res.data.recipientCount
      // EMAIL-206: when the Space's sending limit stopped it short, say who was left out (and keep it up longer).
      const left = notReachedNote(res.data.notReached)
      finish({ kind: 'done', text: `Sent to ${n.toLocaleString('en-US')} ${n === 1 ? 'person' : 'people'}.${left}` }, left ? 15000 : 6000)
      router.refresh()
    },
    [finish, router],
  )

  // One tick a second while something is held; at zero the send leaves (or the schedule stands).
  useEffect(() => {
    if (shown?.kind !== 'held') return
    const h = shown.held
    if (h.left <= 0) {
      const t = setTimeout(() => void run(h), 0)
      return () => clearTimeout(t)
    }
    const t = setTimeout(() => setShown((s) => (s?.kind === 'held' ? { kind: 'held', held: { ...s.held, left: s.held.left - 1 } } : s)), 1000)
    return () => clearTimeout(t)
  }, [shown, run])

  useEffect(() => () => {
    if (done.current) clearTimeout(done.current)
  }, [])

  const undo = async () => {
    if (shown?.kind !== 'held') return
    const h = shown.held
    if (h.kind === 'send') {
      finish({ kind: 'done', text: 'Not sent. It is still in your drafts.' }, 5000)
      return
    }
    finish({ kind: 'busy', text: 'Taking it off the schedule' })
    const res = await unscheduleSpaceEmail(h.spaceId, h.slug, h.id)
    finish({ kind: 'done', text: 'error' in res ? res.error : 'Not scheduled. It is a draft again.' }, 5000)
    router.refresh()
  }

  const queue: Queue = {
    holdSend: (h) => finish({ kind: 'held', held: { ...h, kind: 'send', left: UNDO_SECONDS } }),
    noteScheduled: (h) => finish({ kind: 'held', held: { ...h, kind: 'schedule', left: UNDO_SECONDS } }),
  }

  return (
    <QueueContext.Provider value={queue}>
      {children}
      {shown && (
        <div className="toast em-qtoast" role="status" aria-live="polite">
          <Icon name={shown.kind === 'failed' ? 'alert' : shown.kind === 'busy' ? 'refresh' : 'check'} />
          <span>
            {shown.kind === 'held'
              ? shown.held.kind === 'send'
                ? `${shown.held.words} in ${shown.held.left} ${shown.held.left === 1 ? 'second' : 'seconds'}`
                : shown.held.words
              : shown.text}
          </span>
          {shown.kind === 'held' && <button type="button" onClick={() => void undo()}>Undo</button>}
          {shown.kind === 'failed' && <a className="em-qbtn" href={shown.href}>Open it</a>}
          {shown.kind === 'done' && <button type="button" onClick={() => finish(null)}>OK</button>}
        </div>
      )}
    </QueueContext.Provider>
  )
}
