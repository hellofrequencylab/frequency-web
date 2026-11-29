'use client'

import { useId, useState, useTransition } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea, labelClasses } from '@/components/ui/field'
import { Switch } from '@/components/ui/switch'
import { isError } from '@/lib/action-result'
import { setBookingFollowUp } from '@/lib/spaces/booking-actions'
import { FOLLOW_UP_NOTE_MAX, type BookingFollowUpSettings } from '@/lib/spaces/booking-follow-up'

// THE FOLLOW-UP SETTINGS (client, BOOK-020). One switch and one optional line of the owner's own. Saved through
// the canEditProfile-gated setBookingFollowUp action; the server tidies and caps the note, so this form is
// convenience. COPY: plain labels, no narrated feelings, no em/en dashes (CONTENT-VOICE). Tokens only.

export function BookingFollowUpForm({ spaceId, initial }: { spaceId: string; initial: BookingFollowUpSettings }) {
  const [enabled, setEnabled] = useState(initial.enabled)
  const [note, setNote] = useState(initial.note)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [pending, start] = useTransition()
  const switchLabel = useId()
  const noteId = useId()

  function save(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSaved(false)
    start(async () => {
      const result = await setBookingFollowUp(spaceId, { enabled, note })
      if (isError(result)) {
        setError(result.error)
        return
      }
      setSaved(true)
    })
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="flex items-center gap-3">
        <Switch
          checked={enabled}
          onCheckedChange={(v) => {
            setEnabled(v)
            setSaved(false)
          }}
          aria-labelledby={switchLabel}
        />
        <span id={switchLabel} className="text-body-sm font-medium text-text">
          Send a thank-you after each session
        </span>
      </div>

      <div>
        <label htmlFor={noteId} className={labelClasses}>
          Add a line of your own (optional)
        </label>
        <Textarea
          id={noteId}
          value={note}
          onChange={(e) => {
            setNote(e.target.value)
            setSaved(false)
          }}
          maxLength={FOLLOW_UP_NOTE_MAX}
          rows={3}
          disabled={!enabled}
          placeholder="Drink water today. See you next time."
        />
        <p className="mt-1 text-meta text-muted">Shown above the Book again button. Up to {FOLLOW_UP_NOTE_MAX} characters.</p>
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
              <Check className="h-4 w-4" aria-hidden /> Save follow-up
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
