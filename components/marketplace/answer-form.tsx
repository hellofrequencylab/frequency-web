'use client'

import { useState, useTransition, type FormEvent, type ReactNode } from 'react'
import { tellConnectionLost } from '@/components/studio/spark/lost-connection'

export type FormAnswer = { ok: true } | { error: string }

/** A seller's form that says what happened. A plain server-action form looks the same whether the save landed or
 *  was refused, and clears what was typed either way; this keeps the typing and shows the reason (LIVE-4840). */
export function AnswerForm({
  action,
  saved = 'Saved.',
  clearOnSave = false,
  className,
  children,
}: {
  action: (formData: FormData) => Promise<FormAnswer | void>
  saved?: string
  /** For an "add another" form: empties it once saved, so a second press cannot add the same thing twice. */
  clearOnSave?: boolean
  className?: string
  children: ReactNode
}) {
  const [answer, setAnswer] = useState<FormAnswer | null>(null)
  const [round, setRound] = useState(0)
  const [pending, start] = useTransition()

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    setAnswer(null)
    start(async () => {
      let lost = false
      const result = await action(formData).catch(
        tellConnectionLost((error) => {
          lost = true
          setAnswer({ error })
        }),
      )
      if (lost) return
      const next = result ?? { ok: true as const }
      setAnswer(next)
      if (clearOnSave && 'ok' in next) setRound((n) => n + 1)
    })
  }

  return (
    <form onSubmit={submit}>
      <fieldset key={round} disabled={pending} className={className}>
        {children}
      </fieldset>
      {answer && ('error' in answer ? (
        <p role="alert" className="mt-2 text-body-sm text-danger">{answer.error}</p>
      ) : (
        <p role="status" className="mt-2 text-body-sm text-success">{saved}</p>
      ))}
    </form>
  )
}
