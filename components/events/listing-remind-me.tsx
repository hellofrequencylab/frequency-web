'use client'

import { useId, useState, useTransition } from 'react'
import { Bell, Check } from 'lucide-react'
import { requestListingReminder } from '@/app/(main)/events/listing-reminder-actions'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/field'

// "REMIND ME" ON AN UNCLAIMED LISTING (LIVE-3546, owner card 2026-12-11 "Add a free Remind me button").
// The free step a visitor can take where RSVP stays off (LIVE-3252): one email about a day before. Signed in,
// it is one tap to the member's own address; signed out, one email field. Not a seat, and it says nothing
// for the organizer, so the copy never says "going" or "spot".

export function ListingRemindMe({ eventId, signedIn }: { eventId: string; signedIn: boolean }) {
  const fieldId = useId()
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  if (done) {
    return (
      <p role="status" className="flex items-center gap-2 text-body-sm font-semibold text-success" data-listing-remind-done>
        <Check className="h-4 w-4" aria-hidden /> We&rsquo;ll email you a reminder the day before.
      </p>
    )
  }

  return (
    <form
      className="space-y-2"
      data-listing-remind-me
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        setError(null)
        startTransition(async () => {
          const result = await requestListingReminder({
            eventId,
            email: String(data.get('email') || ''),
            company: String(data.get('company') || ''),
          })
          if (result.ok) setDone(true)
          else setError(result.error)
        })
      }}
    >
      {signedIn ? null : (
        <div className="space-y-1">
          <Label htmlFor={`${fieldId}-email`}>Get a reminder the day before</Label>
          <Input
            id={`${fieldId}-email`}
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${fieldId}-error` : undefined}
          />
        </div>
      )}
      {/* Honeypot, the same trap as the guest RSVP form: hidden from sight, the accessibility tree and tab order. */}
      <div aria-hidden="true" className="hidden">
        <Label htmlFor={`${fieldId}-company`}>Company</Label>
        <Input id={`${fieldId}-company`} name="company" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="secondary" loading={pending}>
          <Bell className="h-4 w-4" aria-hidden /> Remind me
        </Button>
        <p className="text-meta text-muted">Free. One email, no account needed.</p>
      </div>
      {error ? (
        <p id={`${fieldId}-error`} role="alert" className="text-meta text-danger">
          {error}
        </p>
      ) : null}
    </form>
  )
}
