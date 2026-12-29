// PAYMENT HOLD (LIVE-4962). A Space the owner has put on hold for not paying keeps its Frequency page, but its
// website stays off until it pays: every publish path (Settings' website switch, and the website editor's Publish
// and Schedule) asks this module and refuses. Pure, so the editor and the settings action read the same list.
//
// The list is by Space id, not slug, so a handle change does not slip a Space off it. Lift a hold by removing
// the id in the same change that records the payment.
//   · Royal Temple (royaltemple): owner 2026-12-29 "They haven't paid and should be treated as such. They also
//     don't get a custom theme." Its plan was reset to free and its website unpublished in production the same
//     day (backup ops_backup.royaltemple_unpaid_20261229); its Temple Kit bar lives in lib/theme/site-style.ts.

export const PAYMENT_HOLD_SPACE_IDS: readonly string[] = [
  'e4e224aa-966d-4cda-b748-e1209a633173', // Royal Temple
]

export const PAYMENT_HOLD_WEBSITE_OFF = 'Your website is paused until your plan is paid. Write to Frequency to turn it back on.'

/** Whether the Space is on a payment hold. A blank id is not. */
export function onPaymentHold(spaceId: string | null | undefined): boolean {
  return typeof spaceId === 'string' && PAYMENT_HOLD_SPACE_IDS.includes(spaceId)
}

/** The refusal sentence for publishing a held Space's website, else null. */
export function paymentHoldWebsiteRefusal(spaceId: string | null | undefined): string | null {
  return onPaymentHold(spaceId) ? PAYMENT_HOLD_WEBSITE_OFF : null
}
