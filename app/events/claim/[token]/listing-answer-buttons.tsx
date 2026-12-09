'use client'

import { useState, useTransition } from 'react'
import { Loader2 } from 'lucide-react'
import { answerListingAction } from './actions'
import { buttonClasses } from '@/components/ui/button'

/** ASK BEFORE LISTING (LIVE-3252): the organizer's two plain answers, from the link we sent, no account
 *  needed. "Keep it up" records their yes; "Take it down" removes it at once. */
export function ListingAnswerButtons({
  token,
  showKeep = true,
  downLabel = 'Take it down',
}: {
  token: string
  showKeep?: boolean
  /** LIVE-3263: a private claim draft is deleted, not taken down. */
  downLabel?: string
}) {
  const [pending, startTransition] = useTransition()
  const [which, setWhich] = useState<'yes' | 'no' | null>(null)
  const [error, setError] = useState<string | null>(null)

  function answer(a: 'yes' | 'no') {
    if (pending) return
    setError(null)
    setWhich(a)
    startTransition(async () => {
      // On success the action redirects; only errors return.
      const res = await answerListingAction(token, a)
      if (res?.error) setError(res.error)
    })
  }

  return (
    <div className="space-y-2">
      {error && (
        <p className="rounded-lg border border-danger/40 bg-danger-bg px-3 py-2 text-body-sm text-danger">{error}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {showKeep && (
          <button type="button" onClick={() => answer('yes')} disabled={pending} className={buttonClasses('secondary', 'md')}>
            {pending && which === 'yes' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Keep it up
          </button>
        )}
        <button type="button" onClick={() => answer('no')} disabled={pending} className={buttonClasses('secondary', 'md')}>
          {pending && which === 'no' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {downLabel}
        </button>
      </div>
    </div>
  )
}
