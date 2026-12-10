'use client'

import { useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { JoinPrompt } from '../join-prompt'

// THE EVENT ACTIVITY, SIGNED OUT (owner, 2026-10-14: "chat box (pop up to join)"; 2026-12-10: the guest page wears
// the signed-in event page's look). It is drawn like the member page's Activity block (components/events/
// event-activity.tsx): the heading, the "Say hi before the event." composer and the quiet line under it. A visitor
// sees where to say hi, and the first tap on the composer asks them to join. No message is read or shown here: the
// page is ISR and public, and a thread is members' talk.

export function PublicEventChat({
  title,
  joinHref,
  going,
  ended = false,
}: {
  title: string
  joinHref: string
  going: number | null
  ended?: boolean
}) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)

  return (
    <section aria-label="Event activity">
      <h2 className="mb-3 text-body-sm font-bold text-text">Activity</h2>
      <button
        type="button"
        className="mb-4 flex w-full flex-col gap-6 rounded-card border border-border bg-surface p-3 text-left"
        onClick={() => setOpen(true)}
      >
        <span className="text-body-sm text-subtle">
          {ended ? 'Say thanks, share a moment, tag a friend.' : 'Say hi before the event.'}
        </span>
        <span className="self-end rounded-pill bg-primary-bg px-3 py-1 text-meta font-semibold text-primary-strong">Post</span>
      </button>
      <p className="text-body-sm text-subtle">
        {going && going > 1
          ? `${going} people are going. Say hi before you show up.`
          : ended
            ? 'No notes yet. Leave the first one.'
            : 'Quiet so far. Be the first to say hi.'}
      </p>

      <JoinPrompt
        open={open}
        dialogRef={dialog}
        dismissible
        onDismiss={() => setOpen(false)}
        title={<>Join the <span className="serif">conversation.</span></>}
        joinHref={joinHref}
        joinLabel="Join free"
        loginHref={`/sign-in?next=${encodeURIComponent(pathname ?? '/events')}`}
        secondary={<a href="#rsvp" className="btn lg" onClick={() => setOpen(false)}>RSVP as a guest</a>}
        footer={<button type="button" className="btn txt sm" onClick={() => setOpen(false)}>Not now</button>}
      >
        Chat with everyone going to {title}. Make a free Frequency account to post, see who is coming and get a
        nudge before it starts.
      </JoinPrompt>
    </section>
  )
}
