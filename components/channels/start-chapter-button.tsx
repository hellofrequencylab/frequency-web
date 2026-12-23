'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Sparkles } from 'lucide-react'
import { startChapterAction } from '@/app/(main)/channels/actions'
import { buttonClasses } from '@/components/ui/button'

// The "Start a Chapter" CTA on a program Channel. A Chapter is a local Circle
// running the channel's model; starting one is the Remix flow (blueprint →
// private draft you own), so this mirrors RemixButton / StarterClaim: client
// component, useTransition pending state, inline error, then route into the
// draft builder. The action enforces the real-member + circle.create gates
// server-side (ADR-891). circle.create is open to any signed-in member
// (FIRST ONE FREE, ADR-908); LIVE-409 dropped the CrewGate wrapper that
// would have shown an upgrade popup if that capability were ever false.

/**
 * What a program Channel shows where "Start a Chapter" would go while the Space that runs the
 * Program has enrollment closed: the Program's own line, and no button, because the server would
 * refuse the press (lib/channels/programs.ts startChapter). The page decides with
 * closedToNewChaptersLine (lib/programs/refusal.ts) from its own read of the enrollment.
 */
export function ChaptersClosedLine({ line, className }: { line: string; /** Text colour where muted-on-surface would not read, such as on the cover band. */ className?: string }) {
  return (
    <p data-chapters-closed className={className ?? 'text-body-sm text-muted'}>
      {line}
    </p>
  )
}

export function StartChapterButton({
  channelId,
  label = 'Start a Chapter',
  className,
}: {
  channelId: string
  label?: string
  /** Overrides the default filled-primary style — the channel header's hero actions pass
   *  the glassy on-ink HERO_ACTION_CLASS so Tune in stays the one filled CTA. */
  className?: string
  /** @deprecated Starting a Chapter is a Circle compose act (LIVE-409). Sign-in is
   *  still required at the action. Drop this at the call sites. */
  canCreate?: boolean
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const startAChapter = () => {
    setError(null)
    start(async () => {
      try {
        const res = await startChapterAction(channelId)
        if ('refused' in res) {
          // The Program said no (closed or paused since this page was drawn). Its own line comes
          // back as data, so it reads the same in a production build, and the page is drawn
          // again so the closed state replaces this button.
          setError(res.refused)
          router.refresh()
          return
        }
        router.push(`/circles/${res.slug}/edit`)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not start your Chapter. Try again.')
      }
    })
  }

  return (
    <div>
      <button
        type="button"
        onClick={startAChapter}
        disabled={pending}
        title="You get a private draft to shape before anyone sees it."
        className={className ? `${className} disabled:opacity-60` : buttonClasses('primary', 'md', 'whitespace-nowrap')}
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />}
        {pending ? 'Starting…' : label}
      </button>
      {error && <p role="alert" className="mt-1.5 text-meta text-danger">{error}</p>}
    </div>
  )
}
