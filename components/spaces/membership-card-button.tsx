'use client'

import { useState, useTransition } from 'react'
import { CreditCard, Loader2 } from 'lucide-react'
import { isError } from '@/lib/action-result'
import { openMembershipCardUpdate } from '@/lib/spaces/memberships-actions'
import { SITE_DESIGN } from '@/lib/theme/design'

// UPDATE THE CARD ON A PAID MEMBERSHIP (LIVE-4801). Sends the member to Stripe's own page for that one
// membership; no card detail is ever typed here. The server is the gate.

export function MembershipCardButton({ membershipId }: { membershipId: string }) {
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function go() {
    setError(null)
    start(async () => {
      const result = await openMembershipCardUpdate(membershipId)
      if (isError(result)) setError(result.error)
      else window.location.href = result.data.url
    })
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={go}
        disabled={pending}
        className={SITE_DESIGN === 'frequency' ? 'btn sm' : 'inline-flex items-center gap-1 rounded-control border border-border px-2.5 py-1 text-meta font-semibold text-text transition-colors hover:bg-surface-elevated disabled:opacity-50'}
      >
        {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <CreditCard className="h-3.5 w-3.5" aria-hidden />}
        Update card
      </button>
      {error && <span role="alert" className="text-2xs font-medium text-danger">{error}</span>}
    </span>
  )
}
