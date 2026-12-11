// AUTOMATED BROWSERS DON'T COUNT IN THE FUNNELS (LIVE-3547). Client-safe, no imports.
//
// GA4 already ignores any browser reporting `navigator.webdriver` (lib/consent/cookie-consent.ts, 2026-11-17),
// but the builders' own first-party signals (create a Space, post your event, the /join feature funnel, the
// landing step) posted straight to their routes. The 2026-12-11 drop-off read found about 40 create-a-Space runs
// that typed a name in 1 second and finished the offer step 2 seconds after the first letter: our own Playwright
// walks against production, counted as visitors. Every anonymous funnel sender asks this first.

/** True when the browser says it is driven by automation (Playwright, Puppeteer, Selenium). Never throws. */
export function isAutomatedBrowser(nav: { webdriver?: boolean } | undefined = typeof navigator === 'undefined' ? undefined : navigator): boolean {
  try {
    return nav?.webdriver === true
  } catch {
    return false
  }
}
