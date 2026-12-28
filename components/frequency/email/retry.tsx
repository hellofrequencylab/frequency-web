'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { Icon } from './icons'

// "Try again" on a screen that could not load (EMAIL-190, canvas D1 / P1 "Could not load"): reads the page again.
export function EmailRetry({ reset }: { reset?: () => void }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <button
      className="btn ink"
      type="button"
      disabled={pending}
      onClick={() => start(() => { reset?.(); router.refresh() })}
    >
      <Icon name="refresh" />
      {pending ? 'Trying again' : 'Try again'}
    </button>
  )
}
