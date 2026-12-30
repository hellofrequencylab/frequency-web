// Run locally, including on the visitor surface. Never send the search phrase to a model.
// A general policy may be useful, but it cannot prove an account, refund or reservation status.
export function needsPersonalReview(text: string): boolean {
  const query = text.slice(0, 1600).normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g, '').toLowerCase()
  // Direct identifiers and credentials never become suggested answers or prefilled messages.
  if (/\b(?:otp|passcode|cvv|cvc|pin code|(?:one[- ]time|verification|security|login) code)\b/.test(query) ||
    /\b(?:order|invoice|reservation|booking|account)\s*(?:number|no\.?|id|#|:)?\s*#?\s*\d+/i.test(query) ||
    /[^\s@]+@[^\s@]+\.[^\s@]+/.test(query) || /(?:\d[\s().+-]*){10}/.test(query)) return true
  return /\b(?:password|chargeback|dispute|unauthorized|double[- ]charged|charged twice|talk to (?:a |an )?(?:human|person|agent))\b/.test(query) ||
    /\b(?:my|our|i|me)\b/.test(query) && /\b(?:refund\w*|bookings?|reservation\w*|charges?|charged|account|payment\w*|invoices?|cancel\w*|order\w*|subscription\w*|reschedul\w*)\b/.test(query)
}
