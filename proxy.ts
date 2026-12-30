import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import {
  FIRST_TOUCH_COOKIE,
  CHANNEL_COOKIE,
  FIRST_TOUCH_MAX_AGE,
  buildFirstTouch,
  encodeFirstTouch,
} from '@/lib/attribution/first-touch'
import { appSignInDestination } from '@/lib/apps/intent'
import { isProfileRef } from '@/lib/qr/public-url'
import { hasPublicTwin, publicIndexTwin } from '@/lib/nav/public-twin'
import { memberEventRewrite } from '@/lib/nav/member-event-rewrite'
import { memberSpaceRewrite } from '@/lib/nav/member-space-rewrite'
import { shouldWriteMarker } from '@/lib/nav/marker-cookie'
import { frontDoorRedirect } from '@/lib/nav/front-door'
import { anonFeedInShell, anonFeedRoute } from '@/lib/nav/anon-feed'
import { anonEventsRewrite } from '@/lib/nav/anon-events'
import { SITE_DESIGN } from '@/lib/theme/design'
import { referralsEnabled, staffMfaRequiredFlag } from '@/lib/platform-flags'
import { isFunnelSplashPath } from '@/lib/funnels/definitions'
import { supabaseUrl, supabaseAnonKey } from '@/lib/supabase/env'
import { ACCOUNT_COOKIE } from '@/lib/theme/mode'
import {
  CONSENT_COOKIE,
  CONSENT_REGION_COOKIE,
  CONSENT_MAX_AGE,
  analyticsAllowed,
  parseConsentChoice,
  requiresPriorConsent,
} from '@/lib/consent/cookie-consent'
import {
  MARKETPLACE_ENTRY_COOKIE,
  MARKETPLACE_ENTRY_MAX_AGE,
  stampMarketplaceView,
} from '@/lib/commerce/marketplace-entry'
import { SITE_CRAWLER_FILES, parseAppHosts, routeSiteHost, subdomainAttributionHop, subdomainSiteRedirect } from '@/lib/sites/host'
import { lookupLiveSiteDomain } from '@/lib/sites/live-domain-lookup'
import { SECURE_COOKIE } from '@/lib/http/cookie-secure'
import { isAutomatedRequest } from '@/lib/http/bot-ua'
import { actionNeedsStaffAal2Check, refuseAdminActionWithoutAal2 } from '@/lib/auth/mfa-policy'
import { isStaffAuthUser } from '@/lib/auth/staff-by-uid'
import { nonceCspFor, type NonceCsp } from '@/lib/security/csp-nonce'
import { guardEventRequest } from '@/lib/security/event-scrape-guard'
import { BUILD_FILE_ROUTE, GATED_BUILD_FILES } from '@/lib/build-access/files'

// Extra app hosts beyond Frequency's own domains (PROG-E10 phase 2, lib/sites/host.ts), parsed once.
const APP_HOSTS = parseAppHosts(process.env.APP_HOSTS)

// The referral attribution cookie — the referrer's profile id, consumed once at
// onboarding by applyReferralAttribution (lib/qr/referral.ts). Name + attributes MUST
// match the /q resolver (app/q/[slug]/route.ts) so both entry points feed one consumer.
const REF_COOKIE = 'fq_ref'
const REF_COOKIE_MAX_AGE = 60 * 60 * 24 * 30 // 30 days

// How long the account marker outlives the session it mirrors. A year: the marker is refreshed on
// every authed request, so this only governs a browser that stops visiting, and the cost of it
// lasting too long is that a lapsed member sees their own chosen mode. The cost of it expiring too
// soon is a member's dark mode silently reverting to light mid-use.
const ACCOUNT_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

// The member Feed, and where a signed-out visitor reads its public preview under DAWN (the rewrite below).
const FEED_PATH = '/feed'
const FEED_PREVIEW_PATH = '/feed-preview'

const PROTECTED_PATHS = [
  '/feed',
  '/nearby',
  '/circles',
  '/practices',
  '/journeys',
  '/channels',
  '/events',
  '/messages',
  '/people',
  '/search',
  '/crew',
  '/on-air',
  '/groups',
  '/profile',
  '/admin',
  '/onboarding',
  '/settings',
]

// The try-first funnel's session page (SCAN-1136), and /upgrade, where the /pricing Crew card sends everyone
// (LIVE-2907). Exact match, not a prefix. Left to the (main) layout, a signed-out visitor was sent to the home page
// before the page's own redirect to /sign-in ever ran, so "Join Crew" landed on the home page with no way back.
const SESSION_ROUTES = new Set(['/offer', '/upgrade'])

