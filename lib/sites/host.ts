// CUSTOM-DOMAIN SITE ROUTING (PROG-E10 phase 2, ADR-1708). PURE + dependency-free, because proxy.ts
// runs it on every request and anything it imports is parsed on every request too.
//
// A Space's external website can be served on the Space's own domain (spaces.domain, set from the
// Domain section of the Space's Page panel). The proxy cannot ask the database which hosts are sites on
// every request, so it decides by EXCLUSION: Frequency's own hosts (below) are the app, and any other
// host that reaches this deployment is a site host. A host only reaches the deployment once it has been
// added to the Vercel project (which the Domain section does), and the site route then resolves it to a
// Space by domain, so an unbound host simply 404s.
//
// On a site host:
//   • `www.<apex>` redirects to the apex, so one origin carries the site.
//   • `/` and `/<page>` rewrite to /hosted/<host>[/<page>], the site route, which re-resolves the Space
//     by domain (getSpaceByDomain, behind the custom_domain gate). /hosted asked for directly on
//     Frequency's own host is a 404 here, so a site is never served twice (LIVE-784).
//   • `/robots.txt`, `/sitemap.xml` and `/llms.txt` rewrite to /hosted/<host>/robots.txt|site-sitemap|site-llms, so a site
//     host describes the SITE to a crawler, not Frequency (PROG-E10 phase 4). proxy.ts's matcher skips
//     both files on Frequency's own hosts (HYG-048) and lets them through on any other host, using
//     APP_HOST_PATTERN below.
//   • any deeper path (`/spaces/...`, `/events/...`, a block's link into the app) redirects to the
//     same path on Frequency, so app links on the site keep working.
//
// THE FREE SUBDOMAIN (LIVE-782, owner ask 2026-10-06: "a separate website at website.frequencylocal.com").
// Every Space website also lives at `<slug>.<SITE_BASE_DOMAIN>` (danieltyack.frequencylocal.com) with no
// setup. siteSlugFromSubdomain reads the slug off a one-label subdomain of SITE_BASE_DOMAIN; reserved
// labels (www, app, api, the mail hosts and the like) and anything that is not a valid Space slug stay
// the app. A slug subdomain rewrites to the same /hosted/<host> route a custom domain does, and the
// hosted resolver turns the host back into the Space by slug (lib/sites/hosted.ts). The subdomain is
// still one of Frequency's own hosts to isAppHost, so nobody can claim it as their custom domain.

/** The domain every Space website gets a free `<slug>.` address under (LIVE-782). The ONE place it is
 *  named: env SITE_BASE_DOMAIN, defaulting to frequencylocal.com. proxy.ts's matcher literal assumes
 *  the default (see APP_HOST_PATTERN). */
export const SITE_BASE_DOMAIN: string =
  (process.env.SITE_BASE_DOMAIN ?? '').trim().toLowerCase().replace(/^\.+|\.+$/g, '') || 'frequencylocal.com'

/** Subdomain labels that are never a Space website: Frequency's own web, API and mail hosts, plus
 *  names a future Frequency host is likely to want. A Space whose slug is one of these keeps its
 *  /sites address instead (siteSubdomainHost returns null). */
export const RESERVED_SITE_SUBDOMAINS: ReadonlySet<string> = new Set([
  'www', 'app', 'api', 'admin', 'auth', 'login', 'account', 'dashboard', 'studio',
  'send', 'reply', 'people', 'inbound', 'mail', 'email', 'smtp', 'imap', 'pop', 'webmail', 'mx',
  'help', 'support', 'docs', 'status', 'blog', 'news', 'beta', 'go', 'm', 'ns1', 'ns2',
  'cdn', 'static', 'assets', 'media', 'images', 'files',
  'dev', 'staging', 'preview', 'test', 'demo', 'sandbox',
  'sites', 'site', 'hosted', 'spaces', 'space', 'partners', 'partner', 'frequency',
])

