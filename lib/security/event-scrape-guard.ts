// THE EVENT SCRAPE GUARD (SEC-049). Owner 2026-12-01: "Frequency needs to be mega indexable for search, SEO
// and GEO. Don't do any blockers that would fuck that up, but make it hard for anybody to just scrape events."
//
// So nothing here touches a search engine or an AI answer engine: Googlebot, Bingbot, GPTBot, ClaudeBot,
// PerplexityBot and the rest (KNOWN_CRAWLERS) read every event page exactly as before, with a roomy window.
// What it stops is the copier: a script that pulls every event in one sitting. Run by proxy.ts before a page
// renders, on event pages and public feeds only.
//
//   1. SCRAPING TOOLS that announce themselves (SCRAPER_TOOLS: python-requests, Scrapy, curl, Go, ...) get a
//      403 on event pages. Feeds skip this layer: calendar apps send all kinds of agents, and Google and Apple
//      Calendar must keep polling a feed a member subscribed to.
//   2. THE TRAP. Every event page carries a link no person can see or reach by keyboard (TRAP_PATH: hidden,
//      aria-hidden, and disallowed for every robot in robots.ts, so a well-behaved crawler never fetches it).
//      Only a program that walks the raw HTML and ignores robots.txt follows it. Its address is marked for
//      TRAP_TTL_SECONDS and every event page and feed then answers 403 to that address while signed out.
//   3. RATE WINDOWS per address, read through Upstash (lib/rate-limit.ts). A person reads a few dozen event
//      pages in a sitting; a copier needs all of them. Signed-in members and the known crawlers get roomier
//      windows, never unlimited ones (a user agent is easy to fake, so faking Googlebot buys a window only).
//
// Router prefetches are not counted: a listing of thirty cards prefetches thirty event links for a person
// who opened one page, and a prefetch carries the loading shell, not the event.
//
// Fails open on every Upstash error and when Upstash is not configured (the trap and the windows then do
// nothing, the tool layer still runs): a KV hiccup must never take event pages down.

import { clientIp, isMarked, markFor, rateLimitOk } from '@/lib/rate-limit'

/** The hidden link every event page carries. `_` never begins an event slug (slugs are a-z, 0-9 and -). */
export const TRAP_PATH = '/events/_all'
const TRAP_TTL_SECONDS = 60 * 60 * 24

/** Generic scraping tools that announce themselves. Refused on event pages, not on feeds (see header). */
const SCRAPER_TOOLS = [
  'python-requests',
  'python-urllib',
  'python-httpx',
  'aiohttp',
  'Scrapy',
  'Go-http-client',
  'curl/',
  'Wget',
  'libwww-perl',
  'Apache-HttpClient',
  'okhttp',
  'Java/',
  'node-fetch',
  'undici',
  'axios/',
  'HTTrack',
  'colly',
  'PhantomJS',
  'heritrix',
  'ScrapingBee',
  'Apify',
  'crawler4j',
  'Screaming Frog',
  'Zyte',
] as const

/**
 * Search engines and AI answer engines (owner 2026-12-01: stay "mega indexable for search, SEO and GEO").
 * Never refused, and given the roomy crawl window. Matched on the user agent alone.
 */
export const KNOWN_CRAWLERS = [
  'Googlebot',
  'Google-InspectionTool',
  'bingbot',
  'Applebot',
  'DuckDuckBot',
  'YandexBot',
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-Web',
  'Claude-User',
  'Claude-SearchBot',
  'anthropic-ai',
  'PerplexityBot',
  'Perplexity-User',
  'Amazonbot',
  'DuckAssistBot',
  'Meta-ExternalAgent',
  'Meta-ExternalFetcher',
  'CCBot',
  // SCAN-1561. More of Google: Ads landing-page checks (we run Google Ads to event pages), the shopping and
  // general-purpose fetchers, and read-aloud. None carries the word Googlebot, so each fell into the
  // signed-out window of 150 an hour, shared by every Google address.
  'AdsBot-Google',
  'Mediapartners-Google',
  'GoogleOther',
  'Storebot-Google',
  'Google-Read-Aloud',
  'BingPreview',
  // More AI answer engines (owner: stay indexable for GEO).
  'MistralAI-User',
  'cohere-ai',
  'YouBot',
  // LINK PREVIEWS. A shared event link is fetched once by the app it is pasted into, from a few shared
  // addresses for everybody; a busy evening of shares must never turn the card into "Too many event pages".
  'facebookexternalhit',
  'Twitterbot',
  'LinkedInBot',
  'Slackbot',
  'Discordbot',
  'WhatsApp',
  'TelegramBot',
  'Pinterestbot',
  'redditbot',
] as const

/**
 * Calendar apps that poll a subscribed .ics feed from a small pool of shared server addresses (Google Calendar,
 * Outlook, Apple Calendar). One address carries many members' subscriptions, so they get the member feed
 * window, not the signed-out one. Feeds only: these agents never get a page window.
 */
export const CALENDAR_CLIENTS = [
  'Google-Calendar-Importer',
  'Google-Calendar',
  'Microsoft Outlook',
  'Outlook-iOS',
  'Microsoft Office',
  'CalendarAgent',
  'dataaccessd',
  'iCal',
  'Thunderbird',
  'Fastmail',
] as const

type EventSurface = 'page' | 'feed' | 'trap'

