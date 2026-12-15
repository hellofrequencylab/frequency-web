import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  APP_HOST_PATTERN,
  appOrigin,
  requestAppOrigin,
  RESERVED_SITE_SUBDOMAINS,
  SITE_BASE_DOMAIN,
  chapterHostParts,
  isAppHost,
  networkChapterHost,
  normalizeHost,
  parseAppHosts,
  routeSiteHost,
  attributionQuery,
  siteDomainApiPath,
  subdomainAttributionHop,
  siteSlugFromSubdomain,
  siteSubdomainHost,
  spotlightHostDomain,
  subdomainSiteRedirect,
} from './host'

describe('normalizeHost', () => {
  it('lowercases and strips the port', () => {
    expect(normalizeHost('DanielTyack.com:443')).toBe('danieltyack.com')
  })
})

describe('isAppHost', () => {
  it("treats Frequency's own domains, previews and local hosts as the app", () => {
    for (const h of ['frequencylocal.com', 'www.frequencylocal.com', 'frequency-web-git-x.vercel.app', 'localhost:3000', '127.0.0.1', '']) {
      expect(isAppHost(h)).toBe(true)
    }
  })

  it('treats an extra APP_HOSTS entry as the app', () => {
    expect(isAppHost('staging.example.org', parseAppHosts('staging.example.org'))).toBe(true)
  })

  it("treats a Space's own domain as a site", () => {
    expect(isAppHost('danieltyack.com')).toBe(false)
  })
})

describe('a frequ.co link opened by a link-preview fetcher (SCAN-1616)', () => {
  it('answers the code route on frequ.co for a fetcher: one hop to the page', () => {
    expect(routeSiteHost('frequ.co', '/post-your-event', '', new Set(), { linkPreview: true })).toEqual({
      kind: 'rewrite',
      pathname: '/q/post-your-event',
    })
    expect(routeSiteHost('frequ.co', '/s/abc123', '', new Set(), { linkPreview: true })).toEqual({ kind: 'rewrite', pathname: '/s/abc123' })
  })

  it('still sends a person to the app origin first', () => {
    expect(routeSiteHost('frequ.co', '/post-your-event', '?x=1')).toMatchObject({ kind: 'redirect', permanent: false })
  })

  it('builds a code redirect on the app origin, never back on frequ.co', () => {
    expect(requestAppOrigin('https://frequ.co/q/post-your-event')).toBe(appOrigin())
    expect(requestAppOrigin('https://frequencylocal.com/q/x')).toBe('https://frequencylocal.com')
  })
})