/** A Space slug as a DNS label: lowercase letters and digits in hyphen-joined runs, 63 chars at most. */
const SITE_LABEL_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** Can `slug` be a site subdomain label (valid, short enough, not reserved)? */
function siteLabelOk(label: string): boolean {
  return label.length > 0 && label.length <= 63 && SITE_LABEL_RE.test(label) && !RESERVED_SITE_SUBDOMAINS.has(label)
}

/** The Space slug a free website subdomain names, or null when `host` is not one. `danieltyack.
 *  frequencylocal.com` is `danieltyack`; the apex, `www.`, any reserved label, a deeper subdomain and
 *  an invalid slug are all null. */
export function siteSlugFromSubdomain(host: string | null | undefined, baseDomain: string = SITE_BASE_DOMAIN): string | null {
  const h = normalizeHost(host)
  const suffix = `.${baseDomain}`
  if (!h.endsWith(suffix)) return null
  const label = h.slice(0, -suffix.length)
  return siteLabelOk(label) ? label : null
}

/** The free website host for a Space slug (`<slug>.frequencylocal.com`), or null when the slug cannot
 *  be a subdomain (reserved or not a valid label), in which case the site keeps its /sites address. */
export function siteSubdomainHost(slug: string, baseDomain: string = SITE_BASE_DOMAIN): string | null {
  const label = slug.trim().toLowerCase()
  return siteLabelOk(label) ? `${label}.${baseDomain}` : null
}

/** CHAPTER SUBDOMAINS (owner ask 2026-10-22: "encinitas.thegrouplocal.com and oceanside.thegrouplocal.com").
 *  A Network that holds a custom domain gives each chapter the address `<chapter slug>.<that domain>`.
 *  The host reaches the deployment once it is attached to the Vercel project, and the proxy already
 *  sends any non-Frequency host to the site route, so only the resolve changes (lib/sites/hosted.ts).
 *  The host for a chapter slug, or null when the slug cannot be a label (reserved, invalid) or the
 *  domain is one of Frequency's own. */
export function networkChapterHost(slug: string, networkDomain: string | null | undefined, networkSlug?: string | null): string | null {
  const label = chapterLabel(slug, networkSlug)
  const domain = normalizeHost(networkDomain)
  if (!domain || !domain.includes('.') || isAppHost(domain) || label === 'spotlight' || !siteLabelOk(label)) return null
  return `${label}.${domain}`
}

/** A chapter's label on its Network's domain: its slug without the Network's own prefix, so
 *  `the-group-encinitas` under `the-group` is `encinitas`. A slug that does not start with the prefix
 *  (or is only the prefix) is its own label. */
function chapterLabel(slug: string, networkSlug?: string | null): string {
  const s = slug.trim().toLowerCase()
  const prefix = `${(networkSlug ?? '').trim().toLowerCase()}-`
  return prefix.length > 1 && s.startsWith(prefix) && s.length > prefix.length ? s.slice(prefix.length) : s
}

/** The chapter label and Network domain a host could mean (`encinitas.thegrouplocal.com` is `encinitas` of
 *  `thegrouplocal.com`), or null for one of Frequency's own hosts, a `spotlight.` host, or a host that is
 *  not label-plus-domain. Only a candidate: the resolve checks the Network really holds the domain. */
export function chapterHostParts(
  host: string | null | undefined,
  appHosts: Set<string> = new Set(),
): { label: string; networkDomain: string } | null {
  const h = normalizeHost(host)
  if (isAppHost(h, appHosts)) return null
  const dot = h.indexOf('.')
  if (dot < 1) return null
  const label = h.slice(0, dot)
  const networkDomain = h.slice(dot + 1)
  if (label === 'spotlight' || !networkDomain.includes('.') || !siteLabelOk(label) || isAppHost(networkDomain, appHosts)) return null
  return { label, networkDomain }
}

