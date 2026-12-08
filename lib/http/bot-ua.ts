// Is this request a machine rather than a person (SEC-051)? Pure and edge-safe: no server-only
// imports. Built for counters that a link checker or a chat preview would otherwise inflate (a QR
// scan log took 1,482 fake scans from one link checker in a day). A caller still serves the request:
// this only decides whether it COUNTS.
//
// lib/hunts/placement.ts keeps its own `isCrawler` for hunt landings (it also treats chat apps such as
// LinkedIn and Pinterest as previewers); this list adds the scripted clients and uptime tools that
// never render a page, and leaves out bare app names a person's in-app browser can carry.

const BOT_UA =
  /(?<!cu)bot|crawl|spider|slurp|preview|facebookexternalhit|facebookcatalog|embedly|skypeuripreview|whatsapp|vkshare|headless|lighthouse|phantomjs|puppeteer|playwright|selenium|curl\/|wget\/|python-requests|python-urllib|python-httpx|aiohttp|go-http-client|okhttp|java\/|libwww-perl|axios\/|node-fetch|undici|scrapy|httpclient|postmanruntime|insomnia|linkcheck|link-check|checklink|validator|uptime|pingdom|statuscake|monitor|googleother|google-inspectiontool|mediapartners-google|feedfetcher-google|iframely/i

/** True for an empty user agent or one that names a bot, crawler, link previewer or scripted client. */
export function isBotUserAgent(userAgent: string | null | undefined): boolean {
  const ua = (userAgent ?? '').trim()
  return !ua || BOT_UA.test(ua)
}

/** True when a request should not count as a person: a HEAD (link checkers and unfurlers probe with
 *  it), a browser or Next router prefetch (the same signals as lib/security/event-scrape-guard.ts), or a
 *  bot user agent. */
export function isAutomatedRequest(request: Request): boolean {
  if (request.method === 'HEAD') return true
  const h = request.headers
  if (h.get('next-router-prefetch') === '1') return true
  const purpose = `${h.get('sec-purpose') ?? ''} ${h.get('purpose') ?? ''} ${h.get('x-purpose') ?? ''} ${h.get('x-moz') ?? ''}`.toLowerCase()
  if (purpose.includes('prefetch') || purpose.includes('preview')) return true
  return isBotUserAgent(request.headers.get('user-agent'))
}