describe('routeSiteHost', () => {
  it("leaves Frequency's own host alone", () => {
    expect(routeSiteHost('frequencylocal.com', '/feed', '')).toEqual({ kind: 'none' })
  })

  it('rewrites the site root to the hosted route', () => {
    expect(routeSiteHost('danieltyack.com', '/', '')).toEqual({ kind: 'rewrite', pathname: '/hosted/danieltyack.com' })
  })

  it('rewrites a page path to the hosted page route', () => {
    expect(routeSiteHost('danieltyack.com:443', '/about', '')).toEqual({
      kind: 'rewrite',
      pathname: '/hosted/danieltyack.com/about',
    })
  })

  it('redirects www to the apex, keeping the path and query', () => {
    expect(routeSiteHost('www.danieltyack.com', '/about', '?a=1')).toEqual({
      kind: 'redirect',
      location: 'https://danieltyack.com/about?a=1',
      permanent: true,
    })
  })

  // Owner ruling 2026-10-07 (ADR-1723): "When a user is on the website, they should never be re directed
  // back to the main site for anything." A deeper path stays on the site or is not found there.
  it('lands a Space path on the site page it stands for, never on Frequency', () => {
    expect(routeSiteHost('danieltyack.com', '/spaces/danieltyack/book', '?a=1')).toEqual({
      kind: 'redirect',
      location: 'https://danieltyack.com/book?a=1',
      permanent: false,
    })
    expect(routeSiteHost('danieltyack.com', '/spaces/danieltyack', '')).toEqual({
      kind: 'redirect',
      location: 'https://danieltyack.com/',
      permanent: false,
    })
  })

  it('answers any other deeper path with not found on the site', () => {
    expect(routeSiteHost('danieltyack.com', '/events/abc/extra', '')).toEqual({ kind: 'not-found' })
    expect(routeSiteHost('danieltyack.com', '/events/Not_A_Slug', '')).toEqual({ kind: 'not-found' })
    expect(routeSiteHost('danieltyack.com', '/spaces/danieltyack/book/extra', '')).toEqual({ kind: 'not-found' })
  })

  it('serves a product on the site itself (LIVE-3882)', () => {
    const id = '541c3871-27b3-4bea-b712-be2ba7ae4374'
    expect(routeSiteHost('shearkarma.frequencylocal.com', `/shop/${id}`, '')).toEqual({ kind: 'rewrite', pathname: `/hosted/shearkarma.frequencylocal.com/shop.${id}` })
    expect(routeSiteHost('shearkarma.frequencylocal.com', '/shop/not-a-product', '')).toEqual({ kind: 'not-found' })
    expect(routeSiteHost('shearkarma.frequencylocal.com', '/shop', '')).toEqual({ kind: 'rewrite', pathname: '/hosted/shearkarma.frequencylocal.com/shop' })
  })

  it('reads a journal piece on the site itself (LIVE-3883)', () => {
    expect(routeSiteHost('shearkarma.frequencylocal.com', '/journal/slow-beauty-1a2b3c4d', '')).toEqual({ kind: 'rewrite', pathname: '/hosted/shearkarma.frequencylocal.com/journal.slow-beauty-1a2b3c4d' })
    expect(routeSiteHost('shearkarma.frequencylocal.com', '/journal/Not_A_Slug', '')).toEqual({ kind: 'not-found' })
    expect(routeSiteHost('shearkarma.frequencylocal.com', '/journal', '')).toEqual({ kind: 'rewrite', pathname: '/hosted/shearkarma.frequencylocal.com/journal' })
  })

  it('serves a membership join on the site itself (LIVE-3880)', () => {
    const id = '00000000-0000-4000-8000-000000000001'
    expect(routeSiteHost('shearkarma.frequencylocal.com', `/join/${id}`, '')).toEqual({ kind: 'rewrite', pathname: `/hosted/shearkarma.frequencylocal.com/join.${id}` })
    expect(routeSiteHost('shearkarma.frequencylocal.com', '/join/not-a-tier', '')).toEqual({ kind: 'not-found' })
  })

  it('draws an event on the site itself (LIVE-3879)', () => {
    expect(routeSiteHost('shearkarma.frequencylocal.com', '/events/reiki-level-1', '')).toEqual({ kind: 'rewrite', pathname: '/hosted/shearkarma.frequencylocal.com/events.reiki-level-1' })
    expect(routeSiteHost('danieltyack.com', '/events/abc', '')).toEqual({ kind: 'rewrite', pathname: '/hosted/danieltyack.com/events.abc' })
  })

  it('serves the admin pages on the site itself (LIVE-864)', () => {
    const at = (p: string) => routeSiteHost('theheartonfire.com', p, '')
    expect(at('/admin')).toEqual({ kind: 'rewrite', pathname: '/hosted/theheartonfire.com/admin/overview' })
    expect(at('/admin/calendar')).toEqual({ kind: 'rewrite', pathname: '/hosted/theheartonfire.com/admin/calendar' })
    expect(at('/admin/enter')).toEqual({ kind: 'rewrite', pathname: '/hosted/theheartonfire.com/admin/enter' })
    expect(at('/admin/other')).toEqual({ kind: 'not-found' })
    expect(at('/admin/calendar/x')).toEqual({ kind: 'not-found' })
    expect(routeSiteHost('frequencylocal.com', '/admin', '')).toEqual({ kind: 'none' })
  })
})

