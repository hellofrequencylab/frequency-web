// The words and addresses of the question an offer code asks (LIVE-4682). PURE, no imports, so the page, the
// client form and the server that stores the permission all use the same ones.

/** On the way back from the question, `offer=seen` stops the resolver asking again. It grants nothing: added by
 *  hand, it only skips the question. */
export const OFFER_SEEN_PARAM = 'offer'

const nfc = (medium: string | null | undefined, joiner: string) => (medium === 'nfc' ? `${joiner}m=nfc` : '')
export const offerAskPath = (slug: string, medium?: string | null) => `/unlock/offer/${encodeURIComponent(slug)}${nfc(medium, '?')}`
export const offerOnwardPath = (slug: string, medium?: string | null) => `/q/${encodeURIComponent(slug)}?${OFFER_SEEN_PARAM}=seen${nfc(medium, '&')}`

/** The exact yes a person ticks. Stored word for word with the time they agreed. */
export function offerConsentWording(spaceName: string | null | undefined): string {
  const name = (spaceName ?? '').replace(/\s+/g, ' ').trim() || 'this Space'
  return `Yes, ${name} can email me news and offers. I can unsubscribe at any time.`
}
