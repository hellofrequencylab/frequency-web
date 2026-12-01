'use client'

// The approve / reject console for one Non Profit verification (ADR-552, AUDIT #6). Approving grants the
// discounted Non Profit plan; rejecting requires a short reason the owner sees. The page passes the
// pending row; this client dispatches the gated actions and refreshes. Strings are CONTENT-VOICE (plain,
// no em dashes); semantic tokens only, no hardcoded hex.

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2, X } from 'lucide-react'
import { Field, Textarea, fieldClasses } from '@/components/ui/field'
import { isError } from '@/lib/action-result'
import { approveNonprofitVerification, rejectNonprofitVerification } from './actions'
import { Button, buttonClasses } from '@/components/ui/button'

export function ReviewConsole({ id }: { id: string }) {
  const router = useRouter()
  const [rejecting, setRejecting] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function approve() {
    setError(null)
    start(async () => {
      const res = await approveNonprofitVerification(id)
      if (isError(res)) setError(res.error)
      else router.refresh()
    })
  }

  function reject() {
    setError(null)
    start(async () => {
      const res = await rejectNonprofitVerification(id, note)
      if (isError(res)) setError(res.error)
      else router.refresh()
    })
  }

  return (
    <div className="space-y-3">
      {!rejecting ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={approve}
            disabled={pending}
            className={buttonClasses('primary', 'sm')}
          >
            {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Check className="h-3.5 w-3.5" aria-hidden />}
            Approve and grant Non Profit
          </button>
          <Button
            type="button"
            onClick={() => setRejecting(true)}
            disabled={pending}
            variant="dangerOutline" size="xs"
          >
            <X className="h-3.5 w-3.5" aria-hidden /> Reject
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          <Field label="Reason for rejecting">
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Why is this being rejected? The owner sees this note."
              className={fieldClasses}
              rows={2}
              maxLength={500}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              onClick={reject}
              disabled={pending}
              variant="danger" size="xs"
            >
              {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <X className="h-3.5 w-3.5" aria-hidden />}
              Confirm reject
            </Button>
            <Button
              type="button"
              onClick={() => setRejecting(false)}
              disabled={pending}
              variant="secondary" size="xs"
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p className="text-2xs font-medium text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