describe('the internal /hosted route on Frequency (LIVE-784)', () => {
  it("404s /hosted asked for directly on Frequency's own host, so a site is never served twice", () => {
    expect(routeSiteHost('frequencylocal.com', '/hosted/danieltyack.com', '')).toEqual({ kind: 'not-found' })
    expect(routeSiteHost('frequencylocal.com', '/hosted', '')).toEqual({ kind: 'not-found' })
    expect(routeSiteHost('frequencylocal.com', '/hostedx', '')).toEqual({ kind: 'none' })
  })

  it('404s /hosted on a site host, on the site itself', () => {
    expect(routeSiteHost('danieltyack.com', '/hosted/other.com', '')).toEqual({ kind: 'not-found' })
  })

  it('serves /hosted/<host> on a built preview address only (LIVE-2693)', () => {
    const preview = 'frequency-web-git-x-team.vercel.app'
    const on = { previewHosted: true }
    expect(routeSiteHost(preview, '/hosted/aidentyack.com', '', new Set(), on)).toEqual({ kind: 'rewrite', pathname: '/hosted/aidentyack.com' })
    expect(routeSiteHost(preview, '/hosted/aidentyack.com/about', '', new Set(), on)).toEqual({ kind: 'rewrite', pathname: '/hosted/aidentyack.com/about' })
    expect(routeSiteHost(preview, '/hosted', '', new Set(), on)).toEqual({ kind: 'not-found' })
    expect(routeSiteHost(preview, '/hosted/aidentyack.com', '')).toEqual({ kind: 'not-found' })
    expect(routeSiteHost('frequencylocal.com', '/hosted/aidentyack.com', '', new Set(), on)).toEqual({ kind: 'not-found' })
    expect(routeSiteHost('danieltyack.com', '/hosted/other.com', '', new Set(), on)).toEqual({ kind: 'not-found' })
    expect(routeSiteHost(preview, '/feed', '', new Set(), on)).toEqual({ kind: 'none' })
  })
})

describe("a site host's crawler files (LIVE-783)", () => {
  it('rewrites robots.txt, sitemap.xml and llms.txt to the hosted crawler routes', () => {
    expect(routeSiteHost('danieltyack.com', '/robots.txt', '')).toEqual({
      kind: 'rewrite',
      pathname: '/hosted/danieltyack.com/robots.txt',
    })
    expect(routeSiteHost('danieltyack.com', '/sitemap.xml', '')).toEqual({
      kind: 'rewrite',
      pathname: '/hosted/danieltyack.com/site-sitemap',
    })
    expect(routeSiteHost('danieltyack.com', '/llms.txt', '')).toEqual({
      kind: 'rewrite',
      pathname: '/hosted/danieltyack.com/site-llms',
    })
  })

  it("leaves Frequency's own crawler files alone", () => {
    expect(routeSiteHost('frequencylocal.com', '/robots.txt', '')).toEqual({ kind: 'none' })
  })

  it("matches the proxy matcher's host arm to isAppHost, anchored the way Next anchors it", () => {
    const re = new RegExp(`^${APP_HOST_PATTERN}$`)
    for (const h of ['frequencylocal.com', 'www.frequencylocal.com', 'frequency-web-git-x.vercel.app', 'localhost', '127.0.0.1']) {
      expect(re.test(h), h).toBe(true)
      expect(isAppHost(h), h).toBe(true)
    }
    for (const h of ['danieltyack.com', 'www.danieltyack.com', 'mylocalhostshop.com', 'frequencylocal.com.evil.org']) {
      expect(re.test(h), h).toBe(false)
      expect(isAppHost(h), h).toBe(false)
    }
  })

  it('proxy.ts carries the same host pattern, literally, in its matcher', () => {
    const proxy = readFileSync('proxy.ts', 'utf8')
    const config = proxy.slice(proxy.indexOf('export const config'))
    // The source spells each backslash twice (a TS string literal); the runtime value has one.
    const asSource = APP_HOST_PATTERN.split('\\').join('\\\\')
    expect(config).toContain(`value: '${asSource}'`)
    expect(config).toContain(`source: '/(robots\\\\.txt|sitemap\\\\.xml|llms\\\\.txt)'`)
  })
})

