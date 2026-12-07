'use client'

import { useState } from 'react'
import { UpgradeMoment, type UpgradeMomentSetup } from '@/components/pricing/upgrade-moment'

// THE SHOP CONSOLE'S UPGRADE MOMENT (design_handoff_marketplace_redesign §7, ADR-1709 §2). A Space below
// Business lists its catalog as inquiries; this panel, in place of the payout prompt, offers checkout
// with the same two equal choices as every price surface. "Keep it free" folds it to one line: there is
// no draft here to flip, and the listings stay up either way.

const SHOP_COPY = {
  title: 'Take payment on your listings',
  body: 'Your catalog is live as inquiries: buyers see Message to buy and arrange payment with you. Business turns on checkout for every item.',
  adds: ['Buy and Book buttons on every listing', 'Bookings with a calendar', 'Tickets in your Shop', 'Payouts to your bank through Stripe'],
} as const

export function ShopUpgradeMoment({ setup }: { setup: UpgradeMomentSetup }) {
  const [kept, setKept] = useState(false)
  if (kept) {
    return (
      <p className="mt-4 text-body-sm text-muted" role="status">
        Staying free. Your listings stay up as inquiries.
      </p>
    )
  }
  return (
    <UpgradeMoment
      surface="product"
      target={setup.target}
      offer={setup.offer}
      copy={SHOP_COPY}
      onKeepFree={() => setKept(true)}
      onUpgraded={() => window.location.reload()}
      className="mt-4 rounded-card bg-primary-bg/40 p-5"
    />
  )
}
