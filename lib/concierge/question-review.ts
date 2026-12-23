// Run locally, including on the visitor surface. Never send the search phrase to a model.
// A general policy may be useful, but it cannot prove an account, refund or reservation status.
export function needsPersonalReview(text: string): boolean {
  const query = text.slice(0, 1600).toLowerCase()
  return /\b(?:password|chargeback|dispute|unauthorized|double[- ]charged|charged twice|talk to (?:a |an )?(?:human|person|agent))\b/.test(query) ||
    /\b(?:my|our|i|me)\b/.test(query) && /\b(?:refund\w*|bookings?|reservation\w*|charges?|charged|account|payment\w*|invoices?|cancel\w*|order\w*|subscription\w*|reschedul\w*)\b/.test(query)
}