describe('the free website subdomain (LIVE-782)', () => {
  it('defaults the base domain to frequencylocal.com', () => {
    expect(SITE_BASE_DOMAIN).toBe('frequencylocal.com')
  })

  it('reads the Space slug off a one-label subdomain', () => {
    expect(siteSlugFromSubdomain('danieltyack.frequencylocal.com')).toBe('danieltyack')
    expect(siteSlugFromSubdomain('DanielTyack.FrequencyLocal.com:443')).toBe('danieltyack')
    expect(siteSlugFromSubdomain('encinitas-nexus.frequencylocal.com')).toBe('encinitas-nexus')
  })

  it('keeps the apex, reserved labels, deeper subdomains and other domains off the site path', () => {
    for (const h of [
      'frequencylocal.com',
      'www.frequencylocal.com',
      'app.frequencylocal.com',
      'api.frequencylocal.com',
      'send.frequencylocal.com',
      'people.frequencylocal.com',
      'help.frequencylocal.com',
      'www.danieltyack.frequencylocal.com',
      'danieltyack.findafreq.com',
      'danieltyack.com',
      'frequencylocal.com.evil.org',
      'danieltyack.frequencylocal.com.evil.org',
    ]) {
      expect(siteSlugFromSubdomain(h), h).toBeNull()
    }
  })

  it('rejects labels that are not a valid Space slug', () => {
    for (const h of ['-bad.frequencylocal.com', 'bad-.frequencylocal.com', 'a--b.frequencylocal.com', 'xn--abc.frequencylocal.com', 'a_b.frequencylocal.com', `${'a'.repeat(64)}.frequencylocal.com`]) {
      expect(siteSlugFromSubdomain(h), h).toBeNull()
    }
  })

  it('honours another base domain', () => {
    expect(siteSlugFromSubdomain('danieltyack.example.net', 'example.net')).toBe('danieltyack')
    expect(siteSlugFromSubdomain('danieltyack.frequencylocal.com', 'example.net')).toBeNull()
  })

  it('spells the free host for a slug, or null when the slug cannot be one', () => {
    expect(siteSubdomainHost('danieltyack')).toBe('danieltyack.frequencylocal.com')
    expect(siteSubdomainHost('www')).toBeNull()
    expect(siteSubdomainHost('Not A Slug')).toBeNull()
    for (const label of RESERVED_SITE_SUBDOMAINS) expect(siteSubdomainHost(label), label).toBeNull()
  })

  it('stays one of Frequency own hosts, so nobody claims it as a custom domain', () => {
    expect(isAppHost('danieltyack.frequencylocal.com')).toBe(true)
  })

  it('rewrites the subdomain root, pages and crawler files to the hosted route', () => {
    const h = 'danieltyack.frequencylocal.com'
    expect(routeSiteHost(h, '/', '')).toEqual({ kind: 'rewrite', pathname: `/hosted/${h}` })
    expect(routeSiteHost(h, '/about', '')).toEqual({ kind: 'rewrite', pathname: `/hosted/${h}/about` })
    expect(routeSiteHost(h, '/robots.txt', '')).toEqual({ kind: 'rewrite', pathname: `/hosted/${h}/robots.txt` })
    expect(routeSiteHost(h, '/sitemap.xml', '')).toEqual({ kind: 'rewrite', pathname: `/hosted/${h}/site-sitemap` })
  })

  it('keeps deeper paths and /hosted on the subdomain on the site', () => {
    const h = 'danieltyack.frequencylocal.com'
    const deep = routeSiteHost(h, '/spaces/danieltyack/book', '?x=1')
    expect(deep).toEqual({ kind: 'redirect', location: `https://${h}/book?x=1`, permanent: false })
    expect(routeSiteHost(h, '/hosted/other.com', '')).toEqual({ kind: 'not-found' })
  })

  it('leaves reserved subdomains and an APP_HOSTS override as the app', () => {
    expect(routeSiteHost('www.frequencylocal.com', '/', '')).toEqual({ kind: 'none' })
    expect(routeSiteHost('app.frequencylocal.com', '/feed', '')).toEqual({ kind: 'none' })
    expect(routeSiteHost('help.frequencylocal.com', '/hosted/x', '')).toEqual({ kind: 'not-found' })
    expect(routeSiteHost('staging2.frequencylocal.com', '/', '', parseAppHosts('staging2.frequencylocal.com'))).toEqual({ kind: 'none' })
  })

  it("lets a website subdomain's crawler files through the proxy matcher", () => {
    const re = new RegExp(`^${APP_HOST_PATTERN}$`)
    expect(re.test('danieltyack.frequencylocal.com')).toBe(false)
    // A reserved one-label host also reaches the proxy, which passes Frequency's own file through.
    expect(routeSiteHost('help.frequencylocal.com', '/robots.txt', '')).toEqual({ kind: 'none' })
    // Every host the matcher keeps away from the proxy is one routeSiteHost leaves alone.
    for (const h of ['frequencylocal.com', 'www.frequencylocal.com', 'www.danieltyack.frequencylocal.com', 'a.b.frequencylocal.com']) {
      expect(re.test(h), h).toBe(true)
      expect(routeSiteHost(h, '/robots.txt', ''), h).toEqual({ kind: 'none' })
    }
  })
})

