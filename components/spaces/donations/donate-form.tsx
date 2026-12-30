'use client'

import { chipClasses } from '@/components/ui/chip'
import { useState, useTransition } from 'react'
import { ArrowRight, Loader2 } from 'lucide-react'
import { startSpaceDonationCheckout, settleDonationAction } from '@/lib/billing/donation-actions'
import CheckoutPanel from '@/components/billing/checkout-panel'
import { warmStripeBrowser } from '@/lib/billing/stripe-browser'
import { isError } from '@/lib/action-result'
import { formatPriceCents } from '@/lib/commerce/types'
import { Button } from '@/components/ui/button'
import { Input, Textarea } from '@/components/ui/field'

// THE DONATE CHECKOUT CONTROL (LIVE-235). The member half of the fund: quick-pick chips from the
// owner's ask, a custom amount, and a button that opens the card form RIGHT HERE (LIVE-359) or,
// when the on-page form cannot be offered, Stripe Checkout.
//
// WHAT IT REPLACES. The Donate card used to render a DISPLAY-ONLY amount picker under a line
// admitting that pressing it took no payment, because there was no donation checkout at all. This
// control posts to the one server action (startSpaceDonationCheckout), which resolves the donor from
// the session and creates a Connect destination charge to the space owner.
//
// GIVING DOES NOT REQUIRE AN ACCOUNT, deliberately: a gift is the lowest-friction way a community
// pays a business, and a sign-in wall is the highest-friction thing that could be put in front of it.
// A signed-out gift simply classifies as self-sourced (0% fee) because there is no relationship to
// read either way.
//
// The floor is enforced SERVER-SIDE too (resolveDonationCents); this only saves a round trip.
// Copy: plain, no narrated feelings, no em dashes (CONTENT-VOICE §10).

/** The server's DONATION_MIN_CENTS, mirrored so the control can refuse before a round trip. The
 *  server is still the authority; a mismatch costs one rejected submit, never a wrong charge. */
const MIN_CENTS = 100

export function DonateForm({
  spaceId,
  suggestedAmountsCents,
  idPrefix,
  huntId,
}: {
  spaceId: string
  suggestedAmountsCents: number[]
  idPrefix: string
  /** FH-046S: set only by the Trail donation ask, so the gift is reported against that Trail. */
  huntId?: string
}) {
  const chips = suggestedAmountsCents.filter((c) => Number.isFinite(c) && c >= MIN_CENTS)
  const [selected, setSelected] = useState<number | null>(chips[0] ?? null)
  const [custom, setCustom] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [pending, start] = useTransition()

  // The custom field wins whenever it holds anything, so a donor who types over a chip gets what they
  // typed. An empty field falls back to the selected chip.
  const customCents = custom.trim() ? Math.round(Number(custom) * 100) : null
  const cents = customCents ?? selected
  // Keep the amount shown beside the card and the hosted fallback tied to the same gift.
  const locked = pending || !!clientSecret

  /**
   * The LAST line of defence. If the on-page form cannot mount or confirm at all, the donor must
   * still be able to give, so ask the server again and take whatever it hands back.
   */
  function fallBackToHosted() {
    setClientSecret(null)
    setSessionId(null)
    setError('Opening secure checkout…')
    start(async () => {
      const result = await startSpaceDonationCheckout(spaceId, cents ?? 0, note.trim() || null, { forceHosted: true, huntId })
      if (!isError(result) && result.data.url) window.location.href = result.data.url
      else setError('Could not start your gift. Please try again.')
    })
  }

  function give() {
    if (locked) return
    setError(null)
    warmStripeBrowser()
    if (!cents || !Number.isFinite(cents) || cents < MIN_CENTS) {
      setError(`Minimum gift is ${formatPriceCents(MIN_CENTS)}.`)
      return
    }
    start(async () => {
      const result = await startSpaceDonationCheckout(spaceId, cents, note.trim() || null, huntId ? { huntId } : undefined)
      if (isError(result)) {
        setError(result.error)
        return
      }
      // Branch on what CAME BACK, never on what was asked for: the server declines the on-page
      // path whenever it cannot be honoured, and the url branch catches that without this
      // control needing to know why.
      if (result.data.clientSecret) {
        setSessionId(result.data.sessionId ?? null)
        setClientSecret(result.data.clientSecret)
      } else if (result.data.url) window.location.href = result.data.url
    })
  }

  return (
    <div className="space-y-3">
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Suggested amounts">
          {chips.map((amount) => {
            const active = customCents == null && selected === amount
            return (
              <button
                key={amount}
                type="button"
                disabled={locked}
                aria-pressed={active}
                onClick={() => {
                  setSelected(amount)
                  setCustom('')
                  setError(null)
                }}
                className={chipClasses(active)}
              >
                {formatPriceCents(amount)}
              </button>
            )
          })}
        </div>
      )}

      <div>
        <label htmlFor={`${idPrefix}-custom`} className="mb-1 block text-meta font-semibold text-text">
          Or enter an amount
        </label>
        <div className="flex items-center gap-2">
          <span aria-hidden className="text-body font-semibold text-muted">
            $
          </span>
          <Input
            id={`${idPrefix}-custom`}
            type="number"
            inputMode="decimal"
            min={MIN_CENTS / 100}
            step="0.01"
            disabled={locked}
            value={custom}
            onChange={(e) => {
              setCustom(e.target.value)
              setError(null)
            }}
            placeholder="0.00"
            aria-label="Gift amount in dollars"
            className="w-32"
          />
        </div>
      </div>

      <div>
        <label htmlFor={`${idPrefix}-note`} className="mb-1 block text-meta font-semibold text-text">
          Add a note (optional)
        </label>
        {/* 280 is what the server keeps (lib/billing/space-donation-checkout.ts). */}
        <Textarea id={`${idPrefix}-note`} rows={2} maxLength={280} disabled={locked} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>

      <Button
        type="button"
        onClick={give}
        onPointerEnter={warmStripeBrowser}
        onFocus={warmStripeBrowser}
        onTouchStart={warmStripeBrowser}
        disabled={locked}
        size="lg"
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
        {cents && cents >= MIN_CENTS ? `Give ${formatPriceCents(cents)}` : 'Give'}
        {!pending && <ArrowRight className="h-4 w-4" aria-hidden />}
      </Button>

      {error && (
        <p role="alert" className="text-body-sm text-danger">
          {error}
        </p>
      )}

      {clientSecret && (
        <CheckoutPanel
          clientSecret={clientSecret}
          priceLabel={formatPriceCents(cents ?? 0)}
          onFellBack={fallBackToHosted}
          // 🔴 SETTLE FROM OUR OWN SUCCESS HANDLER. `confirm({ redirect: 'if_required' })` means
          // the card path never navigates, so the success URL's reconcile never runs and the
          // webhook was the only thing that could flip this gift to `succeeded`. The panel waits
          // for this before it says the gift is done, so the confirmation is true when it appears.
          onPaid={sessionId ? () => settleDonationAction(sessionId) : undefined}
          // Closing after a completed payment reloads so the page shows what was just bought:
          // the ticket row, the updated count, the RSVP state. `location.reload()` rather than
          // router.refresh() because the purchase changes server-rendered state well outside
          // this component's subtree.
          onClose={() => window.location.reload()}
          doneTitle={'Thank you.'}
          doneBody={'Your gift went through. A receipt is on its way to your email.'}
        />
      )}
    </div>
  )
}
