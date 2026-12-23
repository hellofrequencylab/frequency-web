'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, X } from 'lucide-react'
import { isError } from '@/lib/action-result'
import { cancelMembership } from '@/lib/spaces/memberships-actions'
import { SITE_DESIGN } from '@/lib/theme/design'

// CANCEL A MEMBERSHIP (client). Calls the cancelMembership server action (the member who joined or a
// space admin may cancel; the server is the gate). On success it refreshes so the surface flips back
// to the join cards (or drops the member from the owner list). A confirm step guards an accidental
// tap. No em/en dashes (CONTENT-VOICE §10). Under Frequency the three buttons are the kit's small text
// buttons, with the ink one for Confirm; DAWN markup is unchanged.

export function MembershipCancelButton({
  membershipId,
  label = 'Cancel membership',
}: {
  membershipId: string
  /** Override for a waitlist row ("Leave the waitlist", ADR-824). */
  label?: string
}) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const fq = SITE_DESIGN === 'frequency'

  function cancel() {
    setError(null)
    start(async () => {
      const result = await cancelMembership(membershipId)
      if (isError(result)) {
        setError(result.error)
        setConfirming(false)
        return
      }
      router.refresh()
    })
  }

  if (confirming) {
    return (
      <span className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={cancel}
          disabled={pending}
          className={fq ? 'btn sm ink' : 'inline-flex items-center gap-1 rounded-control border border-danger px-2.5 py-1 text-meta font-semibold text-danger transition-colors hover:bg-danger-bg disabled:opacity-50'}
        >
          {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
          Yes, {label.charAt(0).toLowerCase() + label.slice(1)}
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          disabled={pending}
          className={fq ? 'btn sm txt' : 'text-meta font-semibold text-muted transition-colors hover:text-text'}
        >
          Keep
        </button>
      </span>
    )
  }

  return (
    <span className="flex shrink-0 flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className={fq ? 'btn sm txt' : 'inline-flex items-center gap-1 rounded-control border border-border px-2.5 py-1 text-meta font-semibold text-muted transition-colors hover:border-danger/40 hover:text-danger'}
      >
        <X className="h-3.5 w-3.5" aria-hidden /> {label}
      </button>
      {error && <span className="text-2xs font-medium text-danger">{error}</span>}
    </span>
  )
}