describe('the Collective Spotlight host (LIVE-855)', () => {
  it('reads the domain off spotlight.<domain>', () => {
    expect(spotlightHostDomain('Spotlight.DanielTyack.com:443')).toBe('danieltyack.com')
    expect(spotlightHostDomain('danieltyack.com')).toBeNull()
  })

  it("never takes Frequency's own hosts", () => {
    expect(spotlightHostDomain('spotlight.frequencylocal.com')).toBeNull()
    expect(spotlightHostDomain('spotlight.x.vercel.app')).toBeNull()
    expect(spotlightHostDomain('spotlight.localhost')).toBeNull()
    expect(spotlightHostDomain('spotlight.danieltyack.com', parseAppHosts('spotlight.danieltyack.com'))).toBeNull()
  })

  it('serves the Spotlight at the root and sends every other path to the website', () => {
    expect(routeSiteHost('spotlight.danieltyack.com', '/', '')).toEqual({
      kind: 'rewrite',
      pathname: '/hosted/spotlight.danieltyack.com/spotlight',
    })
    expect(routeSiteHost('spotlight.danieltyack.com', '/book', '?a=1')).toEqual({
      kind: 'redirect',
      location: 'https://danieltyack.com/book?a=1',
      permanent: false,
    })
    expect(routeSiteHost('spotlight.danieltyack.com', '/robots.txt', '')).toEqual({
      kind: 'redirect',
      location: 'https://danieltyack.com/robots.txt',
      permanent: false,
    })
  })

  it('takes the press beacon on the spotlight host itself (LIVE-856)', () => {
    expect(routeSiteHost('spotlight.danieltyack.com', '/spotlight-click', '')).toEqual({
      kind: 'rewrite',
      pathname: '/hosted/spotlight.danieltyack.com/spotlight-click',
    })
    expect(routeSiteHost('danieltyack.frequencylocal.com', '/spotlight-click', '')).toEqual({
      kind: 'rewrite',
      pathname: '/hosted/danieltyack.frequencylocal.com/spotlight-click',
    })
  })

  it('leaves the slug subdomain named spotlight to the slug rules', () => {
    expect(routeSiteHost('spotlight.frequencylocal.com', '/', '')).toEqual({
      kind: 'rewrite',
      pathname: '/hosted/spotlight.frequencylocal.com',
    })
  })
})

