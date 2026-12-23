'use client'

import { useRef, useState } from 'react'
import { CalendarPlus, Check, Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useEscapeClose } from '@/components/ui/use-escape-close'

// Client menu for "Subscribe to calendar" (Events B-4 personal feed + EC2 public space feed). Pure
// presentation over a feed URL (resolved server-side) — a button that opens a small panel with copy +
// Google/Apple subscribe actions. No data fetching here; the URL arrives as a prop. The default copy is
// for the PERSONAL member feed (a private token); a public feed (a space calendar) passes its own title
// + description so the microcopy stays truthful (the space slug is public, not a secret).
const PERSONAL_TITLE = 'Your events, in your calendar'
const PERSONAL_DESCRIPTION =
  "Subscribe once and the events you're going to show up in Google or Apple Calendar, and stay current on their own. This link is yours, so keep it private."

export function CalendarSubscribeMenu({
  httpsUrl,
  webcalUrl,
  title = PERSONAL_TITLE,
  description = PERSONAL_DESCRIPTION,
  buttonClassName,
  align = 'end',
}: {
  httpsUrl: string
  webcalUrl: string
  /** Panel heading. Defaults to the personal-feed copy; a public space feed passes its own. */
  title?: string
  /** Panel body. Defaults to the personal-feed copy; a public space feed passes its own (never
   *  "keep it private" — the space feed URL is public). */
  description?: string
  /** The trigger's class, for a design that draws its own button (the Frequency kit's `.btn`). */
  buttonClassName?: string
  /** Which edge of the button the panel lines up with. 'start' where the button sits at the left of a box. */
  align?: 'start' | 'end'
}) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  useEscapeClose(open, () => setOpen(false), triggerRef)

  // Google Calendar's "add by URL" endpoint takes the https feed directly.
  const googleUrl = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(httpsUrl)}`

  async function copy() {
    try {
      await navigator.clipboard.writeText(httpsUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard blocked (rare) — the URL is still visible to copy by hand.
    }
  }

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={buttonClassName ?? 'inline-flex items-center gap-2 rounded-control border border-border px-3 py-2 text-body-sm font-medium text-muted transition-colors hover:bg-surface-elevated hover:text-text'}
      >
        <CalendarPlus className="h-4 w-4" />
        Subscribe to calendar
      </button>

      {open && (
        <>
          {/* Click-away backdrop. */}
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} aria-hidden />
          <div
            // Inside a scrolling dialog the panel can open below the fold, so bring it into view.
            ref={(el) => el?.scrollIntoView?.({ block: 'nearest' })}
            className={`absolute ${align === 'start' ? 'left-0' : 'right-0'} z-20 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-card border border-border bg-surface p-4 shadow-pop`}
          >
            <p className="text-body-sm font-semibold text-text">{title}</p>
            <p className="mt-1 text-2xs leading-relaxed text-muted">{description}</p>

            <div className="mt-3 flex flex-col gap-2">
              <a
                href={webcalUrl}
                className="inline-flex items-center justify-center gap-2 rounded-control bg-primary px-3 py-2 text-body-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover"
              >
                Add to Apple Calendar
              </a>
              <a
                href={googleUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-control border border-border px-3 py-2 text-body-sm font-medium text-text transition-colors hover:bg-surface-elevated"
              >
                Add to Google Calendar
              </a>
              <Button
                type="button"
                onClick={copy}
                variant="secondary" size="sm"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Copied' : 'Copy link'}
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