/** THE SHORT-LINK DOMAIN (LIVE-1961, owner 2026-12-09: "I want to use frequ.co as my link shortening
 *  domain"; it replaces the freq.ie plan, which could not be registered). frequ.co is never a Space's
 *  website and never serves a page itself: every request hops to the same address on Frequency's own
 *  origin, so the scan log, the bot filter, the referral and lead cookies and the signed-in check all
 *  run exactly where they always have (/q/<slug> and /s/<code> on frequencylocal.com).
 *    frequ.co/<slug>    -> <app>/q/<slug>   (dynamic codes: QR, outreach, Link Generator, FlowWeb)
 *    frequ.co/s/<code>  -> <app>/s/<code>   (share links)
 *    frequ.co/          -> <app>
 *    www.frequ.co/...   -> frequ.co/...
 *  Anything else is a 404. Every old frequencylocal.com/q/ and /s/ link keeps working untouched. */
export const SHORT_LINK_HOST = 'frequ.co'
export const SHORT_LINK_ORIGIN = `https://${SHORT_LINK_HOST}`

/** A /q or /s code as it appears in a URL path segment (the qr_codes and share_links slug shape). */
const SHORT_CODE_RE = /^[a-z0-9-]{3,48}$/i

export function isShortLinkHost(host: string | null | undefined): boolean {
  const h = normalizeHost(host)
  return h === SHORT_LINK_HOST || h === `www.${SHORT_LINK_HOST}`
}

/** The Frequency path a short-domain path stands for: `/<slug>` is `/q/<slug>`, `/s/<code>` is itself,
 *  `/` is the home page. Null for anything else. PURE. */
export function shortLinkAppPath(pathname: string): string | null {
  const segments = pathname.split('/').filter(Boolean)
  if (segments.length === 0) return '/'
  if (segments.length === 1 && SHORT_CODE_RE.test(segments[0]!)) return `/q/${segments[0]!.toLowerCase()}`
  if (segments.length === 2 && segments[0] === 's' && SHORT_CODE_RE.test(segments[1]!)) return `/s/${segments[1]!.toLowerCase()}`
  return null
}

/** What a request on the short-link host does (see SHORT_LINK_HOST). The query rides along, so an
 *  NFC tag's `?m=nfc` still reaches the resolver. PURE. */
export function shortLinkHostRoute(
  host: string | null | undefined,
  pathname: string,
  search: string,
  { linkPreview = false }: { linkPreview?: boolean } = {},
): SiteRoute {
  const h = normalizeHost(host)
  if (h.startsWith('www.')) return { kind: 'redirect', location: `${SHORT_LINK_ORIGIN}${pathname}${search}`, permanent: true }
  const path = shortLinkAppPath(pathname)
  if (!path) return { kind: 'not-found' }
  if (path === '/') return { kind: 'redirect', location: appOrigin(), permanent: false }
  // A link-preview fetcher (WhatsApp, iMessage, Slack, Telegram) gets ONE hop to the real page, not two
  // (SCAN-1616): the code route answers right here on frequ.co, and its redirect is built on the app
  // origin (requestAppOrigin). A person still hops to the app origin first, because the scan log, the
  // referral cookie and the signed-in check need it; a fetcher is never logged and carries no cookie.
  if (linkPreview) return { kind: 'rewrite', pathname: path }
  return { kind: 'redirect', location: `${appOrigin()}${path}${search}`, permanent: false }
}

/** The origin a code route builds its redirect on: the request's own, except on the short-link host,
 *  whose paths are codes, so a target built there would come back to the code route. PURE. */
export function requestAppOrigin(requestUrl: string): string {
  const url = new URL(requestUrl)
  return isShortLinkHost(url.host) ? appOrigin() : url.origin
}

/** Frequency's own apex domains. Every subdomain of these is the app too. */
const APP_APEXES = ['frequencylocal.com', 'vercel.app', 'localhost']

