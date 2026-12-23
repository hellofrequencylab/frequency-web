'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { isError } from '@/lib/action-result'
import { promoteMembership } from '@/lib/spaces/memberships-actions'
import { SITE_DESIGN } from '@/lib/theme/design'

// PROMOTE (ADR-824): flip a waitlist spot to an active membership, or on a paid tier offer the place to be paid for. Space-admin gated server-side;
// the action re-checks capacity so a promotion can't overfill the tier. Under Frequency the button is the
// kit's small text button; DAWN markup is unchanged.

export function MembershipPromoteButton({ membershipId }: { membershipId: string }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [offered, setOffered] = useState(false)
  const [pending, start] = useTransition()

  function promote() {
    setError(null)
    start(async () => {
      const result = await promoteMembership(membershipId)
      if (isError(result)) {
        setError(result.error)
        return
      }
      setOffered(result.data.offered)
      router.refresh()
    })
  }

  if (offered) {
    return (
      <span role="status" className="text-meta text-muted">
        Place offered. They join when they pay.
      </span>
    )
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={promote}
        disabled={pending}
        className={
          SITE_DESIGN === 'frequency'
            ? 'btn sm txt'
            : 'inline-flex items-center gap-1 rounded-control border border-border px-2.5 py-1.5 text-meta font-semibold text-muted transition-colors hover:bg-surface-elevated disabled:opacity-50'
        }
      >
        {pending ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : null}
        Promote
      </button>
      {error && <span className="text-meta text-danger">{error}</span>}
    </span>
  )
}
