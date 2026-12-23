'use client'

import { startTransition, useActionState, type FormEvent } from 'react'
import type { HousingFormState } from '@/lib/listings/form-state'

type Action = (prev: HousingFormState, formData: FormData) => Promise<HousingFormState>

/** A form action that answers with a message and KEEPS what was typed. React clears an uncontrolled form once
 *  its `action` finishes, refusals included, which would throw away a long listing over one missing field.
 *  Submitting it ourselves avoids that; `action` stays for a page whose script has not loaded yet. */
export function useKeptForm(action: Action) {
  const [state, run] = useActionState(action, null)
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    startTransition(() => run(data))
  }
  return [state, { action: run, onSubmit }] as const
}