/** The crawler files a site host answers for itself (PROG-E10 phase 4), each with the /hosted/<host>
 *  route that answers it. The sitemap's route is NOT a folder named `sitemap.xml`: Next treats any
 *  `/sitemap.xml` segment as a metadata route (its sitemap regex is unanchored, the robots one is
 *  anchored to the app root), so a rewrite to /hosted/<host>/sitemap.xml fell through to the [page]
 *  route and 404'd on every site domain. `llms.txt` describes the site to AI crawlers instead of
 *  answering with Frequency's own file. */
const SITE_CRAWLER_ROUTES: ReadonlyMap<string, string> = new Map([
  ['/robots.txt', '/robots.txt'],
  ['/sitemap.xml', '/site-sitemap'],
  ['/llms.txt', '/site-llms'],
])
export const SITE_CRAWLER_FILES: ReadonlySet<string> = new Set(SITE_CRAWLER_ROUTES.keys())

/** APP_APEXES (plus `localhost` and bare IPs) as the anchored host regex proxy.ts's matcher uses in
 *  its `missing: [{ type: 'host' }]` arm. The matcher must be a literal, so proxy.ts repeats this
 *  string; host.test.ts holds the two equal and checks it against isAppHost. Wrapped in one group
 *  because Next anchors it as `^${value}$`, and a bare alternation would anchor only its ends.
 *
 *  On frequencylocal.com it names only the apex, `www.` and deeper subdomains (LIVE-782): a ONE-label
 *  subdomain may be a Space website (`danieltyack.frequencylocal.com`), so its robots.txt and
 *  sitemap.xml must reach the proxy, which rewrites a site's and passes a reserved host's through
 *  untouched. Spelled for the default SITE_BASE_DOMAIN; host.test.ts fails if the two drift. */
export const APP_HOST_PATTERN =
  '(?:(?:www\\.|(?:[^.]+\\.){2,})?frequencylocal\\.com|(?:.+\\.)?vercel\\.app|localhost|[\\d.]+)'

/** The route a custom-domain site is rewritten to. */
export const HOSTED_PREFIX = '/hosted'

/** Frequency's own origin, for links off a site into the app. */
export function appOrigin(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://frequencylocal.com').replace(/\/$/, '')
}

/** Lowercase a Host header and drop its port. */
export function normalizeHost(host: string | null | undefined): string {
  return (host ?? '').trim().toLowerCase().replace(/:\d+$/, '')
}

/** Extra app hosts from an APP_HOSTS value (comma-separated), for a deployment on another domain. */
export function parseAppHosts(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? '')
      .split(',')
      .map((h) => normalizeHost(h))
      .filter(Boolean),
  )
}

/** Is `host` one of Frequency's own hosts (the app), rather than a Space's site? An IP address or an
 *  empty host counts as the app, so nothing unusual is ever sent to a site by accident. */
export function isAppHost(host: string, extra: Set<string> = new Set()): boolean {
  const h = normalizeHost(host)
  if (!h || !h.includes('.') || /^[\d.]+$/.test(h) || h.startsWith('[')) return true
  if (extra.has(h)) return true
  // The short-link domain is Frequency's own: no Space can claim it as a website.
  if (isShortLinkHost(h)) return true
  const configured = normalizeHost(urlHost(process.env.NEXT_PUBLIC_SITE_URL))
  const configuredApp = normalizeHost(urlHost(process.env.NEXT_PUBLIC_APP_URL))
  if (h === configured || h === configuredApp) return true
  return APP_APEXES.some((apex) => h === apex || h.endsWith(`.${apex}`))
}

function urlHost(url: string | undefined): string {
  if (!url) return ''
  try {
    return new URL(url).host
  } catch {
    return ''
  }
}

export type SiteRoute =
  | { kind: 'none' }
  | { kind: 'redirect'; location: string; permanent: boolean }
  | { kind: 'rewrite'; pathname: string }
  | { kind: 'not-found' }