describe('subdomainSiteRedirect (SCAN-896)', () => {
  const sub = `danieltyack.${SITE_BASE_DOMAIN}`

  it('sends a subdomain page to the same page and query on the live custom domain', () => {
    expect(subdomainSiteRedirect(sub, '/', '', 'danieltyack.com')).toBe('https://danieltyack.com/')
    expect(subdomainSiteRedirect(sub, '/book', '?utm_source=ig&x=1', 'DanielTyack.com')).toBe(
      'https://danieltyack.com/book?utm_source=ig&x=1',
    )
    expect(subdomainSiteRedirect(`${sub}:443`, '/about', 'a=b', 'danieltyack.com')).toBe('https://danieltyack.com/about?a=b')
  })

  it('never redirects the custom domain itself, or any host that is not a slug subdomain', () => {
    expect(subdomainSiteRedirect('danieltyack.com', '/', '', 'danieltyack.com')).toBeNull()
    expect(subdomainSiteRedirect('www.danieltyack.com', '/book', '', 'danieltyack.com')).toBeNull()
    expect(subdomainSiteRedirect(SITE_BASE_DOMAIN, '/', '', 'danieltyack.com')).toBeNull()
    expect(subdomainSiteRedirect(`www.${SITE_BASE_DOMAIN}`, '/', '', 'danieltyack.com')).toBeNull()
  })

  it('serves the subdomain when the Space has no live custom domain', () => {
    expect(subdomainSiteRedirect(sub, '/', '', null)).toBeNull()
    expect(subdomainSiteRedirect(sub, '/book', '?a=1', '')).toBeNull()
    expect(subdomainSiteRedirect(sub, '/', '', sub)).toBeNull()
    expect(subdomainSiteRedirect(sub, '/', '', `other.${SITE_BASE_DOMAIN}`)).toBeNull()
  })

  it("keeps the owner's editor, API routes, crawler files and one-time links on the subdomain", () => {
    for (const path of ['/admin', '/admin/', '/admin/editor', '/admin/enter', '/api/anything', '/robots.txt', '/sitemap.xml', '/llms.txt', '/spotlight-click', '/confirm-booking', '/manage-booking', '/opengraph-image']) {
      expect(subdomainSiteRedirect(sub, path, '?token=t', 'danieltyack.com')).toBeNull()
    }
  })
})

describe('chapter subdomains on a Network domain', () => {
  it('spells a chapter host under the Network domain', () => {
    expect(networkChapterHost('encinitas', 'thegrouplocal.com')).toBe('encinitas.thegrouplocal.com')
    expect(networkChapterHost(' Oceanside ', 'TheGroupLocal.com')).toBe('oceanside.thegrouplocal.com')
  })

  it('drops the Network slug prefix from a chapter label', () => {
    expect(networkChapterHost('the-group-la-jolla', 'thegrouplocal.com', 'the-group')).toBe('la-jolla.thegrouplocal.com')
    expect(networkChapterHost('the-group-north-county', 'thegrouplocal.com', 'the-group')).toBe('north-county.thegrouplocal.com')
    expect(networkChapterHost('encinitas', 'thegrouplocal.com', 'the-group')).toBe('encinitas.thegrouplocal.com')
  })

  it('refuses a reserved or invalid slug, a missing domain and a Frequency domain', () => {
    expect(networkChapterHost('www', 'thegrouplocal.com')).toBeNull()
    expect(networkChapterHost('spotlight', 'thegrouplocal.com')).toBeNull()
    expect(networkChapterHost('not a label', 'thegrouplocal.com')).toBeNull()
    expect(networkChapterHost('encinitas', null)).toBeNull()
    expect(networkChapterHost('encinitas', 'frequencylocal.com')).toBeNull()
  })

  it('reads the label and Network domain off a chapter host', () => {
    expect(chapterHostParts('encinitas.thegrouplocal.com')).toEqual({ label: 'encinitas', networkDomain: 'thegrouplocal.com' })
    expect(chapterHostParts('Oceanside.TheGroupLocal.com:443')).toEqual({ label: 'oceanside', networkDomain: 'thegrouplocal.com' })
  })

  it('is not a chapter host: an apex, a Frequency host, a spotlight host, a reserved label, a deeper host', () => {
    expect(chapterHostParts('thegrouplocal.com')).toBeNull()
    expect(chapterHostParts('danieltyack.frequencylocal.com')).toBeNull()
    expect(chapterHostParts('spotlight.thegrouplocal.com')).toBeNull()
    expect(chapterHostParts('www.thegrouplocal.com')).toBeNull()
    expect(chapterHostParts('a.b.thegrouplocal.com')).toEqual({ label: 'a', networkDomain: 'b.thegrouplocal.com' })
  })

  it('routes a chapter host to the site route like any custom-domain site', () => {
    expect(routeSiteHost('encinitas.thegrouplocal.com', '/', '')).toEqual({ kind: 'rewrite', pathname: '/hosted/encinitas.thegrouplocal.com' })
    expect(routeSiteHost('encinitas.thegrouplocal.com', '/sitemap.xml', '')).toEqual({ kind: 'rewrite', pathname: '/hosted/encinitas.thegrouplocal.com/site-sitemap' })
  })
})