// CREATE A SPACE, SIGNED OUT (LIVE-1969, ADR-1933; owner 2026-11-02: every logged-out click on launch, build a
// Space, Spotlight or website opens the wizard). /spaces/new used to be the funnel's second session page and a cold
// /launch went to the Spotlight sign-in form. /launch/start (the Free Spotlight buttons) is NOT a door any more (owner 2026-11-13): signed out it opens the Spotlight step, which needs no account (app/(main)/launch/start/route.ts). For a visitor with no
// account they all open the wizard that needs no account, /launch-your-business, and the door's query (kit or theme,
// mode, intents, niche, name) rides along untouched: lib/create-space/door.ts reads it back on the wizard. The hop
// happens here, before the (main) layout, for the same reason /offer is gated here; the pages keep the same
// redirect as their own fallback (lib/launch/destination.ts). Exact matches: `/spaces/new` as a prefix would also
// catch a Space whose slug starts with "new", and /launch/claim, /launch/resume and the step pages stay the
// account's own (the wizard's hand-over and the come-back links sign in first).
const CREATE_SPACE_DOORS = new Set(['/spaces/new', '/launch'])
const CREATE_SPACE_WIZARD = '/launch-your-business'

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  // An encoded backslash in a path (/join%5C, /discover/spaces%5C) is a mistyped link or a bot probe, and
  // reaching the router makes it look for a page file that does not exist and answer a 500 that Sentry
  // counts (SCAN-1237). A trailing one is a typo for the page before it, so send the visitor there; one
  // anywhere else is no page of ours.
  if (/%5c/i.test(pathname)) {
    const cleaned = pathname.replace(/(?:%5c)+$/i, '')
    if (cleaned && cleaned !== pathname && !/%5c/i.test(cleaned)) {
      const to = request.nextUrl.clone()
      to.pathname = cleaned
      return NextResponse.redirect(to, 308)
    }
    return new NextResponse('Not found', { status: 404 })
  }

  // A SPACE WEBSITE ON ITS OWN DOMAIN (customDomain, PROG-E10 phase 2). Any host that is not one of
  // Frequency's own never reaches the app below: no session read, no attribution cookie, no tenancy.
  // Its pages rewrite to the /hosted site route; a deeper Space path lands on the site's own page and
  // anything else deeper 404s there, never sending a visitor to Frequency (ADR-1723). A few string
  // compares, no database call (lib/sites/host.ts).
  // A built preview also serves a Site at /hosted/<host> on its *.vercel.app address (LIVE-2693), so a Site
  // change can be checked before production. Previews sit behind Vercel's login.
  const site = routeSiteHost(request.headers.get('host'), pathname, request.nextUrl.search, APP_HOSTS, {
    previewHosted: process.env.VERCEL_ENV === 'preview',
    linkPreview: isAutomatedRequest(request),
  })
  if (site.kind === 'redirect') return NextResponse.redirect(site.location, site.permanent ? 308 : 307)
  // The internal site route asked for directly on Frequency's host (never a second copy of a site), or a
  // path a website does not have.
  if (site.kind === 'not-found') return new NextResponse('Not found', { status: 404 })
  if (site.kind === 'rewrite') {
    // A tagged visit to a slug subdomain whose website lives on its own domain hops there WITH its
    // campaign tags (LIVE-SUBDOMAIN-ATTRIBUTION): the ISR page's own redirect cannot see the query. One
    // cached JSON read on Frequency's origin, never the database; a null answer falls through to the page.
    const hop = subdomainAttributionHop(request.headers.get('host'), pathname, request.nextUrl.search, APP_HOSTS)
    if (hop) {
      const target = subdomainSiteRedirect(request.headers.get('host'), hop.path, hop.query, await lookupLiveSiteDomain(hop.slug))
      if (target) return NextResponse.redirect(target, 308)
    }
    const url = request.nextUrl.clone()
    url.pathname = site.pathname
    return NextResponse.rewrite(url)
  }
  // A crawler file on one of Frequency's own hosts only reaches here through the matcher's host arm
  // (an APP_HOSTS host it cannot name). It is Frequency's own robots.txt / sitemap.xml: pass it
  // through untouched, with no session read and no attribution cookie (HYG-048).
  if (SITE_CRAWLER_FILES.has(pathname)) return NextResponse.next()

  // A /build library PDF is never served as a static file (SCAN-1619): the gated route hands it only to a viewer
  // who may open its item, and sends anyone else to the item's lock panel.
  if (Object.prototype.hasOwnProperty.call(GATED_BUILD_FILES, pathname)) {
    const url = request.nextUrl.clone()
    url.pathname = BUILD_FILE_ROUTE
    url.search = `?f=${encodeURIComponent(pathname)}`
    return NextResponse.rewrite(url)
  }

  // Expose the current route to server components — next/headers can't see the URL
  // otherwise. The right rail reads `x-pathname` to choose its page-specific panels
  // while staying server-rendered (ADR-161). `x-search` carries the query string so a
  // deep server component (e.g. a layout-engine block) can read the page's facets —
  // searchParams are a PAGE prop and never reach a nested module otherwise. Recomputed
  // per response so it always reflects the latest (cookie-mutated) request headers.
  //
  // THE NONCE (SCAN-1243, lib/security/csp-nonce.ts). When this response carries the nonce-based
  // script policy, the same two headers ride the REQUEST: Next reads the nonce out of
  // `Content-Security-Policy` and stamps it on its own scripts, and the (main) layout reads `x-nonce`
  // for the one inline script it writes. `csp` is null unless a rollout switch is on AND the path the
  // app renders is a member-app page, so with both switches blank nothing here runs.
  const withPath = (req: NextRequest, csp: NonceCsp | null = null) => {
    const headers = new Headers(req.headers)
    headers.set('x-pathname', pathname)
    headers.set('x-search', req.nextUrl.search)
    if (csp) {
      headers.set('x-nonce', csp.nonce)
      headers.set('Content-Security-Policy', csp.enforcedDuringRun ?? csp.policy)
    } else {
      // Only the proxy names a nonce. A caller's own `x-nonce` never reaches the layout.
      headers.delete('x-nonce')
    }
    return headers
  }
  // The policy goes on the RESPONSE at each return, never where a response is created: the Supabase
  // cookie handler below replaces `supabaseResponse`, and a header set on the first one would be lost.
  const withCsp = (res: NextResponse, csp: NonceCsp | null) => {
    if (csp) {
      res.headers.set(csp.header, csp.policy)
      // The test run: the enforced header names the nonce too, or Next never stamps it (csp-nonce.ts).
      if (csp.enforcedDuringRun) res.headers.set('Content-Security-Policy', csp.enforcedDuringRun)
    }
    return res
  }
  // For the page this request names. A rewrite below renders a DIFFERENT path and asks again for it.
  const pageCsp = await nonceCspFor(request, pathname)

  // Start with a plain pass-through response. We may replace it below once
  // the Supabase cookie handler needs to write updated session cookies.
  let supabaseResponse = NextResponse.next({ request: { headers: withPath(request, pageCsp) } })

  const supabase = createServerClient(
    supabaseUrl(),
    supabaseAnonKey(),
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          // Mutate the request cookies first so any downstream Server Component
          // that reads cookies() sees the refreshed values within this request.
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          // Re-create the response with the mutated request so Next.js forwards
          // the updated cookies to the browser (and re-stamp x-pathname).
          supabaseResponse = NextResponse.next({ request: { headers: withPath(request, pageCsp) } })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // IMPORTANT: Do not add any logic between createServerClient and getClaims().
  // A stray await or early return can silently break session refresh, causing
  // users to appear randomly logged out.
  //
  // getClaims, NOT getUser (owner ruling 2026-11-18, PERF-008): the project signs access tokens with an
  // asymmetric ES256 key, so getClaims verifies the token's signature and expiry LOCALLY against the
  // published JWKS (cached per warm function for 10 minutes) and refreshes an expiring session exactly
  // as getUser did. getUser was a GET /auth/v1/user network call, about 130 ms, in front of every
  // signed-in request. The proxy only ever asks "is someone signed in" (routing and the account
  // marker); every page still makes its own strict getUser check (lib/auth.ts getCachedUser), so a
  // revoked session is still refused by the render that reads data. This is Supabase's documented
  // middleware pattern for asymmetric keys.
  //
  // SCAN-1122: a request with no Supabase auth cookie cannot hold a session, so the network round
  // trip to Supabase is skipped for it and `user` is null (the same answer getClaims() would give).
  // Anonymous visitors and crawlers are most public-page traffic. Cookie names are the @supabase/ssr
  // defaults: `sb-<project-ref>-auth-token`, split into `.0`, `.1` chunks when large.
  const hasAuthCookie = request.cookies.getAll().some((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name))
  const user = hasAuthCookie ? ((await supabase.auth.getClaims()).data?.claims ?? null) : null

  // TWO-STEP CODES FOR STAFF (SEC-046). An admin server action from a session that has not passed a
  // two-step code is refused here, before it runs. The staff guards cover every page and the actions
  // that call them (lib/auth/mfa.ts); this covers the admin actions that gate themselves another way.
  if (
    refuseAdminActionWithoutAal2({
      method: request.method,
      pathname,
      isServerAction: request.headers.has('next-action'),
      aal: (user as { aal?: unknown } | null)?.aal,
    }) &&
    // Read only on the refusal path, so the flag costs nothing on every other request.
    (await staffMfaRequiredFlag())
  ) {
    return new NextResponse('Two-step code required', { status: 403 })
  }

  // SEC-077: the same rule for a staff ACCOUNT on any path. A server action runs by its id wherever it is
  // posted, so an /admin action posted from /feed skipped the rule above and every action gated by a
  // bespoke isJanitor / staffCan check ran on a one-factor session. Read only when a signed-in session
  // without aal2 posts an action and the setting is on, so members and the setting-off default pay nothing.
  const sub = (user as { sub?: unknown } | null)?.sub
  if (
    typeof sub === 'string' &&
    actionNeedsStaffAal2Check({ method: request.method, isServerAction: request.headers.has('next-action'), aal: (user as { aal?: unknown } | null)?.aal }) &&
    (await staffMfaRequiredFlag()) &&
    (await isStaffAuthUser(sub))
  ) {
    return new NextResponse('Two-step code required', { status: 403 })
  }

  // THE EVENT SCRAPE GUARD (SEC-049, lib/security/event-scrape-guard.ts). Event pages and feeds only: AI
  // crawlers and self-announced scraping tools are refused, an address that followed the hidden trap link
  // is refused while signed out, and every address reads event pages through a rate window. `user` is the
  // VERIFIED session from getClaims above, so a forged auth cookie earns no member window.
  const eventGuard = await guardEventRequest(request, pathname, user !== null)
  if (eventGuard) return new NextResponse(eventGuard.body, { status: eventGuard.status, headers: eventGuard.headers })

  // The ACCOUNT MARKER (owner, 2026-09-11: "user cannot change to dark until they have an account").
  //
  // The mode decision has to be made in the pre-paint script in app/layout.tsx — that is the only
  // place early enough to stop a flash — and that script cannot await an auth round trip. So the one
  // fact it needs, "does this browser belong to someone with an account", is written here, where
  // `user` is already resolved and costs nothing extra, as a non-httpOnly cookie the script can read
  // synchronously. Set on every authed request and DELETED on every anonymous one, so signing out
  // clears it on the very next response with no sign-out wiring to forget.
  //
  // ⚠️ PRESENTATIONAL ONLY — never read for authorization. See ACCOUNT_COOKIE in lib/theme/mode.ts
  // for why it is this marker rather than a probe of the Supabase cookie (that one has a
  // `-code-verifier` sibling which exists mid-magic-link, before there is a session).
  //
  // Set on `supabaseResponse`, which every redirect branch below already copies its cookies from,
  // so a member redirected to their feed arrives with the marker in hand.
  //
  // Written when the browser lacks it, and refreshed on a full page load; NEVER re-sent on a Server
  // Action or an RSC request that already carries it (LIVE-649, ADR-1617). A cookie set here on an
  // action makes Next report "cookies changed", and the client then drops its whole prefetch cache
  // and re-prefetches every visible Link: one request per Link per heartbeat. lib/nav/marker-cookie.ts.
  if (user) {
    if (shouldWriteMarker(request, ACCOUNT_COOKIE, '1')) supabaseResponse.cookies.set(ACCOUNT_COOKIE, '1', {
      path: '/', maxAge: ACCOUNT_COOKIE_MAX_AGE, sameSite: 'lax',
    })
  } else if (request.cookies.get(ACCOUNT_COOKIE)) {
    supabaseResponse.cookies.delete(ACCOUNT_COOKIE)
  }

  // ── COOKIE CONSENT, DECIDED HERE BECAUSE THE WRITER IS HERE (OWN-061, ADR-1370) ───────────────
  //
  // The 90-day first-touch cookie below is written at the EDGE, on the visitor's very first request,
  // before a byte of page JS runs. That is why a banner alone could never gate it: by the time any
  // component could render a question, the answer had already been written to the device. The gate
  // has to sit in front of the writer, and this is the writer.
  //
  // Two facts, one law (lib/consent/cookie-consent.ts):
  //   · `fq_ask` tells the browser whether prior consent is required where it is, so the head script
  //     and the banner can answer synchronously without a second geo lookup. `x-vercel-ip-country`
  //     is the same header app/q/[slug]/route.ts already reads. It is set on every response so a
  //     visitor who moves region is re-asked, and deleted rather than left stale when they leave one.
  //   · `fq_consent` is what they answered, written by the banner in the browser and read here.
  //
  // OUTSIDE the prior-consent region `analyticsAllowed` is true for an un-decided visitor, so this
  // block is a no-op and first-touch behaves exactly as it did before. Nothing about the existing
  // default changed for anyone the law does not cover.
  const priorConsentRegion = requiresPriorConsent(request.headers.get('x-vercel-ip-country'))
  // Same rule as the account marker above (LIVE-649): only when missing, or on a full page load.
  if (priorConsentRegion) {
    if (shouldWriteMarker(request, CONSENT_REGION_COOKIE, '1')) supabaseResponse.cookies.set(CONSENT_REGION_COOKIE, '1', {
      path: '/', maxAge: CONSENT_MAX_AGE, sameSite: 'lax',
    })
  } else if (request.cookies.get(CONSENT_REGION_COOKIE)) {
    supabaseResponse.cookies.delete(CONSENT_REGION_COOKIE)
  }
  const trackingAllowed = analyticsAllowed({
    choice: parseConsentChoice(request.cookies.get(CONSENT_COOKIE)?.value),
    priorConsentRegion,
  })

  // ── MARKETPLACE DISCOVERY STAMP (LIVE-220, ADR-1419) ──────────────────────────────────────────
  //
  // A server action cannot see the calling path, and a client argument is forgeable by omission.
  // The Market and Journey sales pages are discovery surfaces at RENDER time. Stamp the product
  // (or Journey slug) here, httpOnly, signed. Checkout reads it. `/store/<id>` is not a
  // discovery surface and is not stamped. Not consent-gated: this is the take-rate contract,
  // not attribution storage. A declined banner must not reclassify a Market sale as `self`.
  const marketplaceStamp = stampMarketplaceView(
    pathname,
    request.cookies.get(MARKETPLACE_ENTRY_COOKIE)?.value,
  )
  if (marketplaceStamp) {
    supabaseResponse.cookies.set(MARKETPLACE_ENTRY_COOKIE, marketplaceStamp, {
      httpOnly: true,
      secure: SECURE_COOKIE,
      sameSite: 'lax',
      path: '/',
      maxAge: MARKETPLACE_ENTRY_MAX_AGE,
    })
  }

  // First-touch attribution (ADR-095): record HOW an anonymous visitor first
  // arrived — campaign, referrer, landing page — once, immutably, so it survives
  // the sign-in round-trip and is never lost. Best practice is capture-on-arrival.
  if (!user) {
    // Profile SHARE-LINK referral (the bug fix): a person's share link/QR carries
    // `?ref=<ownerProfileId>` (see publicShareUrl). A Server Component page can't set
    // cookies, so — exactly as the /q resolver does for an owner-owned scan — we drop the
    // `fq_ref` attribution cookie HERE for an anonymous visitor, and the eventual signup is
    // credited to that owner at onboarding (applyReferralAttribution). Gated identically to
    // /q: anonymous only, referrals master switch on. Set BEFORE the protected-path redirect
    // below so the cookie is copied onto the /sign-in redirect (profiles are protected).
    //
    // Not a hot-path DB read: the flag is only consulted when the `?ref` param is actually
    // present (share-link traffic), which is rare. First-touch wins — never overwrite an
    // existing fq_ref. The ref is UUID-validated so a junk value can't poison the cookie;
    // applyReferralAttribution still checks the referrer exists + isn't self before crediting.
    const ref = request.nextUrl.searchParams.get('ref')
    if (isProfileRef(ref) && !request.cookies.get(REF_COOKIE)) {
      // Master switch (defaults on, like the /q resolver). Read defensively: the flag
      // reader is React-cache wrapped, so a non-render context must never throw the proxy.
      // Both branches assign, so no initializer is needed (and a dead one trips CodeQL).
      let enabled: boolean
      try {
        enabled = await referralsEnabled()
      } catch {
        enabled = true
      }
      if (enabled) {
        supabaseResponse.cookies.set(REF_COOKIE, ref, {
          httpOnly: true,
          secure: SECURE_COOKIE,
          sameSite: 'lax',
          path: '/',
          maxAge: REF_COOKIE_MAX_AGE,
        })
      }
    }

    // 🔴 `trackingAllowed` FIRST, and it is not a style choice: the two writes below are the exact
    // pair OWN-061's ruling names ("a banner that gates GA4 but lets the attribution cookie set on
    // first paint is not consent, it is a banner"). Both are attribution storage, both are
    // non-essential, both are 90 days, so both wait for a yes where a yes is required.
    if (trackingAllowed && !request.cookies.get(FIRST_TOUCH_COOKIE)) {
      const touch = buildFirstTouch(request.nextUrl.searchParams, pathname, request.headers.get('referer'))
      supabaseResponse.cookies.set(FIRST_TOUCH_COOKIE, encodeFirstTouch(touch), {
        path: '/', maxAge: FIRST_TOUCH_MAX_AGE, sameSite: 'lax', secure: SECURE_COOKIE,
      })
    }
    // High-level channel hint for the person-driven entry routes (the QR resolver
    // sets its own on /q). Feeds last-touch; first-touch still wins the tag.
    // /join/<x> is two doors on one segment (ADR-1090): a Circle INVITE token is a
    // referral, but a Funnel SPLASH slug (/join/breathwork) is not person-driven —
    // its channel comes from utm/referrer like any campaign landing, exactly as it
    // did at /beta/<slug>. isFunnelSplashPath tells them apart (code Funnel slugs
    // are known synchronously; only they have splashes).
    const channelHint = pathname.startsWith('/join/') && !isFunnelSplashPath(pathname)
      ? 'referral'
      : pathname.startsWith('/events/')
        ? 'event_guest'
        : null
    if (trackingAllowed && channelHint) {
      supabaseResponse.cookies.set(CHANNEL_COOKIE, channelHint, {
        path: '/', maxAge: FIRST_TOUCH_MAX_AGE, sameSite: 'lax',
      })
    }
  }

  // ── THE FRONT DOOR FOLLOWS THE VIEWER (owner directive, 2026-09-01) ──────────────────────
  // `/` is the marketing splash for a VISITOR and the feed for a MEMBER. This REVERSES the
  // earlier rule ("the splash is the front door for everyone, signed in or out") that
  // app/page.tsx used to state in its own comment — a signed-in member landing on the sales
  // pitch for the product they already pay attention to is the clearest way to tell them the
  // site does not know who they are.
  //
  // It lives HERE, not in app/page.tsx, for three reasons:
  //   · a member never pays to render the whole marketing document just to be sent away —
  //     the redirect happens before the route is entered at all;
  //   · one rule covers web and phone together. The installed PWA's manifest `start_url` is
  //     "/" (public/manifest.json), so opening the app from a home screen is the same request
  //     a desktop browser makes, and both now open on the feed;
  //   · the proxy already holds `user` from the getClaims() above, so this costs no extra read.
  //
  // `?preview` is the ONE way through for a signed-in viewer, and it is not invented here: it
  // is the href the page editor's "View home" button already uses
  // (app/(main)/pages/home/page.tsx). An operator who cannot look at the front door they just
  // edited cannot edit it.
  //
  // SIGNED-OUT IS UNTOUCHED. A visitor and a crawler still get the splash at `/`, so the
  // indexable front door, its canonical, and its cacheability do not move.
  //
  // The DECISION is lib/nav/front-door.ts, not the `if` below, so it can be driven directly by
  // front-door.test.ts. Nothing in this file is cheap to unit-test — it needs a NextRequest, a
  // live Supabase client and a session cookie — and a routing rule that only the integration
  // path can exercise is one nobody re-checks.
  const frontDoor = frontDoorRedirect({
    pathname,
    signedIn: !!user,
    preview: request.nextUrl.searchParams.has('preview') || request.nextUrl.searchParams.has('home'),
  })
  if (frontDoor) {
    const feedUrl = request.nextUrl.clone()
    feedUrl.pathname = frontDoor
    // The query is DROPPED rather than inherited, for the same reason the /sign-in redirect
    // below rebuilds its own: whatever rode in on the marketing front door (utm_*, ?ref) is
    // campaign input the feed has no use for, and `?ref`/first-touch are anonymous-only paths
    // that already ran above.
    feedUrl.search = ''
    const redirectResponse = NextResponse.redirect(feedUrl)
    // Carry any freshly-rotated session cookies onto the redirect, exactly as the protected
    // -path redirect does — dropping them here would sign the member out on their own front door.
    supabaseResponse.cookies
      .getAll()
      .forEach((cookie) => redirectResponse.cookies.set(cookie))
    return redirectResponse
  }

  // Calendar feed downloads (.ics) are intentionally shareable — anyone with
  // the event link should be able to add it to their calendar. Events are
  // already anon-readable via the public_landing_reads RLS policies.
  const isShareableFeed = pathname.endsWith('.ics')
  // SCAN-720: the opt-in "Save contact" card at /people/<handle>/vcard is a public file built from
  // the member's own opt-in (the route 404s otherwise), and the person holding it is a stranger who
  // scanned a printed code. Anchored to the vcard leaf only: /people and /people/<handle> stay
  // protected exactly as before.
  const isPublicVcard = /^\/people\/[^/]+\/vcard$/.test(pathname)
  // The Funnels front door (ADR-068, renamed ADR-1090) lives at /join, which is
  // deliberately NOT in PROTECTED_PATHS: signed-out visitors run the whole
  // cinematic induction (sign-in embedded) at /join, the staff-only preview at
  // /join/preview (the page gates staff itself), and the splash/invite pages at /join/<slug>. The pages
  // themselves auth-gate every write. Old /onboarding/beta URLs 308 to /join in
  // next.config.ts BEFORE this proxy runs, so the '/onboarding' protected prefix
  // never sees them and needs no carve-out any more.
  // Public events (SEO/AIO + shareable): the events index and an event's detail page are
  // anon-readable — a signed-out visitor sees the event and is prompted to sign in for any
  // action. The CREATE flow (/events/new) and host MANAGE sub-routes stay protected.
  const isPublicEventView =
    pathname === '/events' ||
    (pathname.startsWith('/events/') &&
      pathname !== '/events/new' &&
      !pathname.startsWith('/events/new/') &&
      !/\/manage(\/|$)/.test(pathname))
  // Member detail routes with a canonical PUBLIC twin under /discover (lib/nav/public-twin.ts).
  // A share link or QR resolves to the MEMBER url (/circles/<slug>, /practices/<id>, …), so
  // bouncing an anonymous recipient to /sign-in dead-ends the one growth channel that costs
  // nothing. Let the request through to the (main) layout, whose signed-out branch resolves the
  // twin and redirects there. Only the DETAIL route matches: the index pages and every /manage,
  // /edit and /settings sub-route fall through and stay protected exactly as before.
  const isTwinRedirectable = hasPublicTwin(pathname)
  // THE SIGNED-OUT FEED (owner, 2026-10-14; lib/nav/anon-feed.ts). The header's first item is Feed for
  // everyone, so a signed-out visitor who opens the bare /feed is never sent to a sign-in wall. Under
  // Frequency it is the REAL Feed in the member shell, with the viewer drawn as Anonymous: the request
  // passes through to app/(main)/layout.tsx, which renders that shell for this one path with public reads
  // only (SCAN-889). Under DAWN it is the public preview, an internal rewrite to app/(public)/feed-preview
  // so the URL stays /feed. Only the bare path: every /feed/* stays protected below.
  const anonFeedShell = anonFeedRoute({ pathname, signedIn: !!user, design: SITE_DESIGN }) === 'shell'
  const isProtected =
    !isShareableFeed &&
    !isPublicVcard &&
    !isPublicEventView &&
    !isTwinRedirectable &&
    !anonFeedShell &&
    (PROTECTED_PATHS.some((p) => pathname.startsWith(p)) || SESSION_ROUTES.has(pathname.replace(/\/$/, '')))

  if (!anonFeedInShell(SITE_DESIGN) && !user && pathname === FEED_PATH) {
    const previewUrl = request.nextUrl.clone()
    previewUrl.pathname = FEED_PREVIEW_PATH
    const rewriteResponse = NextResponse.rewrite(previewUrl, {
      request: { headers: withPath(request) },
    })
    supabaseResponse.cookies.getAll().forEach((cookie) => rewriteResponse.cookies.set(cookie))
    return rewriteResponse
  }

  // THE SIGNED-OUT EVENTS INDEX (PERF-045, lib/nav/anon-events.ts). Same body in the light public frame at
  // app/(public)/events-public, so a phone skips the member shell's script. The address stays /events and
  // the query string rides along. That page is not a nonce route, so it keeps the static policy, as
  // /feed-preview does.
  const anonEventsPath = anonEventsRewrite(pathname, !!user)
  if (anonEventsPath) {
    const eventsUrl = request.nextUrl.clone()
    eventsUrl.pathname = anonEventsPath
    const rewriteResponse = NextResponse.rewrite(eventsUrl, {
      request: { headers: withPath(request) },
    })
    supabaseResponse.cookies.getAll().forEach((cookie) => rewriteResponse.cookies.set(cookie))
    return rewriteResponse
  }

  // A member index with a public listing (SCAN-912: /circles to /discover/circles). Signed out, the
  // visitor gets the public listing, not a sign-in wall; the query string rides along.
  const indexTwin = user ? null : publicIndexTwin(pathname)
  if (indexTwin) {
    const twinUrl = request.nextUrl.clone()
    twinUrl.pathname = indexTwin
    const twinResponse = NextResponse.redirect(twinUrl)
    supabaseResponse.cookies.getAll().forEach((cookie) => twinResponse.cookies.set(cookie))
    return twinResponse
  }

  if (!user && CREATE_SPACE_DOORS.has(pathname.replace(/\/$/, ''))) {
    const wizardUrl = request.nextUrl.clone()
    wizardUrl.pathname = CREATE_SPACE_WIZARD
    const wizardResponse = NextResponse.redirect(wizardUrl)
    supabaseResponse.cookies.getAll().forEach((cookie) => wizardResponse.cookies.set(cookie))
    return wizardResponse
  }

  if (!user && isProtected) {
    const signInUrl = request.nextUrl.clone()
    signInUrl.pathname = '/sign-in'
    // Carry WHERE THEY WERE GOING through the sign-in round trip. Without this the destination was
    // simply dropped: someone who followed a link to a specific page got a bare sign-in form and,
    // after clicking the magic link, landed on /feed having never reached the thing they came for.
    // The machinery to honour it already existed end to end and nothing was feeding it — /sign-in
    // reads `next`, re-validates it as a same-origin absolute path, and stashes it in the short-lived
    // `fq_post_login` cookie, which /auth/callback re-reads and re-validates before redirecting.
    //
    // The search string rides along so a parameterised destination survives, and the query is REBUILT
    // rather than inherited: `clone()` keeps the original page's params, which would otherwise arrive
    // on /sign-in as stray input (a `?ref` is already banked in a cookie above, and an `?error` would
    // render someone else's error banner on the form).
    const destination = appSignInDestination(pathname, request.nextUrl.search)
    signInUrl.search = ''
    signInUrl.searchParams.set('next', destination)
    // Copy any refreshed session cookies onto the redirect response so they
    // are not lost (e.g. a nearly-expired token that was just rotated).
    const redirectResponse = NextResponse.redirect(signInUrl)
    supabaseResponse.cookies
      .getAll()
      .forEach((cookie) => redirectResponse.cookies.set(cookie))
    return redirectResponse
  }

  // SCAN-636. A signed-in member on the public event URL keeps RSVP, tickets, and
  // host tools on the existing page. The rewrite is internal: the share URL stays
  // /events/<slug>, and withPath above stamps that path on x-pathname. Crawlers
  // and signed-out visitors fall through to the ISR body on page.tsx, except a
  // signed-out organizer on the claim link (?claim=<token>), who needs the member
  // page's Claim This Event banner (SCAN-799).
  const eventMemberPath = memberEventRewrite(
    pathname,
    !!user,
    request.nextUrl.searchParams.has('claim'),
  )
  if (eventMemberPath) {
    const memberUrl = request.nextUrl.clone()
    memberUrl.pathname = eventMemberPath
    // The member page is a per-request render under app/(main), so it can carry the nonce (SCAN-1243).
    const memberCsp = await nonceCspFor(request, eventMemberPath)
    const rewriteResponse = NextResponse.rewrite(memberUrl, {
      request: { headers: withPath(request, memberCsp) },
    })
    supabaseResponse.cookies.getAll().forEach((cookie) => rewriteResponse.cookies.set(cookie))
    return withCsp(rewriteResponse, memberCsp)
  }

  // SCAN-644. A signed-in member on the public Space URL keeps follow, owner
  // tools, and private-Space access on the existing profile. The rewrite is
  // internal: the share URL stays /spaces/<slug> (or /podcasts/<show>), and
  // withPath above stamps that path on x-pathname. Crawlers and signed-out
  // visitors fall through to the ISR body under (public).
  const spaceMemberPath = memberSpaceRewrite(pathname, !!user)
  if (spaceMemberPath) {
    const memberUrl = request.nextUrl.clone()
    memberUrl.pathname = spaceMemberPath
    const memberCsp = await nonceCspFor(request, spaceMemberPath)
    const rewriteResponse = NextResponse.rewrite(memberUrl, {
      request: { headers: withPath(request, memberCsp) },
    })
    supabaseResponse.cookies.getAll().forEach((cookie) => rewriteResponse.cookies.set(cookie))
    return withCsp(rewriteResponse, memberCsp)
  }

  return withCsp(supabaseResponse, pageCsp)
}

