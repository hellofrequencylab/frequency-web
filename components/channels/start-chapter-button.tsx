'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Sparkles } from 'lucide-react'
import { startChapterAction } from '@/app/(main)/channels/actions'
import { buttonClasses } from '@/components/ui/button'
import { NOT_TAKING_CHAPTERS } from '@/lib/programs/refusal'

// A missed response must not make a second draft. The two launch controls share one
// pending attempt per tab, member and Program. Only keep a random token, never draft data.
// The in-memory fallback covers browsers that disallow storage.
const pendingStarts = new Map<string, string>()

function chapterAttempt(scope: string) {
  let key = pendingStarts.get(scope)
  try {
    key ??= sessionStorage.getItem(scope) ?? undefined
  } catch { /* storage restricted */ }
  key ||= crypto.randomUUID()
  pendingStarts.set(scope, key)
  try { sessionStorage.setItem(scope, key) } catch { /* memory only */ }
  return key
}

function finishAttempt(scope: string, key: string) {
  if (pendingStarts.get(scope) === key) pendingStarts.delete(scope)
  try {
    if (sessionStorage.getItem(scope) === key) sessionStorage.removeItem(scope)
  } catch { /* memory only */ }
}

// The "Start a Chapter" CTA on a program Channel. A Chapter is a local Circle
// running the channel's model; starting one is the Remix flow (blueprint →
// private draft you own), so this mirrors RemixButton / StarterClaim: client
// component, useTransition pending state, inline error, then route into the
// draft builder. The action enforces the real-member + circle.create gates
// server-side (ADR-891). circle.create is open to any signed-in member
// (FIRST ONE FREE, ADR-908); LIVE-409 dropped the CrewGate wrapper that
// would have shown an upgrade popup if that capability were ever false.

export function StartChapterButton({
  channelId,
  viewerProfileId,
  label = 'Start a Chapter',
  className,
}: {
  channelId: string
  viewerProfileId?: string | null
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
        const scope = `frequency.chapter.start.${viewerProfileId}.${channelId}`
        const attempt = viewerProfileId ? { profileId: viewerProfileId, key: chapterAttempt(scope) } : undefined
        const res = attempt ? await startChapterAction(channelId, attempt) : await startChapterAction(channelId)
        // A temporary pause could have interrupted a partially saved launch.
        if (attempt && (!('refused' in res) || res.refused !== NOT_TAKING_CHAPTERS)) {
          finishAttempt(scope, attempt.key)
        }
        if ('refused' in res) {
          // The Program said no (paused since this page was drawn). Its line comes back as data,
          // so it reads the same in a production build, and the page is drawn again.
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
