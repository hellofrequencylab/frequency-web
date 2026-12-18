'use client'

import { useEffect } from 'react'
import { FUNNEL_SIGNAL_URL, isOutsideArrival } from '@/lib/analytics/funnel-steps'
import { isAutomatedBrowser } from '@/lib/analytics/automated-browser'

// THE ACQUISITION FUNNEL'S FIRST STEP (EMAIL-089): one first-party count when a signed-out visitor arrives from
// outside the site. No cookie and no storage: the key lives in this module for the life of the page load, which is
// why the count needs no consent and why a reload is told apart by the browser's own navigation type instead.
// The cookie banner reports its answer under the same key (funnelSignal below).

let pageKey: string | null = null

function keyForThisLoad(): string {
  pageKey ??= crypto.randomUUID().replace(/-/g, '')
  return pageKey
}

/** Post one anonymous funnel step. Never throws: a dropped signal costs a count, never a page. */
export function funnelSignal(event: 'funnel.landing' | 'funnel.cookie_choice' | 'funnel.outreach_step', props: Record<string, string | undefined> = {}): void {
  if (isAutomatedBrowser()) return // LIVE-3547: our own Playwright walks are not visitors
  try {
    void fetch(FUNNEL_SIGNAL_URL, {
      method: 'POST',
      keepalive: true,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ v: keyForThisLoad(), event, props }),
    }).catch(() => {})
  } catch { /* no fetch or no crypto: the page is still the page */ }
}

export function FunnelLanding() {
  useEffect(() => {
    try {
      // A member's arrival is not an acquisition: their steps are counted on the server, with them as the actor.
      if (/(?:^|;\s*)sb-[^=;]*-auth-token/.test(document.cookie)) return
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
      if (!isOutsideArrival({ referrer: document.referrer, host: location.host, navigationType: nav?.type ?? null })) return
      funnelSignal('funnel.landing')
    } catch { /* a browser that refuses any of these reads is not counted */ }
  }, [])
  return null
}
