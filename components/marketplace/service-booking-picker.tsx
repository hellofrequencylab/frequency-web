'use client'

import { useState, useTransition } from 'react'
import { bookServiceAction, sendServiceEnquiry } from '@/app/(main)/(marketplace)/market/service-actions'
import { settleCommerceOrderAction } from '@/app/(main)/marketplace/commerce-actions'
import CheckoutPanel from '@/components/billing/checkout-panel'
import { warmStripeBrowser } from '@/lib/billing/stripe-browser'
import { buttonClasses } from '@/components/ui/button'
import { openDockThread } from '@/lib/messages/dock-open'

// The member-facing slot picker for a bookable service (Phase 4, ADR-596). Server-fetched open slots
// (from the Space's availability calendar) rendered as buttons; a click calls bookServiceAction, which
// HOLDs the slot and takes the payment RIGHT HERE in the on-page card form (BOOK-032; Stripe's page only when the
// form cannot mount), confirms it (free), or signals enquiry (contact-only).
// No em or en dashes.

interface Slot {
  startsAt: string
  slotMinutes: number
}

export function ServiceBookingPicker({
  productId,
  slots,
  timezone,
  contactOnly,
}: {
  productId: string
  slots: Slot[]
  timezone: string
  contactOnly?: boolean
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [enquiry, setEnquiry] = useState(false)
  /** BOOK-032: the open on-page payment for the held slot. */
  const [pay, setPay] = useState<{ startsAt: string; clientSecret: string; sessionId: string | null } | null>(null)

  // Contact-only services have no checkout: open a message thread with the Space owner instead.
  const enquire = () => {
    setError(null)
    startTransition(async () => {
      const res = await sendServiceEnquiry(productId)
      if (res.error) {
        setError(res.error)
        return
      }
      // The dock, not a navigation (ADR-896). A buyer mid-enquiry should keep the service
      // they were looking at; sending them to a chat page was the behaviour the owner asked
      // us to remove. bookServiceAction's `url` below is Stripe checkout, a different thing,
      // and still navigates.
      if (res.conversationId) openDockThread({ kind: 'dm', id: res.conversationId })
    })
  }

  const enquiryButton = (
    <button type="button" disabled={pending} onClick={enquire} className={buttonClasses('primary', 'sm')}>
      {pending ? 'Opening…' : 'Message the Space'}
    </button>
  )

  if (contactOnly) {
    return (
      <div className="space-y-2">
        <p className="text-body-sm text-muted">This service is by enquiry. Send the Space a message to arrange a time.</p>
        {enquiryButton}
        {error && <p className="rounded-card bg-warning-bg/20 px-3 py-2 text-body-sm text-text">{error}</p>}
      </div>
    )
  }
  if (slots.length === 0) {
    return <p className="text-body-sm text-subtle">No open times right now. Check back soon.</p>
  }

  const book = (startsAt: string, opts?: { forceHosted?: boolean }) => {
    setError(null)
    warmStripeBrowser()
    startTransition(async () => {
      const res = await bookServiceAction(productId, startsAt, undefined, opts)
      if (res.enquiry) {
        setEnquiry(true)
        return
      }
      if (res.error) {
        setError(res.error)
        return
      }
      // Branch on what ARRIVED: the server offers the on-page form only when it can be honoured.
      if (res.clientSecret) setPay({ startsAt, clientSecret: res.clientSecret, sessionId: res.sessionId ?? null })
      else if (res.url) window.location.href = res.url
    })
  }

  /** The form could not mount or confirm: ask again for Stripe's page. The first hold expires with its session. */
  const fallBackToHosted = () => {
    const startsAt = pay?.startsAt
    setPay(null)
    if (startsAt) book(startsAt, { forceHosted: true })
  }

  const fmt = (iso: string) =>
    new Date(iso).toLocaleString('en-US', {
      timeZone: timezone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })

  return (
    <div className="space-y-3">
      {enquiry && (
        <div className="space-y-2 rounded-card bg-warning-bg/20 px-3 py-2">
          <p className="text-body-sm text-text">This service is by enquiry. Send the Space a message to arrange it.</p>
          {enquiryButton}
        </div>
      )}
      {pay ? (
        <div className="space-y-2">
          <p className="text-body-sm text-text">Your time is held: {fmt(pay.startsAt)}. Pay below to confirm it.</p>
          <CheckoutPanel
            clientSecret={pay.clientSecret}
            onFellBack={fallBackToHosted}
            // Settle from our own success handler: the card path never navigates, so without this the webhook
            // would be the only thing that confirms the held booking.
            onPaid={pay.sessionId ? () => settleCommerceOrderAction(pay.sessionId as string) : undefined}
            onClose={() => window.location.reload()}
            doneTitle="You’re booked."
            doneBody="A confirmation and receipt are on their way to your email."
          />
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {slots.slice(0, 24).map((s) => (
          <button
            key={s.startsAt}
            type="button"
            disabled={pending || !!pay}
            onClick={() => book(s.startsAt)}
            onPointerEnter={warmStripeBrowser}
            className={`${buttonClasses('secondary', 'sm')} justify-between`}
          >
            <span>{fmt(s.startsAt)}</span>
            <span className="text-meta text-subtle">{s.slotMinutes}m</span>
          </button>
        ))}
      </div>
      <p className="text-meta text-subtle">Times shown in {timezone}. Booking holds your slot while you pay here, by card.</p>
      {error && <p className="rounded-card bg-warning-bg/20 px-3 py-2 text-body-sm text-text">{error}</p>}
    </div>
  )
}
