'use client'

import { useState } from 'react'
import { Lock } from 'lucide-react'
import { buttonClasses } from '@/components/ui/button'
import { UpgradeMoment, type UpgradeMomentSetup } from '@/components/pricing/upgrade-moment'

// THE SHOP CONSOLE'S UPGRADE MOMENT (design_handoff_marketplace_redesign §7, ADR-1709 §2). A Space below
// Business lists its catalog as inquiries; the console offers checkout in place of the payout prompt.
//
// ONE LINE FIRST (LIVE-3293). The full panel used to lead the Catalog and push the list off the first
// screen, and for anyone but the owner its left "button" was static text in a box, so it read as broken.
// Now the console carries one quiet line. The owner opens the full moment (the same two equal choices
// as every price surface, regular price struck beside the offer) from a button on that line; everyone
// else reads who can turn checkout on, with no control that looks disabled.

const SHOP_COPY = {
  title: 'Take payment on your listings',
  body: 'Your catalog is live as inquiries: buyers see Message to buy and arrange payment with you. Business turns on checkout for every item.',
  adds: ['Buy and Book buttons on every listing', 'Bookings with a calendar', 'Tickets in your Shop', 'Payouts to your bank through Stripe'],
} as const

export function ShopUpgradeMoment({ setup }: { setup: UpgradeMomentSetup }) {
  const [open, setOpen] = useState(false)
  const [kept, setKept] = useState(false)
  const isOwner = setup.target.canUpgrade

  if (open && !kept) {
    return (
      <UpgradeMoment
        surface="product"
        target={setup.target}
        offer={setup.offer}
        copy={SHOP_COPY}
        onKeepFree={() => {
          setKept(true)
          setOpen(false)
        }}
        onUpgraded={() => window.location.reload()}
        className="mt-4 rounded-card bg-primary-bg/40 p-5"
      />
    )
  }

  return (
    <div
      data-shop-upgrade-line
      className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-card border border-border bg-surface px-4 py-3"
    >
      <p className="flex min-w-0 items-center gap-2 text-body-sm text-muted">
        <Lock className="h-4 w-4 shrink-0 text-subtle" aria-hidden />
        <span>
          {kept
            ? 'Staying free. Your listings stay up as inquiries.'
            : isOwner
              ? 'Buyers see Message to buy. Business turns on checkout for every item.'
              : 'Buyers see Message to buy. The Space owner can turn on checkout with Business.'}
        </span>
      </p>
      {isOwner && !kept ? (
        <button type="button" onClick={() => setOpen(true)} className={buttonClasses('secondary', 'sm')}>
          Turn on checkout
        </button>
      ) : null}
    </div>
  )
}
