'use client'

import { useState, useTransition } from 'react'
import { Button, buttonClasses } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, Input } from '@/components/ui/field'
import { answerOffer } from './actions'

/** The question. The box starts empty, it is its own line, and the offer opens with or without it. */
export function OfferAnswerForm({ slug, medium, onward, signedIn, consentLabel }: {
  slug: string
  medium: 'qr' | 'nfc'
  onward: string
  signedIn: boolean
  consentLabel: string
}) {
  const [email, setEmail] = useState('')
  const [company, setCompany] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    start(async () => {
      try {
        const res = await answerOffer({ slug, medium, email, agreed, company })
        if ('error' in res) setError(res.error)
        // A full load on purpose: the offer may be another site or a file the app router cannot open.
        else window.location.assign(res.to)
      } catch {
        setError('That did not go through. Try again, or open the offer without it.')
      }
    })
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5 text-left">
      {!signedIn && (
        <div className="jx-f"><label htmlFor="offer-email">
          Email (optional)
          <Input id="offer-email" type="email" autoComplete="email" placeholder="you@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label></div>
      )}
      <Checkbox
        checked={agreed}
        onChange={(e) => setAgreed(e.target.checked)}
        label={consentLabel}
        hint={signedIn ? 'They would write to the email on your account.' : undefined}
      />
      <div aria-hidden className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
        <Field label="Company">
          <Input type="text" tabIndex={-1} autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} />
        </Field>
      </div>
      {error && <p role="alert" className="text-body-sm text-danger">{error}</p>}
      <Button type="submit" disabled={pending}>{pending ? 'One moment…' : 'Open the offer'}</Button>
      {error && <a className={buttonClasses('secondary')} href={onward}>Open it without this</a>}
    </form>
  )
}
