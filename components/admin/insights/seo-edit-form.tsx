'use client'

import { useState, useTransition, type FormEvent, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { NOT_SENT } from '@/lib/ui/not-sent'

/** A form on the Insights Search tab that says what went wrong (LIVE-4668). What was typed stays until it is saved. */
export function SeoEditForm({ action, className, children }: { action: (form: FormData) => Promise<{ error?: string }>; className?: string; children: ReactNode }) {
  const [pending, start] = useTransition()
  const [error, setError] = useState('')

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (pending) return
    const form = e.currentTarget
    const data = new FormData(form)
    setError('')
    start(async () => {
      let failed: string | undefined
      try {
        failed = (await action(data)).error
      } catch {
        failed = NOT_SENT
      }
      if (failed) setError(failed)
      else form.reset()
    })
  }

  return (
    <form onSubmit={submit} aria-busy={pending}>
      <fieldset disabled={pending} className={cn('min-w-0', className)}>{children}</fieldset>
      {error && <p role="alert" className="mt-2 text-body-sm text-danger">{error}</p>}
    </form>
  )
}
