'use client'

import Link from 'next/link'
import { useId, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { draftEmailFromAsk } from '@/lib/spaces/email-ask-actions'
import { EMAIL_STARTS } from '@/lib/spaces/email-starts'
import { emailWriteHref } from '@/lib/spaces/email-app-core'
import { Icon } from './icons'
import { KitInput } from './kit-field'
import { VeraVoice } from './vera-voice'

// "TELL VERA WHAT YOU WANT TO SEND" (EMAIL-190, canvas D1 `section.vera`, P1 `section.vera.v`; ADR-2044). One
// sentence in, a draft out: the action saves Vera's first draft and the writer opens it, where the owner reads
// and changes it. Nothing sends from here. On a failure the sentence stays and a plain note says why.

type Look = 'desk' | 'phone' | 'first-desk' | 'first-phone'

function useAsk(spaceId: string, slug: string) {
  const router = useRouter()
  const [ask, setAsk] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (ask.trim().length < 3 || pending) return
    setError(null)
    start(async () => {
      const res = await draftEmailFromAsk(spaceId, ask)
      if ('error' in res) {
        setError(res.error)
        return
      }
      router.push(emailWriteHref(slug, { edit: res.data.id }))
    })
  }
  const hear = (text: string) => setAsk((cur) => (cur.trim() ? `${cur.trim()} ${text}` : text).slice(0, 400))
  return { ask, setAsk, hear, error, pending, submit, ready: ask.trim().length >= 3 }
}

/** The "Or start from" pills: each opens the writer on that start. */
export function EmailStarts({ slug, look }: { slug: string; look: Look }) {
  const starts = look === 'first-phone' ? EMAIL_STARTS.filter((s) => s.kind !== 'winback') : EMAIL_STARTS
  return (
    <div className={look === 'first-phone' ? 'f w em-pstarts' : 'f w em-starts'}>
      {look !== 'first-phone' && <span className="t2">Or start from</span>}
      {starts.map((s) => (
        <Link key={s.kind} className="pill" href={emailWriteHref(slug, { start: s.kind })}>{s.label}</Link>
      ))}
    </div>
  )
}

export function EmailVeraAsk({ spaceId, slug, look, placeholder }: { spaceId: string; slug: string; look: Look; placeholder: string }) {
  const id = useId()
  const a = useAsk(spaceId, slug)
  const label = look === 'phone' || look === 'first-phone' ? 'Tell Vera what to send' : 'Tell Vera what you want to send'
  const status = a.pending ? <p className="t2 em-vnote" role="status">Vera is writing. You read and change it before anything goes out.</p> : null
  const err = a.error ? <p className="t2 em-vnote dng" role="alert">{a.error}</p> : null
  const input = (cls: string) => (
    <KitInput
      id={id}
      className={`em-vin${cls}`}
      type="text"
      value={a.ask}
      maxLength={400}
      placeholder={placeholder}
      disabled={a.pending}
      onChange={(e) => a.setAsk(e.target.value)}
    />
  )

  if (look === 'phone') {
    return (
      <form className="vera v em-pvera" aria-label="Ask Vera" onSubmit={a.submit} aria-busy={a.pending}>
        <div className="f">
          <span className="orb s" aria-hidden="true" />
          <label className="lab" htmlFor={id}>{label}</label>
        </div>
        <div className="f">
          <span className="g">{input('')}</span>
          <VeraVoice phone onText={a.hear} disabled={a.pending} />
          <button className="ib t ask" type="submit" aria-label="Draft it" disabled={!a.ready || a.pending}>
            <Icon name="send" />
          </button>
        </div>
        {status}
        {err}
      </form>
    )
  }
  if (look === 'first-phone') {
    return (
      <form className="vera v em-pfvera" aria-label="Ask Vera" onSubmit={a.submit} aria-busy={a.pending}>
        <div className="f">
          <span className="orb" aria-hidden="true" />
          <span className="g v">
            <label className="lab" htmlFor={id}>{label}</label>
            {input(' em-pfin')}
          </span>
        </div>
        <button className="btn pa full" type="submit" disabled={!a.ready || a.pending}>{a.pending ? 'Vera is writing' : 'Draft it'}</button>
        {status}
        {err}
      </form>
    )
  }
  return (
    <form className="vera em-vera" aria-label="Ask Vera" onSubmit={a.submit} aria-busy={a.pending}>
      <div className="f em-vrow">
        <span className="orb" aria-hidden="true" />
        <span className="g v em-vlab">
          <label className="lab" htmlFor={id}>{label}</label>
          {input('')}
        </span>
        <VeraVoice onText={a.hear} disabled={a.pending} />
        <button className="btn pa lg" type="submit" disabled={!a.ready || a.pending}>{a.pending ? 'Vera is writing' : 'Draft it'}</button>
      </div>
      <EmailStarts slug={slug} look={look} />
      {status}
      {err}
    </form>
  )
}