/** THE COLLECTIVE SPOTLIGHT HOST (LIVE-855, owner ask 2026-10-07: "Collective users have
 *  spotlight.theirwebsite.com"). `spotlight.<domain>` serves the Space's Spotlight for a Space that holds
 *  `<domain>` as its own. Returns `<domain>`, or null when `host` is not one: the remainder must be a real
 *  domain that is not one of Frequency's own (so `spotlight.frequencylocal.com` stays a slug subdomain). */
export function spotlightHostDomain(host: string | null | undefined, appHosts: Set<string> = new Set()): string | null {
  const h = normalizeHost(host)
  if (!h.startsWith('spotlight.')) return null
  const rest = h.slice('spotlight.'.length)
  if (!rest.includes('.') || isAppHost(rest, appHosts) || appHosts.has(h)) return null
  return rest
}

/** The Spotlight page segment on a site host (`/spotlight`), and the root a spotlight host rewrites to. */
export const SPOTLIGHT_PAGE = 'spotlight'

/** Where a Spotlight on a website host sends its Link card press beacon (LIVE-856): the site's own origin, so
 *  the page's connect-src ('self') allows it, rewritten to /hosted/<host>/spotlight-click. */
export const SPOTLIGHT_CLICK_PATH = '/spotlight-click'

/** Is `pathname` the internal site route (/hosted or below)? */
export function isHostedPath(pathname: string): boolean {
  return pathname === HOSTED_PREFIX || pathname.startsWith(`${HOSTED_PREFIX}/`)
}

/** Decide what a request on `host` for `pathname` does. `none` means it is one of Frequency's own hosts.
 *  `not-found` is the internal /hosted route asked for directly on Frequency's own host: it only ever
 *  answers through this function's own rewrite of a site host, so the cached site pages need no Host
 *  header check of their own (PROG-E10 phase 5, LIVE-784). */
const SITE_ADMIN_SEGMENT = 'admin'
/** The website's own event pages (LIVE-3879): `/events/<slug>`. */
export const SITE_EVENTS_SEGMENT = 'events'
/** The website's own product pages (LIVE-3882): `/shop/<product id>`. */
export const SITE_SHOP_SEGMENT = 'shop'
/** A product id in a site path (a UUID). */
const SITE_PRODUCT_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
/** The website's own journal reading pages (LIVE-3883): `/journal/<slug>`. */
export const SITE_JOURNAL_SEGMENT = 'journal'
/** The website's own membership join pages (LIVE-3880): `/join/<tier id>`. */
export const SITE_JOIN_SEGMENT = 'join'

/** A site item page (`/events/<slug>`) is served by the site's one-segment page route, as `events.<slug>`: a page slug
 *  never holds a dot, so only this rewrite can make one, and the site keeps a single page route (PAGE-FRAMEWORK). */
export function siteItemPage(kind: string, item: string): string {
  return `${kind}.${item}`
}

/** The reverse of siteItemPage: the kind and item a page param names, or null for an ordinary page slug. */
export function readSiteItemPage(page: string): { kind: string; item: string } | null {
  const dot = page.indexOf('.')
  if (dot <= 0 || dot === page.length - 1) return null
  return { kind: page.slice(0, dot), item: page.slice(dot + 1) }
}
const SITE_VISITOR_SEGMENT = '_s'
const SITE_VISITOR_PATHS: ReadonlySet<string> = new Set(['enter', 'me', 'exit'])
const SITE_ADMIN_PATHS: ReadonlySet<string> = new Set(['overview', 'calendar', 'editor', 'enter', 'session'])

