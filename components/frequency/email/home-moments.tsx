'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { draftEmailFromAsk } from '@/lib/spaces/email-ask-actions'
import { setMomentNotNow } from '@/lib/spaces/email-moments-actions'
import type { EmailMoment } from '@/lib/spaces/email-moments-core'
import { emailWriteHref } from '@/lib/spaces/email-app-core'
import { Icon } from './icons'

// GOOD MOMENTS TO WRITE (EMAIL-190, canvas D1 "A Space owner sees this", S1). Something happening in the Space
// that is worth an email. "Review and send" asks Vera for a first draft from the moment's facts and opens it
// (nothing sends until the owner says so); with Vera off it opens the event invite start. "Not now" sets the
// moment aside for good, with an Undo.

export function HomeMoments({ spaceId, slug, moments, vera, readOnly }: { spaceId: string; slug: string; moments: EmailMoment[]; vera: boolean; readOnly: boolean }) {
  const router = useRouter()
  const [hidden, setHidden] = useState<string[]>([])
  const [undo, setUndo] = useState<EmailMoment | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [, start] = useTransition()
  const shown = moments.filter((m) => !hidden.includes(m.key))
  if (shown.length === 0 && !undo) return null

  const review = (m: EmailMoment) => {
    setError(null)
    setBusy(m.key)
    start(async () => {
      const res = await draftEmailFromAsk(spaceId, m.ask)
      setBusy(null)
      if ('error' in res) {
        setError(res.error)
        return
      }
      router.push(emailWriteHref(slug, { edit: res.data.id }))
    })
  }
  const notNow = (m: EmailMoment, yes: boolean) => {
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
    <section className="card" aria-labelledby="em-moments">
      <div className="f sb em-ch">
        <h2 className="h2" id="em-moments">Good moments to write</h2>
        {vera && <span className="t2">Drafted by Vera</span>}
      </div>
      <ul className="rows em-rs">
        {shown.map((m) => (
          <li key={m.key} className="f em-top">
            <span className="ic plan"><Icon name="calendar" /></span>
            <span className="g v em-mo">
              <span className="t2">{m.title}</span>
              <span className="t1">{m.detail}</span>
              <span>{vera ? 'Vera will write a short invite you can change.' : 'Start from an event invite.'}</span>
              {!readOnly && (
                <span className="f em-mo-acts">
                  {vera ? (
                    <button className="btn sm ink" type="button" onClick={() => review(m)} disabled={busy !== null}>
                      {busy === m.key ? 'Vera is writing' : 'Review and send'}
                    </button>
                  ) : (
                    <Link className="btn sm ink" href={emailWriteHref(slug, { start: 'event' })}>Review and send</Link>
                  )}
                  <button className="btn sm txt" type="button" onClick={() => notNow(m, true)} disabled={busy !== null}>Not now</button>
                </span>
              )}
            </span>
          </li>
        ))}
        {undo && (
          <li className="f" role="status">
            <span className="g t2">We will not ask about this again.</span>
            <button className="btn sm txt" type="button" onClick={() => notNow(undo, false)}>Undo</button>
          </li>
        )}
      </ul>
      {error && <p className="t2 em-vnote dng" role="alert">{error}</p>}
    </section>
  )
}
