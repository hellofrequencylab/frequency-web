'use client'

import { useId, useState, useTransition } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea, labelClasses } from '@/components/ui/field'
import { isError } from '@/lib/action-result'
import { setBookingPolicy } from '@/lib/spaces/booking-actions'
import { BOOKING_POLICY_MAX } from '@/lib/spaces/booking-terms'

// THE BOOKING POLICY (client, LIVE-3887). A few plain lines of the owner's own: how much notice a change needs,
// what a late cancel or a no-show costs, anything to bring. Shown to a booker before they confirm (the Space's
// Book page and its website's), and repeated in their confirmation email. Saved through the canEditProfile-gated
// setBookingPolicy action; the server tidies and caps the text, so this form is convenience.
// COPY: plain labels, no narrated feelings, no em/en dashes (CONTENT-VOICE). Tokens only.

export function BookingPolicyForm({ spaceId, initial }: { spaceId: string; initial: string }) {
  const [policy, setPolicy] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [pending, start] = useTransition()
  const fieldId = useId()
  const hintId = useId()

  function save(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSaved(false)
    start(async () => {
      const result = await setBookingPolicy(spaceId, policy)
      if (isError(result)) {
        setError(result.error)
        return
      }
      setSaved(true)
    })
  }

  return (
    <form onSubmit={save} className="space-y-4" data-booking-policy-form>
      <div>
        <label htmlFor={fieldId} className={labelClasses}>
          Your policy (optional)
        </label>
        <Textarea
          id={fieldId}
          value={policy}
          onChange={(e) => {
            setPolicy(e.target.value)
            setSaved(false)
          }}
          maxLength={BOOKING_POLICY_MAX}
          rows={4}
          placeholder="Need to cancel or move your time? Tell us at least 24 hours ahead."
          aria-describedby={hintId}
        />
        <p id={hintId} className="mt-1 text-meta text-muted">
          {policy.length.toLocaleString('en-US')} of {BOOKING_POLICY_MAX.toLocaleString('en-US')}. Leave it blank to show no policy.
        </p>
      </div>

      {error && (
        <p className="rounded-card bg-danger-bg px-3 py-2 text-body-sm font-medium text-danger" role="alert">
          {error}
        </p>
      )}

      <div className="flex items-center gap-3 pt-1">
        <Button type="submit" disabled={pending}>
          {pending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Saving
            </>
          ) : (
            <>
              <Check className="h-4 w-4" aria-hidden /> Save policy
            </>
          )}
        </Button>
        {saved && !pending && (
          <span className="inline-flex items-center gap-1 text-body-sm font-medium text-success" role="status">
            <Check className="h-4 w-4" aria-hidden /> Saved
          </span>
        )}
      </div>
    </form>
  )
}
