'use client'

import { useEffect } from 'react'
import { outreachStepProps, type OutreachPage } from '@/lib/analytics/funnel-steps'
import { funnelSignal } from './funnel-landing'

// THE COLD OUTREACH PAGES (EMAIL-127): one cookie-free count when a page a cold email leads to is seen, and one when
// its main button is pressed, through the same first-party sink as funnel.landing (no consent needed, nothing leaves).
// Reads the query string in the browser, so a static page stays static.

/** Count a press of the page's main button (the claim or publish on the claim banner). Never throws. */
export function outreachStepClick(page: OutreachPage): void {
  try {
    funnelSignal('funnel.outreach_step', { ...outreachStepProps(page, 'click', window.location.search) })
  } catch { /* a dropped count, never a dropped tap */ }
}

/** Mount on the page: counts the view once per page load. Renders nothing. */
export function OutreachStepView({ page }: { page: OutreachPage }) {
  useEffect(() => {
    try {
      funnelSignal('funnel.outreach_step', { ...outreachStepProps(page, 'view', window.location.search) })
    } catch { /* a browser that refuses the read is not counted */ }
  }, [page])
  return null
}
