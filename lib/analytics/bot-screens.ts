// BOT SCREENS (LIVE-4848, LIVE-4849). Client-safe, no imports.
//
// One headless browser network made 1,593 of 2,488 production GA4 sessions on Dec 10-24 2026: Chrome on
// Windows, English, no referrer, landing on /events and /sign-in from 94 countries through home proxies, always
// on a 1280x1200 screen (2.4% engaged). An older data-centre crawler uses 800x600. No real monitor or phone
// reports either size. Reports leave them out (lib/analytics/ga-report.ts) and the GA loader sends them nothing
// (lib/consent/cookie-consent.ts). A new bot shows up as one screen size with almost no engaged sessions: add it.
export const GA_BOT_SCREENS: readonly string[] = ['1280x1200', '800x600']
