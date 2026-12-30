'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { isError } from '@/lib/action-result'
import { PriceModeEditor } from '@/components/commerce/price-mode-editor'
import type { Offering } from '@/lib/commerce/types'
import { setDonationAsk } from '@/lib/spaces/donations-actions'
import type { DonationAsk } from '@/lib/spaces/donations'

// OWNER DONATION ASK EDITOR (client). The Organization owner configures a single donation ask: a fund
// label, a short description, and a set of quick-pick amounts. Saved through the canEditProfile-gated
// setDonationAsk action as a replace-by-space.
//
// UNIFIED PRICE MODE (Pricing Options P1, ADR-607): the fund ask is a `choose` + donation instance of
// the shared PriceModeEditor (lockDonation). The fund label + blurb ride the editor's fund control;
// the quick-pick amounts map onto the stored `suggestedAmountsCents` (NO schema change). Persistence
// through setDonationAsk is unchanged.
//
// HONESTY (CONTENT-VOICE skeptic test), UPDATED FOR LIVE-235: giving now takes a real payment
// through lib/billing/space-donation-checkout.ts, so the note under this form says what actually
// happens and names the one prerequisite (a payout account) instead of promising it "comes later".
// The previous note read "v1 takes no payment and there is no Stripe path". The editor
// states plainly that giving is not yet wired. Plain labels, no narrated feelings, no em or en dashes.

export function DonationAskForm({
  spaceId,
  slug,
  initialAsk,
}: {
  spaceId: string
  slug: string
  initialAsk: DonationAsk | null
}) {
  const router = useRouter()
  const [fundLabel, setFundLabel] = useState(initialAsk?.fundLabel ?? '')
  const [description, setDescription] = useState(initialAsk?.description ?? '')
  const [offering, setOffering] = useState<Offering>(() => ({
    price: {
      mode: 'choose',
      donation: true,
      pickAmountsCents: initialAsk?.suggestedAmountsCents ?? [],
    },
  }))
  const [isActive, setIsActive] = useState(initialAsk?.isActive ?? true)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [pending, startSave] = useTransition()

  function save() {
    setError(null)
    setSaved(false)

    const label = fundLabel.trim()
    if (!label) {
      setError('Give your fund a label.')
      return
    }

    const ask: DonationAsk = {
      id: initialAsk?.id,
      fundLabel: label,
      description: description.trim() || null,
      suggestedAmountsCents: offering.price.pickAmountsCents ?? [],
      isActive,
    }

    startSave(async () => {
      const result = await setDonationAsk(spaceId, ask).catch(() => ({
        error: 'We could not confirm the save. Try again.',
      }))
      if (isError(result)) {
        setError(result.error)
        return
      }
      setSaved(true)
      router.refresh()
    })
  }

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault()
        if (!pending) save()
      }}
    >
      <div className="space-y-4 rounded-card border border-border bg-surface p-5 lift-1">
        <PriceModeEditor
          disabled={pending}
          value={offering}
          onChange={(next) => {
            setOffering(next)
            setSaved(false)
          }}
          idPrefix="donation"
          lockDonation
          fund={{
            label: fundLabel,
            onLabelChange: (v) => {
              setFundLabel(v)
              setSaved(false)
            },
            description,
            onDescriptionChange: (v) => {
              setDescription(v)
              setSaved(false)
            },
          }}
        />

        <Checkbox
          disabled={pending}
          checked={isActive}
          onChange={(e) => {
            setIsActive(e.target.checked)
            setSaved(false)
          }}
          label="Show this ask to members"
          wrapperClassName="flex"
        />
      </div>

      <p className="text-meta text-subtle">
        This sets up your ask. Supporters give through Stripe and the money lands in your payout
        account. You need a payout account before the Give button shows on your page. Each supporter
        gets a receipt by email. Tax receipts come later.
      </p>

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
              <Check className="h-4 w-4" aria-hidden /> Save ask
            </>
          )}
        </Button>
        {saved && !pending && (
          <span className="inline-flex items-center gap-1 text-body-sm font-medium text-success" role="status">
            <Check className="h-4 w-4" aria-hidden /> Saved
          </span>
        )}
        <Button
          type="button"
          variant="ghost"
          onClick={() => router.push(`/spaces/${slug}/book?give=1`)}
          disabled={pending}
        >
          View your donation page
        </Button>
      </div>
    </form>
  )
}
