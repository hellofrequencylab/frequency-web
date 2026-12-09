'use client'

import { useEffect, useState, useTransition } from 'react'
import { Loader2, Zap } from 'lucide-react'
import { claimEventAction } from './actions'
import { buttonClasses } from '@/components/ui/button'
import type { UtmCarry } from '@/lib/attribution/utm-carry'

// One automatic claim per page load, whichever banner mounts first (a theme can render two).
let autoClaimStarted = false

/** `auto` (LIVE-3237): the visitor tapped Claim signed out, signed up, and came back signed in, so the
 *  claim runs once on arrival. A plain claim link never sets it: opening that link still claims nothing. */
export function ClaimButton({
  token,
  size = 'md',
  utm,
  auto = false,
  label = 'Claim this event',
}: {
  token: string
  size?: 'md' | 'lg'
  utm?: UtmCarry
  auto?: boolean
  /** LIVE-3263: on a private claim draft the same claim is the organizer's Publish. */
  label?: string
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function handleClaim() {
    if (pending) return
    setError(null)
    startTransition(async () => {
      // On success the action redirects to the event page; only errors return.
      const res = await claimEventAction(token, utm)
      if (res?.error) setError(res.error)
    })
  }

  useEffect(() => {
    if (!auto || autoClaimStarted) return
    autoClaimStarted = true
    startTransition(async () => {
      const res = await claimEventAction(token, utm)
      if (res?.error) setError(res.error)
    })
  }, [auto, token, utm, startTransition])

  const lg = size === 'lg'

  return (
    <div className="space-y-2">
      {error && (
        <p className="rounded-lg border border-danger/40 bg-danger-bg px-3 py-2 text-body-sm text-danger">{error}</p>
      )}
      <button
        type="button"
        onClick={handleClaim}
        disabled={pending}
        className={buttonClasses('primary', lg ? 'lg' : 'md', lg ? 'w-full' : undefined)}
      >
        {pending ? (
          <Loader2 className={lg ? 'h-5 w-5 animate-spin' : 'h-4 w-4 animate-spin'} />
        ) : (
          <Zap className={lg ? 'h-5 w-5' : 'h-4 w-4'} />
        )}
        {pending ? (label === 'Claim this event' ? 'Claiming' : 'One moment') : label}
      </button>
    </div>
  )
}
