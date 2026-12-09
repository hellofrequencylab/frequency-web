'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Wand2 } from 'lucide-react'
import { remixTemplateAction } from '@/app/(main)/circles/remix-actions'
import { Button } from '@/components/ui/button'

// The "Start this Circle" button on a Starter Circle card (NAMING.md, owner
// 2026-12-09: the label says what it does; "Remix" stays the action's internal name). Remixes the template into a private draft the member
// owns, then routes them into the builder. Client-side because it mutates + navigates.
// The action enforces circle.create (a Remix mints a Circle you host, ADR-891).
// LIVE-409 dropped the CrewGate wrapper; any signed-in member may Remix.
export function RemixButton({
  templateId,
}: {
  templateId: string
  /** @deprecated Remix is a Circle compose act (LIVE-409). Drop it at the call sites. */
  canCreate?: boolean
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const remix = () => {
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
    <div>
      <Button
        type="button"
        onClick={remix}
        disabled={pending}
        title="Start a private draft and make it yours."
        className="w-full"
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Wand2 className="h-4 w-4" aria-hidden />}{' '}
        {pending ? 'Starting…' : 'Start this Circle'}
      </Button>
      {error && <p className="mt-1.5 text-2xs text-danger">{error}</p>}
    </div>
  )
}