export function routeSiteHost(
  host: string | null | undefined,
  pathname: string,
  search: string,
  appHosts: Set<string> = new Set(),
  { previewHosted = false, linkPreview = false }: { previewHosted?: boolean; linkPreview?: boolean } = {},
): SiteRoute {
  const h = normalizeHost(host)
  // The short-link domain (frequ.co) is never a site: decided before anything else.
  if (isShortLinkHost(h)) return shortLinkHostRoute(h, pathname, search, { linkPreview })
  // A BUILT PREVIEW can serve a Site at /hosted/<host> on its own *.vercel.app address, so a change to a
  // Site can be checked before it reaches production (LIVE-2693). Production never passes previewHosted,
  // and only a *.vercel.app host takes it, so frequencylocal.com and every site domain keep the 404 below.
  if (previewHosted && isHostedPath(pathname) && pathname !== HOSTED_PREFIX && h.endsWith('.vercel.app')) {
    return { kind: 'rewrite', pathname }
  }
  // `spotlight.<domain>` (LIVE-855) is the Spotlight alone: its root is the Spotlight, and every other path
  // belongs to the Space's website on `<domain>`, so it goes there.
  const spotlightOf = spotlightHostDomain(h, appHosts)
  if (spotlightOf) {
    if (pathname === SPOTLIGHT_CLICK_PATH) return { kind: 'rewrite', pathname: `${HOSTED_PREFIX}/${h}${SPOTLIGHT_CLICK_PATH}` }
    if (pathname === '/' || pathname === '') return { kind: 'rewrite', pathname: `${HOSTED_PREFIX}/${h}/${SPOTLIGHT_PAGE}` }
    return { kind: 'redirect', location: `https://${spotlightOf}${pathname}${search}`, permanent: false }
  }
  // A Space's free website subdomain (LIVE-782) is a site host even though it sits under Frequency's
  // own apex, unless APP_HOSTS names it as the app on purpose.
  const subdomainSite = !appHosts.has(h) && siteSlugFromSubdomain(h) !== null
  if (!subdomainSite && isAppHost(h, appHosts)) return isHostedPath(pathname) ? { kind: 'not-found' } : { kind: 'none' }

  if (!subdomainSite && h.startsWith('www.')) {
    return { kind: 'redirect', location: `https://${h.slice(4)}${pathname}${search}`, permanent: true }
  }

  if (SITE_CRAWLER_FILES.has(pathname)) return { kind: 'rewrite', pathname: `${HOSTED_PREFIX}/${h}${SITE_CRAWLER_ROUTES.get(pathname)}` }

  const segments = pathname.split('/').filter(Boolean)
  if (segments.length === 0) return { kind: 'rewrite', pathname: `${HOSTED_PREFIX}/${h}` }
  // The visitor's sign-in on the website (LIVE-1207): `/_s/enter`, `/_s/me`, `/_s/exit`. The underscore keeps
  // it from ever being a page slug an owner can name (a page slug starts with a letter or digit).
  if (segments[0] === SITE_VISITOR_SEGMENT && segments.length === 2) {
    return SITE_VISITOR_PATHS.has(segments[1])
      ? { kind: 'rewrite', pathname: `${HOSTED_PREFIX}/${h}/visitor/${segments[1]}` }
      : { kind: 'not-found' }
  }
  // The website's admin pages (LIVE-864): /admin is the Executive Overview, /admin/<view> one of them, and
  // /admin/enter the handoff that lets a Space manager in (lib/sites/site-admin-pass.ts).
  if (segments[0] === SITE_ADMIN_SEGMENT && segments.length <= 2) {
    const view = segments[1] ?? 'overview'
    return SITE_ADMIN_PATHS.has(view)
      ? { kind: 'rewrite', pathname: `${HOSTED_PREFIX}/${h}/${SITE_ADMIN_SEGMENT}/${view}` }
      : { kind: 'not-found' }
  }
  if (segments.length === 1 && /^[a-z0-9][a-z0-9-]*$/.test(segments[0])) {
    return { kind: 'rewrite', pathname: `${HOSTED_PREFIX}/${h}/${segments[0]}` }
  }
  // An event on the website itself (LIVE-3879): `/events/<slug>` is drawn by the site, with its RSVP and ticket door,
  // so a visitor never leaves for Frequency to join a gathering the Space runs.
  if (segments.length === 2 && segments[0] === SITE_EVENTS_SEGMENT && /^[a-z0-9][a-z0-9-]*$/.test(segments[1])) {
    return { kind: 'rewrite', pathname: `${HOSTED_PREFIX}/${h}/${siteItemPage(SITE_EVENTS_SEGMENT, segments[1])}` }
  }
  // A product on the website itself (LIVE-3882): `/shop/<product id>` is drawn by the site and paid on the page, so a
  // visitor never leaves for Frequency to buy what the Space sells.
  if (segments.length === 2 && segments[0] === SITE_SHOP_SEGMENT && SITE_PRODUCT_ID_RE.test(segments[1])) {
    return { kind: 'rewrite', pathname: `${HOSTED_PREFIX}/${h}/${siteItemPage(SITE_SHOP_SEGMENT, segments[1])}` }
  }
  // A journal piece on the website itself (LIVE-3883): `/journal/<slug>` is read on the site, in its own chrome.
  if (segments.length === 2 && segments[0] === SITE_JOURNAL_SEGMENT && /^[a-z0-9][a-z0-9-]*$/.test(segments[1])) {
    return { kind: 'rewrite', pathname: `${HOSTED_PREFIX}/${h}/${siteItemPage(SITE_JOURNAL_SEGMENT, segments[1])}` }
  }
  // Joining a membership on the website itself (LIVE-3880): `/join/<tier id>`, paid on the page.
  if (segments.length === 2 && segments[0] === SITE_JOIN_SEGMENT && /^[0-9a-f-]{36}$/.test(segments[1])) {
    return { kind: 'rewrite', pathname: `${HOSTED_PREFIX}/${h}/${siteItemPage(SITE_JOIN_SEGMENT, segments[1])}` }
  }
  // A website stands alone (owner ruling 2026-10-07, ADR-1723: "When a user is on the website, they should
  // never be re directed back to the main site for anything."). A Space path, from a block the theme does
  // not style or an old share link, lands on the site's own page; anything else deeper is not on the site.
  const onSite = sitePathForSpacePath(segments)
  if (onSite) return { kind: 'redirect', location: `https://${h}${onSite}${search}`, permanent: false }
  return { kind: 'not-found' }
}