/**
 * Which event surface does this path name, if any? Pages: the events listing and each event, the events
 * calendar grid, What's happening (/discover/events), and a Space's Events and Calendar tabs. Feeds: every
 * public .ics. Left out on purpose: the member's own RSVP feed (/events/calendar/<token>, secret per
 * member), claim links (/events/claim/, single-use), and the create and manage pages (signed in only).
 */
export function eventSurface(pathname: string): EventSurface | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  if (path === TRAP_PATH) return 'trap'
  if (/^\/(?:events|spaces\/[^/]+|courses\/[^/]+)\/calendar\.ics$/.test(path)) return 'feed'
  if (/^\/events\/[^/]+\/event\.ics$/.test(path)) return 'feed'
  if (/^\/events\/run\/[^/]+\/calendar\.ics$/.test(path)) return 'feed'
  if (path === '/events' || path === '/events/calendar') return 'page'
  if (/^\/events\/(?:new|mine|drafts|scan|claim|calendar)(?:\/|$)/.test(path)) return null
  if (/^\/events\/[^/]+$/.test(path)) return 'page'
  if (path === '/discover/events' || path.startsWith('/discover/events/')) return 'page'
  if (/^\/spaces\/[^/]+\/(?:events|calendar)$/.test(path)) return 'page'
  return null
}

function matchesAny(ua: string, list: readonly string[]): boolean {
  const lower = ua.toLowerCase()
  return list.some((token) => lower.includes(token.toLowerCase()))
}

export const isKnownCrawler = (ua: string) => matchesAny(ua, KNOWN_CRAWLERS)
export const isCalendarClient = (ua: string) => matchesAny(ua, CALENDAR_CLIENTS)
const isScraperTool = (ua: string) => matchesAny(ua, SCRAPER_TOOLS) && !isKnownCrawler(ua)

type GuardVerdict = { kind: 'refuse'; reason: 'scraper-tool' | 'trapped' } | { kind: 'slow-down' }

/** The user-agent layer alone: pure, no network. `null` means the request goes on to the trap and windows. */
export function userAgentVerdict(surface: EventSurface, userAgent: string | null): GuardVerdict | null {
  if (surface !== 'page') return null
  return isScraperTool(userAgent ?? '') ? { kind: 'refuse', reason: 'scraper-tool' } : null
}

type Asker = 'member' | 'crawler' | 'anonymous'

/** The rate windows for one request, by who is asking. Each pair is [limit, window]. */
export function rateWindows(
  surface: Exclude<EventSurface, 'trap'>,
  who: Asker,
): Array<[number, `${number} ${'m' | 'h' | 'd'}`]> {
  if (surface === 'feed') return who === 'anonymous' ? [[40, '1 h']] : [[240, '1 h']]
  if (who === 'member') return [[600, '1 h']]
  if (who === 'crawler') return [[3000, '1 h']]
  return [[150, '1 h'], [500, '1 d']]
}

const isPrefetch = (h: Headers) =>
  h.get('next-router-prefetch') === '1' || h.get('purpose') === 'prefetch' || h.get('sec-purpose')?.includes('prefetch') === true

/**
 * The whole guard for one request. `signedIn` must be a VERIFIED session (the proxy's getClaims answer),
 * never the presence of a cookie, which a script can forge. Returns the response to send instead of the
 * page, or null to let the request through.
 */
export async function guardEventRequest(
  request: Request,
  pathname: string,
  signedIn: boolean,
): Promise<Response | null> {
  const surface = eventSurface(pathname)
  if (!surface) return null
  const ip = clientIp(request)

  const ua = request.headers.get('user-agent') ?? ''
  const crawler = isKnownCrawler(ua)

  if (surface === 'trap') {
    // Followed a link no person can see and robots.txt walls off. Mark the address; answer like a missing page.
    // A search or AI crawler is never marked: it may still hold a robots.txt from before the trap existed
    // (Google caches it for up to a day), and one marked Googlebot address would 403 every event page.
    if (!signedIn && !crawler) await markFor(`event-trap:${ip}`, TRAP_TTL_SECONDS)
    return new Response('Not found', { status: 404, headers: { 'x-robots-tag': 'noindex', 'cache-control': 'no-store' } })
  }

  const byAgent = userAgentVerdict(surface, ua)
  if (byAgent) return verdictResponse(byAgent)
  if (isPrefetch(request.headers)) return null

  const who: Asker = signedIn
    ? 'member'
    : crawler || (surface === 'feed' && isCalendarClient(ua))
      ? 'crawler'
      : 'anonymous'
  const [trapped, ...within] = await Promise.all([
    signedIn || who === 'crawler' ? Promise.resolve(false) : isMarked(`event-trap:${ip}`),
    ...rateWindows(surface, who).map(([limit, window]) =>
      rateLimitOk(`events:${surface}:${who}:${window}`, ip, limit, window, { whenUnconfigured: 'allow' }),
    ),
  ])
  if (trapped) return verdictResponse({ kind: 'refuse', reason: 'trapped' })
  if (within.some((ok) => !ok)) return verdictResponse({ kind: 'slow-down' })
  return null
}

function verdictResponse(v: GuardVerdict): Response {
  const headers = { 'content-type': 'text/plain; charset=utf-8', 'x-robots-tag': 'noindex', 'cache-control': 'no-store' }
  if (v.kind === 'slow-down') {
    return new Response('Too many event pages from this address. Try again in a little while.', {
      status: 429,
      headers: { ...headers, 'retry-after': '600' },
    })
  }
  return new Response('Automated copying of Frequency events is not allowed.', {
    status: 403,
    headers: { ...headers, 'x-frequency-guard': v.reason },
  })
}