export const config = {
  matcher: [
    // Run on all paths except Next.js internals, static assets, and the four CRAWLER FILES.
    //
    // The crawler files are the HYG-048 exclusion, and they are here for a measured reason: this
    // middleware runs first-touch attribution, so every `GET /robots.txt` and `GET /sitemap.xml`
    // came back with a `Set-Cookie: fq_attr=...` carrying `landing:"/robots.txt"` and
    // `Max-Age=7776000`. Two consequences, both small and both real: a pointless Set-Cookie on every
    // crawler request, and — for any bot that keeps cookies — a 90-day first-touch record whose
    // landing page is robots.txt, which is noise in exactly the acquisition data that starts being
    // worth reading now the sitemap is submitted. None of these four files is ever a human's landing
    // page, none is tenanted, and none is behind auth, so excluding them costs nothing the auth and
    // tenancy halves of this middleware were doing.
    //
    // ⚠️ Only the negative lookahead changed. Everything this matcher governs BESIDES attribution —
    // session refresh, the protected-path redirect, tenancy — still runs on every other path exactly
    // as before.
    //
    // `/api/status` (LIVE-1599) is the uptime and SLO index. It is force-static with s-maxage=3600 for
    // machine callers, and it was answering with a first-touch `Set-Cookie: fq_attr` whose landing page
    // was an API path: the same noise HYG-048 removed from the crawler files, on a response meant to be
    // cached and shared. It is never a human's landing page and reads no session.
    //
    // `/api/v1` is the APP CONTRACT (LIVE-715, ADR-1643) and is excluded for the same reason: none
    // of this middleware is for it. A native caller sends a bearer token and no cookie, so the
    // proxy's getClaims() would see nobody, write a first-touch record whose landing page is an API
    // path, and set the account and consent marker cookies on JSON responses an app never stores.
    // The route establishes its own caller (lib/contract/caller.ts); a web caller's cookie session
    // is read and refreshed there by the server client, which may write cookies in a route handler.
    //
    // `sw.js`, `offline.html` and `manifest.json` (HYG-162, ADR-1706) are the PWA files in public/.
    // The service worker fetches the first two on every page the worker is active on, so each was
    // about 1,400 proxy invocations a day on the preview deployments alone, every one of them a
    // billed middleware event that did a Supabase session read for a file no one is signed in to.
    // Same test as the crawler files: never a human's landing page, never tenanted, never behind auth.
    //
    // `feature-photo-hint.js` (SCAN-1265) is the async hint /features loads from <head> to start the linked
    // feature's photo early. A proxy pass would add a session read to the one request it exists to speed up,
    // and write a first-touch record whose landing page is a script.
    //
    // `/.well-known/*` (LIVE-714) are the app association files (app/.well-known/). Apple and Google
    // fetch them with no cookies and need a plain 200 with no hop, so a session refresh and a
    // first-touch cookie on them were pure noise.
    //
    // `mp4` and `webm` (LIVE-2521) sit beside the image extensions for the same reason the images do:
    // a file in public/ is never tenanted. On a custom domain the proxy rewrote a clip request into
    // the hosted site, which answered 404, so the aidentyack.com background loop never played.
    // `woff2` (LIVE-3395) for the same reason: the Meld site's own font files under public/sites/meld/fonts.
    '/((?!_next/static|_next/image|_site-theme-assets(?:/|$)|favicon.ico|api/v1(?:/|$)|api/status(?:/|$)|\\.well-known/|robots\\.txt$|sitemap\\.xml$|llms\\.txt$|llms-full\\.txt$|sw\\.js$|offline\\.html$|manifest\\.json$|feature-photo-hint\\.js$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|mp4|webm|woff2)$).*)',
    // A SPACE WEBSITE'S OWN CRAWLER FILES (PROG-E10 phase 4, LIVE-783). The entry above skips
    // robots.txt, sitemap.xml and llms.txt on every host, so a Space's domain would serve Frequency's. This arm
    // runs the proxy for exactly those two files on any host that is NOT one of Frequency's own, and
    // the proxy rewrites them to the site's /hosted/<host>/robots.txt|sitemap.xml. On Frequency's own
    // hosts nothing changes: the files still skip the proxy (HYG-048). The host regex is
    // APP_HOST_PATTERN in lib/sites/host.ts, repeated here because a matcher must be a literal. It
    // leaves one-label subdomains of frequencylocal.com out, so a Space's free website subdomain
    // (LIVE-782) gets its own crawler files too.
    {
      source: '/(robots\\.txt|sitemap\\.xml|llms\\.txt)',
      missing: [{ type: 'host', value: '(?:(?:www\\.|(?:[^.]+\\.){2,})?frequencylocal\\.com|(?:.+\\.)?vercel\\.app|localhost|[\\d.]+)' }],
    },
  ],
}