/** The site page a `/spaces/<slug>[/<page>]` path stands for on a website: the root is Home, a page is that
 *  page at the site's root (`/book`, `/contact`, an owner page). Null for any other path. The host already
 *  names the Space, so the slug in the path is not consulted: a wrong one just lands on this site's page. */
export function sitePathForSpacePath(segments: string[]): string | null {
  if (segments[0] !== 'spaces' || segments.length < 2 || segments.length > 3) return null
  const page = segments[2]
  if (page === undefined) return '/'
  return /^[a-z0-9][a-z0-9-]*$/.test(page) ? `/${page}` : null
}

/** The paths a Space's free subdomain keeps answering itself even once the site has moved to its own
 *  domain (SCAN-896): the owner's editor and its handoff (`/admin`, `/admin/*`), API routes, the
 *  booking-confirmation link a guest's email already carries, the Spotlight click beacon, the share
 *  card, and the crawler files (which already name the bound domain as the site's one origin). */
function subdomainKeepsPath(pathname: string): boolean {
  const first = pathname.split('/').filter(Boolean)[0] ?? ''
  if (first === SITE_ADMIN_SEGMENT || first === 'api') return true
  if (first === 'confirm-booking' || first === 'manage-booking' || first === 'opengraph-image') return true
  return pathname === SPOTLIGHT_CLICK_PATH || SITE_CRAWLER_FILES.has(pathname)
}

