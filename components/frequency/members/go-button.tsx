'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { answerEvent } from '@/app/(main)/events/answer-actions'
import { isError } from '@/lib/action-result'
import { saidYes, YES_LABEL, type EventAnswer } from '@/lib/events/event-answer'
import { FqIcon } from '@/components/frequency/icon'

// THE "GO / GOING" SWAP, MADE REAL (Frequency member kit, templates/members/Events.html). The
// reference toggles a label with `data-swap="Go|Going" data-cls="pa"`; here the press writes the
// viewer's own RSVP through `answerEvent` (setRsvpStatus, the event page's own write), so every server gate (booking window, capacity, approval, cancelled) still decides. The
// label flips at once, then shows what was recorded (a seat, a waitlist place or a request), and settles
// back if the write is refused.
//
// It sits inside a row that is itself a link to the event, so the press stops the navigation.

export function GoButton({
  eventId,
  slug,
  going,
  answer = going ? 'going' : null,
  size = 'sm',
}: {
  eventId: string
  slug: string
  /** The viewer's real answer: true when their RSVP row says going. */
  going: boolean
  /** The fuller answer, where the page has it: a waitlist place or an open request is not Going. */
  answer?: EventAnswer | null
  /** `sm` in a card row; `md` where it is the panel's one action (Circle.html's Next meetup is a full
   *  `btn pa`, the iridescent primary in both states). */
  size?: 'sm' | 'md'
}) {
  const router = useRouter()
  const [said, setSaid] = useState<EventAnswer | null>(answer)
  const on = saidYes(said)
  const [pending, start] = useTransition()
  const [failed, setFailed] = useState<string | null>(null)

  function press(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    const before = said
    const next = !on
    setSaid(next ? 'going' : null)
    setFailed(null)
    start(async () => {
      const res = await answerEvent(eventId, next ? 'going' : 'not_going', slug)
      if (isError(res)) {
        setSaid(before)
        setFailed(res.error)
        return
      }
      setSaid(res.data)
      router.refresh()
    })
  }

  return (
    <button
      type="button"
      className={size === 'md' ? 'btn pa' : on ? 'btn sm pa' : 'btn sm'}
      aria-pressed={on}
      disabled={pending}
      onClick={press}
      title={failed ?? undefined}
    >
      <FqIcon name={said === 'going' ? 'check' : on ? 'clock' : 'plus'} />
      {saidYes(said) ? YES_LABEL[said] : 'Go'}
    </button>
  )
}
