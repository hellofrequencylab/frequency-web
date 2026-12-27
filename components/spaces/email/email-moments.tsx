'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarDays } from 'lucide-react'
import { Button, buttonClasses } from '@/components/ui/button'
import { SectionHeader } from '@/components/ui/section-header'
import { draftEmailFromAsk } from '@/lib/spaces/email-ask-actions'
import { setMomentNotNow } from '@/lib/spaces/email-moments-actions'
import type { EmailMoment } from '@/lib/spaces/email-moments-core'

// GOOD MOMENTS TO WRITE (EMAIL-158, plan 3.2, screens S1 / S1a / S1b). Each moment is something happening in
// the Space that is worth an email. "Review and send" asks Vera for a first draft from the moment's facts and
// opens it in the writer (ADR-2044: drafts anywhere in Email, nothing sends until the owner says so); with Vera
// off it opens the event invite start. "Not now" sets the moment aside for good, with an Undo.

export function EmailMoments({
  spaceId,
  slug,
  moments,
  vera,
  readOnly,
}: {
  spaceId: string
  slug: string
  moments: EmailMoment[]
  vera: boolean
  readOnly: boolean
}) {
  const router = useRouter()
  const [hidden, setHidden] = useState<string[]>([])
  const [undo, setUndo] = useState<EmailMoment | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [, start] = useTransition()
  const base = `/spaces/${slug}/settings/email`
  const shown = moments.filter((m) => !hidden.includes(m.key))

  function review(m: EmailMoment) {
    setError(null)
    setBusy(m.key)
    start(async () => {
      const res = await draftEmailFromAsk(spaceId, m.ask)
      setBusy(null)
      if ('error' in res) {
        setError(res.error)
        return
      }
      router.push(`${base}?edit=${encodeURIComponent(res.data.id)}`)
    })
  }

  function notNow(m: EmailMoment, yes: boolean) {
    setError(null)
    setHidden((h) => (yes ? [...h, m.key] : h.filter((k) => k !== m.key)))
    setUndo(yes ? m : null)
    start(async () => {
      const res = await setMomentNotNow(spaceId, slug, m.key, yes)
      if ('error' in res) {
        setError(res.error)
        setHidden((h) => (yes ? h.filter((k) => k !== m.key) : [...h, m.key]))
        setUndo(null)
      }
    })
  }

  return (
    <section aria-labelledby="email-moments">
      <SectionHeader id="email-moments" title="Good moments to write" count={shown.length || undefined} />
      {shown.length === 0 ? (
        <div className="mt-3 rounded-card border border-border bg-surface p-5 lift-1">
          <p className="text-card-title text-text">Nothing to write today</p>
          <p className="mt-1 text-body-sm text-muted">When something happens in your Space, a moment will be waiting here.</p>
        </div>
      ) : (
        <ul className="mt-3 space-y-3">
          {shown.map((m) => (
            <li key={m.key} className="rounded-card border border-border bg-surface p-5 lift-1">
              <p className="flex items-center gap-2 text-card-title text-text">
                <CalendarDays className="h-4 w-4 shrink-0 text-subtle" aria-hidden />
                {m.title}
              </p>
              <p className="mt-1 text-body-sm text-muted">
                {m.detail}. {vera ? 'Vera will write a short invite you can change.' : 'Start from an event invite.'}
              </p>
              {!readOnly && (
                <div className="mt-4 flex flex-wrap gap-3">
                  {vera ? (
                    <Button onClick={() => review(m)} loading={busy === m.key} disabled={busy !== null}>
                      {busy === m.key ? 'Vera is writing' : 'Review and send'}
                    </Button>
                  ) : (
                    <Link href={`${base}?start=event`} className={buttonClasses('primary', 'md')}>Review and send</Link>
                  )}
                  <Button variant="secondary" onClick={() => notNow(m, true)} disabled={busy !== null}>Not now</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {undo && (
        <p role="status" className="mt-3 flex flex-wrap items-center gap-3 text-body-sm text-muted">
          We will not ask about this again.
          <Button variant="ghost" onClick={() => notNow(undo, false)}>Undo</Button>
        </p>
      )}
      {error && <p role="alert" className="mt-3 text-body-sm text-danger">{error}</p>}
    </section>
  )
}