// CAMPAIGN TAGS SURVIVE THE HOP (LIVE-SUBDOMAIN-ATTRIBUTION). A Space's free subdomain whose website is
// live on its own domain 308s to the same page there from the ISR page (lib/sites/hosted.ts), which
// cannot see the query string, so `?utm_source=ig` was lost on the hop. The proxy now makes the hop
// itself for the one case that matters: a page request on a slug subdomain that carries a supported
// campaign tag. It keeps ONLY the tags named here, each value capped, so a token, a code or anything
// private in the query never follows the visitor to another host. Everything else is unchanged: the
// proxy still never reads the database (the live domain comes from a cached JSON route, see
// lib/sites/live-domain-lookup.ts), and a subdomain with no live domain keeps serving its own pages.
const ATTRIBUTION_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id'] as const
const ATTRIBUTION_VALUE_MAX = 200

/** The supported campaign tags of a query string, re-encoded, as `?k=v&k=v`; '' when it carries none. PURE. */
export function attributionQuery(search: string | null | undefined): string {
  const raw = (search ?? '').trim()
  if (!raw) return ''
  const params = new URLSearchParams(raw.startsWith('?') ? raw.slice(1) : raw)
  const kept = new URLSearchParams()
  for (const key of ATTRIBUTION_KEYS) {
    const value = params.get(key)
    if (value && value.length <= ATTRIBUTION_VALUE_MAX) kept.set(key, value)
  }
  const out = kept.toString()
  return out ? `?${out}` : ''
}

/** The cached JSON route the proxy asks for a Space website's live custom domain (app/api/site-domain/[slug]). */
export const siteDomainApiPath = (slug: string): string => `/api/site-domain/${encodeURIComponent(slug.trim().toLowerCase())}`

/** A tagged page request on a slug subdomain: which Space, which site page, and the tags to carry. Null for
 *  any other host, for a path that is not a site page (crawler files, the visitor and admin routes, a deeper
 *  Space path), for a path subdomainKeepsPath names, and for a query with no supported tag. PURE. */
export function subdomainAttributionHop(
  host: string | null | undefined,
  pathname: string,
  search: string | null | undefined,
  appHosts: Set<string> = new Set(),
): { slug: string; path: string; query: string } | null {
  const h = normalizeHost(host)
  if (appHosts.has(h)) return null
  const slug = siteSlugFromSubdomain(h)
  if (!slug) return null
  const query = attributionQuery(search)
  if (!query) return null
  const segments = pathname.split('/').filter(Boolean)
  const path = segments.length === 0 ? '/' : segments.length === 1 && /^[a-z0-9][a-z0-9-]*$/.test(segments[0]) ? `/${segments[0]}` : null
  if (!path || subdomainKeepsPath(path)) return null
  return { slug, path, query }
}

/** ONE SITE, ONE ADDRESS (SCAN-896, owner 2026-10-14: "Once a user has established a custom domain, their
 *  subdomain site should redirect to their main site."). Where a request on a Space's free subdomain
 *  (`<slug>.frequencylocal.com`) should go permanently, given the domain its site is live on
 *  (`boundDomain`: the Space's bound, published custom domain, lib/sites/site-domain.ts liveSiteDomain),
 *  or null to serve it here. Null for any host that is not a slug subdomain (the custom domain itself
 *  never redirects), for no bound domain, and for the paths subdomainKeepsPath names. Path and query
 *  are kept. Pure, so it is unit-tested directly. */
export function subdomainSiteRedirect(
  host: string | null | undefined,
  pathname: string,
  search: string,
  boundDomain: string | null | undefined,
): string | null {
  const h = normalizeHost(host)
  const domain = normalizeHost(boundDomain)
  if (!domain || domain === h || siteSlugFromSubdomain(h) === null) return null
  if (siteSlugFromSubdomain(domain) !== null) return null
  const path = pathname.startsWith('/') ? pathname : `/${pathname}`
  if (subdomainKeepsPath(path)) return null
  const query = search && !search.startsWith('?') ? `?${search}` : search
  return `https://${domain}${path}${query}`
}
