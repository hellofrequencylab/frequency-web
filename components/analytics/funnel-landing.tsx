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

// A PERSON, NOT A RENDERER (LIVE-4524). Crawlers that run JavaScript with an ordinary user agent slip past the
// server's bot check, so funnel.landing counted ~1,000 arrivals on days GA4 saw ~100 sessions. The landing is
// now posted only once the visitor shows they are there: a tap, click, key, scroll or wheel, or the page staying
// in view for HUMAN_DWELL_MS. A renderer that loads and leaves never qualifies. GA4 calls the same bar "engaged".
const HUMAN_DWELL_MS = 10_000
const HUMAN_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'scroll', 'wheel'] as const

/** Calls `fire` once, on the first sign of a person. Returns the cleanup. */
export function onFirstHumanSign(fire: () => void): () => void {
  let done = false
  let timer: ReturnType<typeof setTimeout> | null = null
  const stop = () => {
    for (const t of HUMAN_EVENTS) window.removeEventListener(t, go, true)
    document.removeEventListener('visibilitychange', arm)
    if (timer) clearTimeout(timer)
    timer = null
  }
  function go() {
    if (done) return
    done = true
    stop()
    fire()
  }
  // The dwell clock runs only while the page is in view; a hidden tab pauses it.
  function arm() {
    if (timer) clearTimeout(timer)
    timer = document.visibilityState === 'visible' ? setTimeout(go, HUMAN_DWELL_MS) : null
  }
  for (const t of HUMAN_EVENTS) window.addEventListener(t, go, { capture: true, passive: true, once: true })
  document.addEventListener('visibilitychange', arm)
  arm()
  return () => { done = true; stop() }
}

export function FunnelLanding() {
  useEffect(() => {
    try {
      // A member's arrival is not an acquisition: their steps are counted on the server, with them as the actor.
      if (/(?:^|;\s*)sb-[^=;]*-auth-token/.test(document.cookie)) return
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
      if (!isOutsideArrival({ referrer: document.referrer, host: location.host, navigationType: nav?.type ?? null })) return
      return onFirstHumanSign(() => funnelSignal('funnel.landing'))
    } catch { /* a browser that refuses any of these reads is not counted */ }
  }, [])
  return null
}
