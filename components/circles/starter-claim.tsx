'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Sparkles } from 'lucide-react'
import { remixTemplateAction } from '@/app/(main)/circles/remix-actions'
import { Button } from '@/components/ui/button'

// The "Start this Circle" banner on a Starter Circle page. A Starter is a ready-made
// plan; starting it copies the plan into a private draft the member owns, then
// routes them into the builder (NAMING.md, owner 2026-12-09: the button says what
// it does, "Start this Circle"; "Remix" stays the internal name of the action). Client-side because it mutates + navigates. Errors surface inline;
// the action enforces sign-in, rejects demo profiles, and requires circle.create
// (a claim mints a Circle you host, ADR-891). circle.create is open to any
// signed-in member; LIVE-409 dropped the CrewGate wrapper on this banner.
export function StarterClaim({
  templateId,
}: {
  templateId: string
  /** @deprecated Claiming a Starter Circle is a Circle compose act (LIVE-409). Drop it at the call sites. */
  canCreate?: boolean
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const claim = () => {
    setError(null)
    start(async () => {
      try {
        const res = await remixTemplateAction(templateId)
        router.push(`/circles/${res.slug}/edit`)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not start your draft. Try again.')
      }
    })
  }

  return (
    <div className="mb-6 rounded-card border border-primary-bg bg-primary-bg/40 p-4 dark:bg-primary-bg/15">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-primary-bg text-primary-strong">
            <Sparkles className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-body-sm font-semibold text-text">This is a ready-made plan</p>
            <p className="text-body-sm text-muted">
              Start it and you get a private draft to make your own: your name for it, your day, your
              place. Nobody sees it until you say go.
            </p>
          </div>
        </div>
        <Button
          type="button"
          onClick={claim}
          disabled={pending}
          title="Start a private draft and make it yours."
          className="shrink-0"
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />}
          {pending ? 'Starting…' : 'Start this Circle'}
        </Button>
      </div>
      {error && <p className="mt-2 text-meta text-danger">{error}</p>}
    </div>
  )
}