describe('the campaign tags that survive the subdomain hop (LIVE-SUBDOMAIN-ATTRIBUTION)', () => {
  const sub = `danieltyack.${SITE_BASE_DOMAIN}`

  it('keeps only the supported utm tags, re-encoded, and nothing private', () => {
    expect(attributionQuery('?utm_source=ig&utm_medium=bio&token=SECRET&code=123')).toBe('?utm_source=ig&utm_medium=bio')
    expect(attributionQuery('utm_campaign=spring%20launch&x=1')).toBe('?utm_campaign=spring+launch')
    expect(attributionQuery('?utm_term=&utm_content=a')).toBe('?utm_content=a')
    expect(attributionQuery(`?utm_source=${'a'.repeat(201)}`)).toBe('')
    expect(attributionQuery('?x=1')).toBe('')
    expect(attributionQuery('')).toBe('')
    expect(attributionQuery(null)).toBe('')
  })

  it('names the Space, the site page and the tags for a tagged page visit on a slug subdomain', () => {
    expect(subdomainAttributionHop(sub, '/', '?utm_source=ig')).toEqual({ slug: 'danieltyack', path: '/', query: '?utm_source=ig' })
    expect(subdomainAttributionHop(`${sub}:443`, '/book', '?utm_source=ig&token=x')).toEqual({ slug: 'danieltyack', path: '/book', query: '?utm_source=ig' })
  })

  it('stays out of every other case', () => {
    expect(subdomainAttributionHop(sub, '/book', '?x=1')).toBeNull()
    expect(subdomainAttributionHop(sub, '/book', '')).toBeNull()
    expect(subdomainAttributionHop('danieltyack.com', '/book', '?utm_source=ig')).toBeNull()
    expect(subdomainAttributionHop(SITE_BASE_DOMAIN, '/book', '?utm_source=ig')).toBeNull()
    expect(subdomainAttributionHop(sub, '/book', '?utm_source=ig', new Set([sub]))).toBeNull()
    expect(subdomainAttributionHop(sub, '/robots.txt', '?utm_source=ig')).toBeNull()
    expect(subdomainAttributionHop(sub, '/_s/enter', '?utm_source=ig')).toBeNull()
    expect(subdomainAttributionHop(sub, '/admin', '?utm_source=ig')).toBeNull()
    expect(subdomainAttributionHop(sub, '/spaces/danieltyack/book', '?utm_source=ig')).toBeNull()
    expect(subdomainAttributionHop(sub, '/Book', '?utm_source=ig')).toBeNull()
  })

  it('carries the tags onto the live domain through subdomainSiteRedirect, and never off a bound domain', () => {
    const hop = subdomainAttributionHop(sub, '/book', '?utm_source=ig&utm_campaign=x&token=no')!
    expect(subdomainSiteRedirect(sub, hop.path, hop.query, 'danieltyack.com')).toBe('https://danieltyack.com/book?utm_source=ig&utm_campaign=x')
    expect(subdomainSiteRedirect(sub, hop.path, hop.query, null)).toBeNull()
    expect(subdomainSiteRedirect(sub, hop.path, hop.query, `other.${SITE_BASE_DOMAIN}`)).toBeNull()
  })

  it('names the cached route the proxy asks', () => {
    expect(siteDomainApiPath('DanielTyack')).toBe('/api/site-domain/danieltyack')
  })
})
