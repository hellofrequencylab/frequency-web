'use client'

import { useEffect, useState, useTransition } from 'react'
import { Loader2, Zap } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { claimByLinkAction, claimEventAction } from './actions'
import { buttonClasses } from '@/components/ui/button'
import type { UtmCarry } from '@/lib/attribution/utm-carry'
import { CLAIM_LINK_COOKIE, CLAIM_LINK_MAX_AGE, claimLinkCookieValue } from '@/lib/events/remembered-claim'
import { OutreachStepView, outreachStepClick } from '@/components/analytics/outreach-step'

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
  oneTapFallbackHref,
  rememberSlug,
}: {
  token: string
  size?: 'md' | 'lg'
  utm?: UtmCarry
  auto?: boolean
  /** LIVE-3263: on a private claim draft the same claim is the organizer's Publish. */
  label?: string
  /** LIVE-3501: set for a SIGNED-OUT organizer on their own claim link. The tap signs them in as the address
   *  we mailed the link to and claims at once; when that cannot be proven it goes here (the sign-up door). */
  oneTapFallbackHref?: string
  /** LIVE-3533: the event's slug, set for a signed-out organizer on their claim link. The browser remembers the
   *  link for a week so a sign-up by any door still comes back to Claim (lib/events/remembered-claim.ts). */
  rememberSlug?: string
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function handleClaim() {
    if (pending) return
    setError(null)
    // EMAIL-127: the claim (or, on a private draft, the publish) press, counted first-party with the outreach tags.
    outreachStepClick('claim')
    startTransition(async () => {
      // On success the action redirects to the event page; only errors (or the one-tap fallback) return.
      if (oneTapFallbackHref) {
        const res = await claimByLinkAction(token, utm)
        if (res && 'fallback' in res) router.push(oneTapFallbackHref)
        else if (res?.error) setError(res.error)
        return
      }
      const res = await claimEventAction(token, utm)
      if (res?.error) setError(res.error)
    })
  }

  useEffect(() => {
    if (!rememberSlug) return
    const secure = window.location.protocol === 'https:' ? '; secure' : ''
    document.cookie = `${CLAIM_LINK_COOKIE}=${encodeURIComponent(claimLinkCookieValue(rememberSlug, token))}; path=/; max-age=${CLAIM_LINK_MAX_AGE}; samesite=lax${secure}`
  }, [rememberSlug, token])

  useEffect(() => {
    if (!auto || autoClaimStarted) return
    // A signed-out one-tap button never fires by itself: only a tap may sign someone in (LIVE-3501).
    if (oneTapFallbackHref) return
    autoClaimStarted = true
    startTransition(async () => {
      const res = await claimEventAction(token, utm)
      if (res?.error) setError(res.error)
    })
  }, [auto, token, utm, startTransition, oneTapFallbackHref])

  const lg = size === 'lg'

  return (
    <div className="space-y-2">
      {/* EMAIL-127: the claim banner was seen (once per page load, however many banners a theme renders). */}
      <OutreachStepView page="claim" />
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
