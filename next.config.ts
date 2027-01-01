import type { NextConfig } from "next";
import { resolveDesign } from "./lib/theme/design";
import { envFlag } from "./lib/env/string";
import { withSentryConfig } from "@sentry/nextjs/config";

// An ENFORCED Content-Security-Policy (P8 hardening, ADR-170). Graduated from
// report-only after the report-only pass confirmed the real source set.
//
// What this blocks NOW: clickjacking (`frame-ancestors 'self'`), `<base>`-tag
// injection (`base-uri 'self'`), form hijacking (`form-action 'self'`), plugins
// (`object-src 'none'`), and data-exfiltration to any host outside the verified
// `connect-src` allowlist — plus `eval()` as an XSS vector (dropped in production;
// React/Next only need it in dev). `'wasm-unsafe-eval'` keeps the WASM rasterizer
// (resvg) and maplibre working.
//
// The one directive still permissive: `script-src` keeps `'unsafe-inline'`. Next's
// App Router emits inline RSC streaming scripts on every page, so dropping inline
// without nonces (which force every page dynamic — see ADR-170) or experimental SRI
// would break hydration site-wide. The full inline-script XSS mile is the tracked
// follow-up; everything around it is enforced today.
const isDev = process.env.NODE_ENV === 'development'
// The deploy's design follows the canonical resolver (ADR-1737). Two merged pages land on Frequency-only routes (/features, /vision), so
// their redirects split on it (lib/marketing/merged-routes.ts keeps the in-app links on the same split).
const FREQUENCY_DESIGN = resolveDesign(process.env.NEXT_PUBLIC_SITE_DESIGN) === 'frequency'
const csp = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'", // matches X-Frame-Options SAMEORIGIN (clickjacking)
  "form-action 'self'",
  // 'unsafe-inline' retained for Next's inline RSC scripts; 'unsafe-eval' is dev-only
  // (React debug); 'wasm-unsafe-eval' for the resvg WASM rasterizer + maplibre.
  // maps.googleapis.com + maps.gstatic.com: the Google Maps JS API loader and the chunks it
  // pulls in, used ONLY when NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY is set (ADR-901). With no
  // browsable key nothing from those hosts is ever requested — the maps run on MapLibre.
  // secure.nmi.com: NMI Collect.js (LIVE-4984), the health-line card fields on /orders/pay/<id>. The
  // script, its card-field iframes (frame-src) and its tokenize call (connect-src) are all this one host.
  // *.paypal.com, *.paypalobjects.com, *.venmo.com: the PayPal JS SDK (LIVE-4992), the PayPal and Venmo
  // buttons on /orders/pay/<id>. PayPal's own published CSP list (developer.paypal.com/sdk/js/csp) names
  // these three wildcards for script, style, frame and connect; the SDK picks its hosts at runtime.
  // js.stripe.com: Stripe.js, the ONLY script Stripe puts on our page — it appends its own further
  // chunks from that same host. The full Stripe audit sits below the Maps one.
  // vercel.live is listed TWICE on purpose, here and below. A CSP wildcard matches
  // sub-domains ONLY: `https://*.vercel.live` does not cover the apex, and the preview
  // toolbar serves its feedback bundle from `https://vercel.live/_next-live/...`. The
  // smoke suite caught this as a console error on every preview deployment.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ''} https://www.googletagmanager.com https://va.vercel-scripts.com https://vercel.live https://*.vercel.live https://maps.googleapis.com https://maps.gstatic.com https://js.stripe.com https://challenges.cloudflare.com https://secure.nmi.com https://*.paypal.com https://*.paypalobjects.com https://*.venmo.com`,
  // fonts.googleapis.com: the Maps JS API injects a Roboto stylesheet link at runtime.
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://*.paypal.com https://*.paypalobjects.com https://*.venmo.com",
  "img-src 'self' data: blob: https:",
  // fonts.gstatic.com serves the font files that stylesheet references.
  "font-src 'self' data: https://fonts.gstatic.com",
  // connect-src is the exfiltration gate — every runtime fetch/XHR/WS target is listed:
  // Supabase (REST + realtime), GA (incl. GA4's region-routed /g/collect endpoint), Vercel
  // live (preview toolbar), OpenFreeMap tiles (maplibre), Google Maps tiles/metadata (the
  // keyed path, ADR-901), Photon (address geocoding), ipapi (IP geo). Web vitals are
  // first-party (POST /api/vitals, ADR-922) — the old vitals.vercel-insights.com entry
  // was the stale allowlist ADR-922 said should go rather than grow a third collector.
  // Stripe: api.stripe.com is every XHR the on-page checkout makes from our origin;
  // merchant-ui-api.stripe.com is audited (with its caveat) in the Stripe block below.
  // LIVE-ADS-CSP-CONNECT-SRC (2026-11-10): once GA4 is linked to Google Ads the tag also calls
  // analytics.google.com, stats.g.doubleclick.net and www.google.com/g/collect (the production
  // audit logged 5 connect-src violations a page). Exactly those, no wildcard; the Ads import of the
  // GA4 sign_up key event needs no Ads pixel host. www.googletagmanager.com is added for the tag's own /td diagnostics call, which prod blocked in about 2 of 20 loads (2026-11-10). test/contract/csp-google-hosts.test.ts holds them.
  // Browser error envelopes use this exact configured organization ingest origin.
  // No Sentry wildcard: keep unrelated organizations outside the connection policy.
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.frequencylocal.com wss://api.frequencylocal.com https://www.google-analytics.com https://region1.google-analytics.com https://analytics.google.com https://stats.g.doubleclick.net https://www.google.com/g/collect https://www.googletagmanager.com https://vercel.live https://*.vercel.live https://tiles.openfreemap.org https://maps.googleapis.com https://maps.gstatic.com https://photon.komoot.io https://ipapi.co https://api.stripe.com https://merchant-ui-api.stripe.com https://o4512171150934016.ingest.us.sentry.io https://secure.nmi.com https://*.paypal.com https://*.paypalobjects.com https://*.venmo.com",
  // frame-src — the only hosts we may embed. Spotlight media embeds (lib/spotlight/embeds.ts)
  // reconstruct iframe srcs ONLY for these allowlisted players; keep the two lists in sync.
  // Bandcamp, Apple Music and Twitch (two player hosts: clips have their own) joined on
  // 2026-09-08 (PROG-SPOT, ADR-1279).
  // The two Stripe hosts are NOT media embeds and are not in that sync rule: js.stripe.com mounts
  // every Element, hooks.stripe.com carries the 3DS / redirect authentication frame (ADR-1369).
  // challenges.cloudflare.com (SEC-047): the invisible Turnstile bot check on the sign-in forms. Its
  // api.js is a script-src, and it runs the check inside its own iframe (frame-src). Nothing else.
  "frame-src 'self' https://vercel.live https://*.vercel.live https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://open.spotify.com https://w.soundcloud.com https://bandcamp.com https://embed.music.apple.com https://player.twitch.tv https://clips.twitch.tv https://js.stripe.com https://hooks.stripe.com https://challenges.cloudflare.com https://secure.nmi.com https://*.paypal.com https://*.paypalobjects.com https://*.venmo.com",
  "media-src 'self' blob: https:",
  "worker-src 'self' blob:",
  'report-uri /api/csp-report', // keep reporting even while enforcing — catch any miss
].join('; ')

// 🔴 THE GOOGLE MAPS HOST SET IS COMPLETE — audited host by host, NO directive change needed.
// Recorded here because "CSP must be blocking the tiles" is the most natural guess when a
// keyed map falls back to MapLibre, and it cost real time. The Maps JS API pulls
// bootstrap + main.js + util.js + map.js + onion.js + controls.js, all from
// maps.googleapis.com (`script-src` ✅); its raster and vector tile images are covered by
// `img-src … https:` ✅; its /maps/vt XHRs and its own /maps/api/mapsjs/gen_204?csp_test=true
// probe go to maps.googleapis.com (`connect-src` ✅); it injects a Roboto stylesheet from
// fonts.googleapis.com (`style-src` ✅) whose files come from fonts.gstatic.com
// (`font-src` ✅). It creates no iframe, so `frame-src` is not involved, and it calls neither
// `eval()` nor `new Function()`, so production's lack of `'unsafe-eval'` is fine.
//
// ⚠️ FOR THE ADR-170 NONCE FOLLOW-UP: a nonce-based script-src WILL break this loader. The
// Google bootstrap propagates the nonce itself by copying
// `document.querySelector('script[nonce]').nonce` onto the main.js tag it appends, so the
// nonce must be on our injected tag in lib/maps/google-loader.ts or the second script is
// blocked and the map dies with no rejection to fall back on.

// 🔴 THE STRIPE HOST SET IS SCOPED TO `ui_mode: 'custom'` — five hosts, audited one at a time.
// Phase 1 of the checkout program (ADR-1369). The CSP is ENFORCED and carried ZERO Stripe hosts, so
// every on-page payment surface was blocked before a line of it existed. Nothing loads Stripe in the
// browser yet: `stripe` in package.json is the SERVER SDK, which our own Node process calls and no
// browser directive governs, and `@stripe/stripe-js` is not a dependency. This opens the door the
// integration walks through, and it is scoped to the mode the owner chose — Checkout Sessions +
// Elements via `initCheckout` — not to every host Stripe has ever served.
//
//   • https://js.stripe.com — `script-src` AND `frame-src`. One tag on our page, which then appends
//     its own chunks from that SAME host and mounts every Element as an iframe from it. Both
//     directives or nothing: script-src alone loads the library and then blanks every field.
//   • https://hooks.stripe.com — `frame-src` only. The authentication frame: 3D Secure challenges
//     and the redirect-based methods. A card that sails through never requests it, which is exactly
//     why it belongs here BEFORE launch rather than after the first challenged payment.
//   • https://api.stripe.com — `connect-src`. Every XHR Stripe.js makes from our origin: the
//     Checkout Session reads behind `initCheckout`, the payment-method create, and confirm.
//   • https://merchant-ui-api.stripe.com — `connect-src`. ⚠️ THE ONE ENTRY THIS AUDIT COULD NOT
//     PROVE from Stripe's published CSP guidance, which names it for Connect embedded components
//     rather than for Elements. It is carried because custom mode's saved-payment-method
//     management reads it and it sits inside the SAME trust boundary as api.stripe.com — the host
//     that already sees the card. A connect-src host nothing ever contacts costs one line; if the
//     integration lands and this is never hit, DELETE it rather than leaving it as folklore.
//   • `img-src 'self' data: blob: https:` — NO CHANGE NEEDED, and this line is the audit rather
//     than an omission: the wallet marks and card-brand art Stripe serves from https://*.stripe.com
//     are already covered by the blanket `https:` source, so narrowing img-src later is what would
//     break Stripe, not widening it now.
//
// Directives Stripe does NOT touch — checked, not assumed:
//   • `style-src` / `font-src` — an Element styles and renders inside ITS OWN document, which is
//     js.stripe.com's origin under js.stripe.com's CSP, not ours. The positioning style Stripe.js
//     sets on our page is inline, which this policy already allows.
//   • `form-action 'self'` — Stripe.js navigates the top window by assignment for a redirect
//     method; the issuer's form POST happens inside the hooks.stripe.com document, under its policy.
//   • `worker-src 'self' blob:` — already open, and load-bearing: Stripe.js builds workers from
//     blobs, and a MISSING worker-src falls back to script-src, which is the single most reported
//     Stripe CSP failure. Do not tighten it to `'self'` without re-reading this line.
//   • `https://*.js.stripe.com` in script-src is a TRUSTED TYPES requirement. We do not set
//     `require-trusted-types-for`, so the apex host is the whole need. It joins that change, not this one.
//
// DELIBERATELY LEFT OUT: the telemetry and fraud beacons (q.stripe.com, r.stripe.com,
// errors.stripe.com, m.stripe.network / m.stripe.com). They are fail-soft — a blocked beacon costs
// a Radar signal and a console line, never a payment — and the rule here is to allowlist what has
// been audited, not what is plausible. `report-uri /api/csp-report` is the thing that notices: if
// one of them fires in production it arrives as a report naming the host AND the directive, and
// that report is the evidence to add it on. Do not pre-open them on the strength of a blog post.
//
// ⚠️ THE ADR-170 NONCE FOLLOW-UP applies here too: Stripe.js reads the nonce off the script tag that
// loaded it and propagates it to the frames and chunks it injects, so a nonce-based script-src needs
// the nonce ON our loader tag, exactly as the Maps note above requires.
//
// ⚠️ APPLE PAY NEEDS A FILE THIS REPO CANNOT WRITE — an OWNER action, not a code task, and a CSP
// change does not reach it. On-page wallets (Elements/custom, unlike hosted Checkout, which is
// registered for us) require payment method domain registration, and the association file must
// answer 200 from `/.well-known/apple-developer-merchantid-domain-association` on every domain that
// shows the button (frequencylocal.com AND www.frequencylocal.com). Its bytes come from the Stripe
// Dashboard per domain — Settings → Payment method domains → add the domain → download the file —
// so no agent can generate them, and a placeholder would register as present and fail at the first
// tap. `/.well-known/` therefore serves only the app association files (app/.well-known/, LIVE-714),
// on purpose: the gap is recorded, not papered over. ADR-1369 carries the owner's steps. The PATH
// itself is proven: proxy.ts's matcher excludes /.well-known (LIVE-714) and nothing redirects it,
// and Apple's check needs a plain 200 with no hop. A file dropped in public/.well-known/ is served
// the same way.

// Baseline security headers applied to every route. X-Frame-Options is SAMEORIGIN (not
// DENY) so the Puck editor's same-origin preview iframe keeps working while cross-origin
// clickjacking is still blocked. CSP is now ENFORCED (graduated from report-only).
// Permissions-Policy is NOT in this list: it differs by route, see below.
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'Content-Security-Policy', value: csp },
]

// PERMISSIONS-POLICY, per route (LIVE-713, ADR-1641).
//
// The camera is refused everywhere (`camera=()`) EXCEPT on the routes that call getUserMedia,
// which get `camera=(self)`: this origin only, so an embedded YouTube, Stripe or Spotify frame
// still cannot ask. Today that is ONE route, /scan, the in-app QR scanner (ADR-235,
// components/scan/scanner.tsx: door check-in, Ghost Node and partner plaque capture). Until
// LIVE-713 the site-wide `camera=()` refused that call, so the scanner opened on its denied card
// in every browser that enforces the header (Chrome on Android first).
//
// Not camera users, checked: `<input capture="environment">` (composer, poster and card
// capture) goes through the OS picker, which this policy does not govern, and the poster QR
// decode (lib/events/qr-scan.ts) reads a still image with BarcodeDetector, no stream.
// Microphone: nothing records audio (the audio code only plays), so it stays `()` everywhere.
// Geolocation: `(self)` everywhere, unchanged. Maps, Near me, node claim, live location and the
// timezone card all ask, on many routes, so it is not a per-route feature.
//
// EXACTLY ONE rule sets this key on any path. The default rule EXCLUDES the camera routes by a
// lookahead instead of relying on "the last matching header wins": Next's server does let the
// later rule win, but that is one platform's merge order, and a path matched by both rules is
// exactly where a proxy can emit two Permissions-Policy lines. The browser joins those into one
// dictionary where the later `camera` key wins, so the answer would hang on emit order. The
// LIVE-713 verify probe asserts one rule per path.
//
// A POLICY BELONGS TO THE DOCUMENT, not the route. Next's <Link> is a soft navigation, so a
// member who taps "scan their code" on /partners arrives at /scan inside the /partners document,
// still under `camera=()`. The scanner handles that itself: when the document it mounts in
// refuses the camera, it re-loads /scan as its own document, once (lib/scan/camera-policy.ts,
// called from components/scan/scanner.tsx). Any new getUserMedia route joins CAMERA_ROUTES AND
// makes the same check. LIVE-4170 added the host's door scanner (/scan/door/<event slug>), which reads
// ticket QRs at the event door; CAMERA_ROUTE_PATTERNS is the same list as regex for the lookahead.
const CAMERA_ROUTES = ['/scan', '/scan/door/:slug'] as const
const CAMERA_ROUTE_PATTERNS = ['scan', 'scan/door/[^/]+'] as const
const PERMISSIONS_POLICY_DEFAULT = 'camera=(), microphone=(), geolocation=(self)'
const PERMISSIONS_POLICY_CAMERA = 'camera=(self), microphone=(), geolocation=(self)'
// `/:path((?!scan/?$).*)`: every path but the camera routes (a trailing slash included, and the
// match is case-insensitive like the router's). The inner group may open with `(?!`; the outer
// one may not start with `?`, which is path-to-regexp's rule, not ours.
// SCAN-1213: every extension under public/themes, public/sites and public/create-a-space today,
// the aidentyack.com background clips (mp4, webm) and the Meld fonts (woff2, LIVE-3395) included. A new format (avif) goes uncached
// until it is added here, which is the safe way to be wrong.
const STATIC_ART_EXT = 'jpg|jpeg|png|svg|webp|mp4|webm|woff2'
const notCameraRoute =`/:path((?!(?:${CAMERA_ROUTE_PATTERNS.join('|')})/?$).*)`

// Exactly the five faces the active Stage loader opens. Named paths avoid tracing unrelated fonts
// into every share-card function; the retired Nunito loader's Black/Liberation faces are no longer used.
const OG_CARD_FONTS = [
  './public/fonts/Nunito-Bold.ttf',
  './public/fonts/stage/Unbounded-Bold.ttf',
  './public/fonts/stage/HankenGrotesk-Medium.ttf',
  './public/fonts/stage/HankenGrotesk-Bold.ttf',
  './public/fonts/stage/InstrumentSerif-Italic.ttf',
]

// The root-card generator uses these same Stage faces and the Nunito Bold glyph fallback.
// Keep its explicit list so the root route's trace can be audited independently.
const ROOT_CARD_FONTS = [
  './public/fonts/Nunito-Bold.ttf',
  './public/fonts/stage/Unbounded-Bold.ttf',
  './public/fonts/stage/HankenGrotesk-Medium.ttf',
  './public/fonts/stage/HankenGrotesk-Bold.ttf',
  './public/fonts/stage/InstrumentSerif-Italic.ttf',
]

/** Development against a database on this machine. Production and Vercel previews are never "development". */
const LOCAL_DATABASE =
  process.env.NODE_ENV === "development" &&
  /^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");

const nextConfig: NextConfig = {
  // The local sample shares one member page. Retain the current app and recent
  // destinations without keeping an hour of large page bundles in memory.
  ...(isDev && process.env.NEXT_PUBLIC_SUPABASE_URL === 'http://localhost:3000/__sample'
    ? { onDemandEntries: { maxInactiveAge: 2 * 60 * 1000, pagesBufferLength: 3 }, devIndicators: false as const }
    : {}),
  // SEC-025: no `x-powered-by: Next.js` on dynamic responses. It names the framework to every
  // scanner and buys nothing; the static and ISR responses never carried it.
  poweredByHeader: false,
  // TYPECHECKING IS CI'S JOB, NOT THE BUILD'S (2026-07-28). `next build` ran a FULL
  // TypeScript pass on top of the compile, and as the repo grew that second pass began
  // exhausting the Vercel build container: the worker took a SIGKILL with an OOM event
  // reported, so a green PR failed to reach production. The pass is redundant, not
  // load-bearing: .github/workflows/ci.yml runs `pnpm exec tsc --noEmit` as a REQUIRED
  // check on every PR, and main only ever receives merged PRs, so a type error still
  // cannot land. Turning it off here removes the duplicate work, not the safety net.
  // If the typecheck ever stops gating CI, this MUST come back.
  typescript: { ignoreBuildErrors: true },
  // Server Action request bodies default to 1MB, which silently rejects image uploads
  // before they reach the action — our cover uploaders accept up to 8MB
  // (e.g. uploadCircleCover). Raise the limit so the framework lets those
  // through and the action's own size check is the real gate.
  experimental: {
    serverActions: { bodySizeLimit: '10mb' },
    // Client router cache TTLs (docs: 05-config/01-next-config-js/staleTimes.md).
    // Default is { dynamic: 0 } — every back/forward or repeat visit refetches the
    // full RSC payload, re-running the (main) layout's fetch wave. 30s lets the
    // router reuse a just-visited dynamic segment; static keeps the 5-min default.
    staleTimes: { dynamic: 30, static: 300 },
    // NO TURBOPACK BUILD CACHE (HYG-171, ADR-1721). With the build cache on, Turbopack runs with
    // dependency tracking (next/dist/build/turbopack-build/impl.js: `dependencyTracking:
    // persistentCaching || ...`) and holds the whole invalidation graph in memory, and the compile
    // peaked at about 7.8 GB on the 8 GB Standard build machine. Off, a build is a one-shot compile
    // with no graph to keep. The cost is a cold compile on every build; ADR-1656 rejected this for
    // cache size, and memory now outranks it. scripts/check-build-memory.mjs gates the result.
    turbopackFileSystemCacheForBuild: false,
    // ONE PAGE-DATA WORKER (HYG-231). Measured on Vercel 2026-11-14 with the HYG-224 sampler: the
    // `next-build` compile process climbs to about 6.8 GB and is still holding about 6 GB when
    // 'Collecting page data using 3 workers' forks, each worker adding about 330 MB. The container
    // read 7.93 GB of 8 GB and the build was OOM-killed at that fork, on previews and production.
    // One worker is about 660 MB less at the exact moment the container is fullest; static
    // generation takes longer, which costs minutes, not money.
    cpus: 1,
    // NO SERVER SOURCE MAPS (HYG-241 step 2). Turbopack writes a .map beside every server chunk in a
    // production build unless this is false (the compiled binary reads `serverSourceMaps`), and the
    // compile peaks at the end, while it emits: 7774 MB of 8192 on 2026-11-16 (a85978d5), with
    // next-build at 6395 MB. Browser maps are already off (HYG-232). The cost: server stack traces in
    // the Vercel logs point at built chunks, not source files. Measured on the preview build of this
    // change before it merged; the reading is on the HYG-241 row.
    serverSourceMaps: false,
  },
  // PERF-057. Report-only imports need the shared @sentry/core functions, not
  // the SDK installer in every function trace. Keep the installer and all Next
  // instrumentation hooks, edge and browser code on the complete SDK.
  turbopack: {
    rules: {
      '*.{ts,tsx}': {
        condition: {
          all: [
            'production', 'node',
            { path: /^(app|components|lib)\// },
            { content: /@sentry\/nextjs/ },
          ],
        },
        loaders: ['./scripts/loaders/sentry-reporting.cjs'],
      },
    },
  },
  // Keep the wasm rasterizer (styled QR PNG export, lib/qr/raster.ts) external so the
  // bundler doesn't try to bundle its .wasm — it's loaded from node_modules at runtime.
  // `sharp` is a NATIVE binary: it re-encodes every OG card from Satori's lossless PNG to a
  // ~12x smaller JPEG (lib/og/deliver.ts). It must stay external or the bundler tries to trace a
  // platform-specific .node file into the serverless output.
  //
  // The Sentry server SDK ships ONCE, external (HYG-245). Before this, Turbopack bundled @sentry/core,
  // @sentry/conventions and @opentelemetry/api into two shared server chunks (about 1.1 GB of the deploy
  // across 455 and 381 functions) while @sentry/node's own copy of the same files was traced external
  // beside them, so every function carried Sentry twice. Next only externalises a package whose bare name
  // resolves from the project root, which under pnpm only @sentry/nextjs did; the four are now direct
  // dependencies pinned to the versions @sentry/nextjs 11.10 already installs (same .pnpm copies, no
  // version change), so the bundled and the external code are one module instance.
  serverExternalPackages: [
    '@resvg/resvg-wasm',
    'pdf-parse',
    'mammoth',
    'sharp',
    '@sentry/core',
    '@sentry/node',
    '@sentry/conventions',
    '@opentelemetry/api',
  ],
  // The help center is plain Markdown under content/help/**, read from disk at
  // RUNTIME by (a) the "Ask Vera" reindex — nightly cron + admin "Build index" —
  // and (b) the support launcher's search index in the (main) layout. Next's
  // tracer can't follow those dynamic fs reads, so without an explicit include the
  // files are absent from the serverless bundle: every read returns [], the
  // help_chunks index builds empty, and "Ask Vera" can only ever deflect. The
  // content is small, but it is NOT free: on '/**' it was 293 KB copied into every one of ~640
  // functions, about 185 MB of the deploy (HYG-245). The (main) layout was the reason for '/**' (it
  // built Vera's search index from disk on every member request); that index is now a static file
  // (app/api/help/search-index), so the include is keyed on the routes that still read the Markdown
  // at runtime. Route keys are SUBSTRING tests (see the share-card note below), so '/help' covers
  // the help center and the index route, '/support' covers /support, /support/[id] and
  // /admin/support/[id], and '/llms' covers llms.txt and llms-full.txt. A route that starts reading
  // content/help (lib/help/content-core.ts) needs a key here, or its reads return [] on Vercel.
  // See docs/SUPPORT-SYSTEM.md.
  outputFileTracingIncludes: {
    '/api/cron/embed-help': ['./content/help/**/*'],
    '/api/cron/indexnow': ['./content/help/**/*'],
    '/admin/vera-ai': ['./content/help/**/*'],
    '/admin/content/training': ['./content/help/**/*'],
    '/help': ['./content/help/**/*'],
    '/support': ['./content/help/**/*'],
    '/feed': ['./content/help/**/*'],
    '/llms': ['./content/help/**/*'],
    '/sitemap': ['./content/help/**/*'],
    // The share-card fonts, on the routes that rasterise. Belt-and-braces, not the delivery
    // mechanism: load-nunito's reads are literal-pathed, so the tracer already resolves each face
    // into every function that reaches the module. These keys re-state them because an OG card that
    // cannot load a font does not degrade politely — Satori throws on an empty `fonts` array — and
    // `deliverCard` is fail-safe, so the damage would show up as broken previews in someone else's
    // mail client rather than as a red build (DEPLOY-SAFETY rule 6).
    //
    // 🔴 THESE USED TO SIT ON '/**' — 650KB of faces × 482 functions, for the 10 image routes that
    // draw with them. Narrowing here, plus the literal-pathed reads in load-nunito, takes the fonts
    // from 333MB of per-function output to 49MB. Measured against the real .next trace, not estimated.
    //
    // Route keys match with picomatch in `contains` mode (next/dist/build/collect-build-traces.js),
    // against a route string that KEEPS its `app/` prefix — normalizeAppPath only strips groups and a
    // trailing /page|/route. So '/opengraph-image' is a SUBSTRING test, and that is what makes it
    // safe: it catches '/app/opengraph-image-12g5h9' (the help group's card, whose suffix is a build
    // hash nobody can hardcode), '/app/spaces/[slug]/opengraph-image-tt3pwa', and
    // '/app/events/claim/[token]/opengraph-image' alike. Deliberately coarse — it also reaches the
    // seven discover/spotlight cards, which draw with no custom face, for ~4.7MB. Under-matching
    // breaks a card silently; over-matching costs bytes the budget gate prints.
    //
    // ⚠️ The help content above must stay on its own keys. A duplicate key is a TS error and,
    // worse, the later one silently wins — which would drop the help content and leave "Ask Vera"
    // deflecting every question, the exact failure its own comment warns about.
    '/opengraph-image': OG_CARD_FONTS,
    '/twitter-image': OG_CARD_FONTS,
    // The root card's generator (ADR-1002) is a plain route handler, so neither key above reaches it.
    '/dev/og-root-card': ROOT_CARD_FONTS,
    // The resvg WASM rasterizer (lib/qr/raster.ts) reads index_bg.wasm from node_modules at
    // RUNTIME via fs (the package is in serverExternalPackages, so it is never bundled). Next's
    // tracer follows the JS entry but NOT that derived `readFile` path, so without an explicit
    // include the .wasm is absent from the serverless bundle on Vercel — initWasm throws and every
    // styled PNG export silently degrades to a plain code. Bundle it into the QR download route.
    // The entry-point flyer route that used to share this include is gone (LIVE-216).
    '/api/qr': ['./node_modules/@resvg/resvg-wasm/index_bg.wasm'],

  },
  // 877MB of meditation audio that NO server code ever opens (ADR-1003 follow-up).
  //
  // Three OG modules read `join(process.cwd(), 'public', <variable>)` — the spaces and events share
  // cards and lib/og/claim-card.tsx. Next's tracer cannot resolve a path built inside a function, so
  // it falls back to globbing `public/` wholesale, and the whole folder lands in the 62 functions
  // under those segments: 877MB of `public/tracks`, 686MB of `public/images`, ~1.6GB in total.
  //
  // The mp3s are the safe half to cut, and the reason is checkable rather than a judgement call:
  // their ONLY reference anywhere is `lib/on-air.ts:338-340`, which emits the URL STRINGS
  // ('/tracks/forest.mp3') for the browser's audio player to fetch over HTTP. Nothing server-side
  // opens them, so a function that cannot see them behaves identically.
  //
  // ⚠️ EXCLUDES BEAT INCLUDES, and Next matches these route keys with picomatch in `contains` mode
  // (next/dist/build/collect-build-traces.js), so `'/**'` is every route and a negation would match
  // everything too. Only ever list something here that NO route may read from disk.
  //
  // The rest of that 1.6GB needs the tracer to stop globbing at source — turning the three variable
  // reads into literal-pathed ones — which is a code change, not a config line. Tracked in ADR-1003.
  //
  // ── The HEIC decoder (ADR-1002 follow-up, docs/DEPLOY-SAFETY.md rule 2) ──────────────────────
  //
  // `heic2any` is libheif compiled to wasm. It converts an iPhone photo to JPEG IN THE BROWSER,
  // before the upload starts, and it is physically incapable of running anywhere else: it needs the
  // File the person just picked. It was nonetheless in 381 serverless functions, measured at
  // 1.29MB x 381 = 491MB — the fourth-largest line in the build.
  //
  // WHY, and why no source-level fix reaches it. lib/library/image-shrink.ts is imported by two
  // dozen uploaders spread across the app; Next server-renders every one of those client
  // components; and @vercel/nft reads the `import('heic2any')` specifier out of the emitted SSR
  // chunk whether or not that branch can execute there. The tricks that look like fixes are not:
  // `turbopackIgnore` changes nothing (nft reads the specifier anyway) and a computed specifier
  // only breaks the bundle, because Turbopack resolves dynamic imports at build time. The
  // MAP pattern (`next/dynamic({ ssr:false })`, which really does keep maplibre out of the server
  // trace) needs a component; this is a plain async function called from an upload handler.
  //
  // So the boundary is a module — lib/library/heic-decode.ts, the one place allowed to name
  // heic2any — and the trace is corrected here. Safe for the same reason `public/tracks/**` is: no
  // server code path can reach it, so a function that cannot see the chunk behaves identically.
  //
  // ⚠️ KEYED ON THE CHUNK NAME, and deliberately narrow: `*heic2any*` matches only chunks Turbopack
  // named after that package, never a shared one. Excludes are applied with picomatch over the
  // already-collected trace (next/dist/build/collect-build-traces.js), NOT by globbing the disk, so
  // this cannot repeat the Rust panic a broad `@img/**/*` glob caused — but keep it narrow anyway.
  //
  // ⚠️ AN EXCLUDE THAT STOPS MATCHING IS SILENT (rule 6). If Turbopack ever renames the chunk, this
  // line quietly does nothing and 491MB comes back with a green board. `scripts/build-fanout.test.ts`
  // is the thing that notices: it fails when any traced file matches /heic2any/i.
  outputFileTracingExcludes: {
    '/**': ['./public/tracks/**', './.next/server/chunks/**/*heic2any*'],
    // ── sharp, on every PAGE function (ADR-1975, HYG-245) ─────────────────────────────────────
    //
    // A page that shares a segment with a per-entity `opengraph-image.tsx` (a Space, an event, a
    // help article, the discover detail pages) inherits the card module into its metadata module,
    // so the tracer followed `import('sharp')` and put libvips-cpp.so (17.8 MB) into 23 page
    // functions that only ever read the card's `alt`/`size`/`contentType`: about 410 MB.
    //
    // Safe by construction: lib/og/deliver.ts is the ONLY module that imports sharp, it does so
    // lazily inside `deliverCard`, and only the card ROUTE handlers call `deliverCard`. A page
    // never rasterises, so a page that cannot see sharp never tries to load it.
    //
    // ⚠️ THIS BUILD USES TURBOPACK, AND TURBOPACK DOES NOT USE THE PICOMATCH RULES DESCRIBED ABOVE.
    // collect-build-traces.js is skipped for Turbopack builds; next-api/src/nft.rs applies these
    // keys instead, with Turbopack's own glob (contains mode, no `!` negation, no extglob) against
    // the route `/app` + the entry's ORIGINAL name: groups kept, `/page` or `/route` kept, e.g.
    // `/app/(public)/spaces/[slug]/page` and `/app/(public)/spaces/[slug]/opengraph-image-tt3pwa/route`.
    // So `/app/**/page` reaches every page and no card route (cards are all `/route`). The exclude
    // then prunes the module graph at sharp, so @img and libvips below it go too.
    //
    // ⚠️ A PAGE THAT NEEDS sharp gets it stripped here, and fails soft. Rasterise from a route
    // handler through `deliverCard`. `check:og-trace` fails the build if a card route ever loses
    // sharp (DEPLOY-SAFETY rule 6), and reports how many pages still carry it.
    // The root card's generator is development only (it 404s in production), so its function never
    // rasterises and does not need the 18 MB library either.
    '/app/dev/og-root-card/route': [
      './node_modules/sharp/**',
      './node_modules/@img/**',
      './node_modules/**/node_modules/sharp/**',
      './node_modules/**/node_modules/@img/**',
    ],
    '/app/**/page': [
      './node_modules/sharp/**',
      './node_modules/@img/**',
      './node_modules/**/node_modules/sharp/**',
      './node_modules/**/node_modules/@img/**',
    ],
  },
  // With the optimizer off there is no /_next/image route, and every photo a stylesheet asks it for was a 404 and
  // a blank band. Answer with the file itself.
  async rewrites() {
    return LOCAL_DATABASE
      ? {
          beforeFiles: [
            { source: "/_next/image", has: [{ type: "query", key: "url", value: "/(?<file>[^:]+)" }], destination: "/:file*" },
          ],
          afterFiles: [],
          fallback: [],
        }
      : [];
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // SCAN-1121: brand art, fonts, icons and static images are replaced by renaming, never in
      // place, so repeat views can skip revalidation. A week plus stale-while-revalidate keeps a
      // same-name swap from sticking for long.
      ...['/brand/:path*', '/fonts/:path*', '/icons/:path*', '/images/:path*'].map((source) => ({
        source,
        headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' }],
      })),
      // SCAN-1213: the same week for the theme, site and wizard art, which is replaced by renaming
      // too. Two differences from the list above, both deliberate.
      //
      // 1. /themes, /sites and /create-a-space are also PAGE routes (/themes/nocturne,
      //    /sites/[slug], /create-a-space). A bare `/themes/:path*` would hand a week of browser
      //    cache to HTML, so these three match on an image extension only. /themes-index and
      //    /screenshots have no page under them and take the plain form.
      // 2. /maplibre is NOT here. Its two files are copied unhashed from node_modules on every
      //    build (scripts/copy-maplibre-worker.mjs) and change IN PLACE when maplibre-gl is bumped.
      //    A cached worker beside a new library is the version skew that script exists to prevent.
      ...[
        `/themes/:asset(.+\\.(?:${STATIC_ART_EXT}))`,
        `/sites/:asset(.+\\.(?:${STATIC_ART_EXT}))`,
        `/create-a-space/:asset(.+\\.(?:${STATIC_ART_EXT}))`,
        '/themes-index/:path*',
        '/screenshots/:path*',
      ].map((source) => ({
        source,
        headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' }],
      })),
      // /build/governance/coo's PDF states the working valuation and buy-in terms; like its page it is
      // link-only (owner 2026-12-13), and a PDF cannot carry a robots meta tag, so it takes the header.
      { source: '/downloads/frequency-coo-role-and-requirements.pdf', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }] },
      { source: '/downloads/frequency-coo-job-description.pdf', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }] },
      { source: '/_site-theme-assets/:file([a-f0-9]{24}\\.css)', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      { source: notCameraRoute, headers: [{ key: 'Permissions-Policy', value: PERMISSIONS_POLICY_DEFAULT }] },
      ...CAMERA_ROUTES.map((source) => ({
        source,
        headers: [{ key: 'Permissions-Policy', value: PERMISSIONS_POLICY_CAMERA }],
      })),
    ]
  },
  // Admin reorg Phase 3: the CRM + Marketing operator surfaces moved INTO the admin
  // address space, and the old /growth launchpad collapsed into the /admin/growth
  // dashboard. These redirects catch bookmarks and any lingering reference. Temporary
  // (permanent: false) so the mapping can still evolve without a cached 308 locking it.
  async redirects() {
    return [
      // Root Open Graph metadata uses the static `.jpg` file; keep the old extensionless URL alive for crawlers.
      // ONLY on Frequency's own host (LIVE-3878): a member website on its subdomain or its own domain serves its
      // own designed card at this same path (app/hosted/[host]/opengraph-image, through the proxy), and a redirect
      // here runs before the proxy, so an unscoped one handed every website's link preview the Frequency card.
      { source: '/opengraph-image', has: [{ type: 'host', value: '(?:www\\.)?frequencylocal\\.com' }], destination: '/opengraph-image.jpg', permanent: true },
      { source: '/crm', destination: '/admin/growth?tab=crm', permanent: false },
      { source: '/crm/:path*', destination: '/admin/crm/:path*', permanent: false },
      { source: '/marketing', destination: '/admin/growth?tab=marketing', permanent: false },
      { source: '/marketing/:path*', destination: '/admin/marketing/:path*', permanent: false },
      { source: '/growth', destination: '/admin/growth', permanent: false },
      // The Midnight theme is Nocturne (2026-10-27). Its id and saved values stay `midnight`; only the address moved.
      { source: '/themes/midnight', destination: '/themes/nocturne', permanent: true },
      { source: '/themes/midnight/demo', destination: '/themes/nocturne/demo', permanent: true },
      // The Network Theme Kit's address is /themes/network.
      { source: '/themes/network-kit', destination: '/themes/network', permanent: true },
      // The Temple Theme Kit's address is /themes/temple.
      { source: '/themes/temple-kit', destination: '/themes/temple', permanent: true },
      // "Default doesn't exist; New World is the default" (owner, 2026-11-03). The old `frequency` id stays in code so
      // sites that saved it render unchanged; its sales page is retired.
      { source: '/themes/frequency', destination: '/themes/new-world', permanent: true },
      // The Quest help category was renamed from the-game -> the-quest (naming canon:
      // the year-round game is "The Quest"). Redirect old help links + bookmarks.
      { source: '/help/the-game', destination: '/help/the-quest', permanent: false },
      { source: '/help/the-game/:path*', destination: '/help/the-quest/:path*', permanent: false },
      // The Dispatches help article was the LAST member-visible URL still carrying the retired
      // noun (SCAN-204). Its body has said "Dispatches" since the rename; only the slug lagged,
      // and ADR-1020's own reasoning for /broadcast -> /nearby ("a URL is not internal") applies
      // here unchanged, so content/help/sharing/broadcasts.md is now dispatches.md.
      //
      // Permanent (308), same as /broadcast: the noun is retired, not under review, so the new
      // slug is final — and the old URL is genuinely in the wild. It is linked from support
      // replies, and a production sweep for the /broadcast rename found a `help_chunks` row
      // holding this exact path as text (noted in lib/layout/editable-content.ts, where it was
      // correctly ruled a false positive for THAT rename — it is a true positive for this one).
      // Rows and sent mail cannot be rewritten; the 308 is what keeps them landing.
      //
      // Shadows nothing: the source file is renamed, so /help/sharing/broadcasts no longer
      // resolves through the filesystem router at all.
      {
        source: '/help/sharing/broadcasts',
        destination: '/help/sharing/dispatches',
        permanent: true,
      },
      // A Space's CRM is Community Resonance (docs/NAMING.md, CRM / messaging surfaces), so its
      // help article left the `space-crm` slug (LIVE-915). Permanent (308) on the Dispatches
      // pattern above: the old URL was linked from two articles and may sit in support replies
      // and `help_chunks` text. Shadows nothing: the source file is renamed.
      {
        source: '/help/spaces/space-crm',
        destination: '/help/spaces/community-resonance',
        permanent: true,
      },
      // A public practice was submitted to Search Console (2026-09-05) under the slug
      // `untitled-practice-2` while its title had said "Daily Hypnosis" since July (LIVE-188).
      // The slug was renamed in the database on 2026-09-06; this rule keeps the submitted URL
      // resolving. Permanent (308) so the crawl signal transfers rather than splitting.
      //
      // 🔴 THE CAUSE IS NOT THIS ROW, and it is worth reading before the next one appears:
      // `uniquePracticeSlug` is called at CREATE (lib/practices.ts:1361) and FORK (:1778) and
      // NOWHERE ELSE — `updatePractice` never re-mints a slug. So every practice created before
      // it was named keeps `untitled-practice-N` as its public URL for good, however well it is
      // titled afterwards. One row is a rename; the general fix is a re-mint on the first title
      // set while a practice is still private, which is filed rather than swept in here.
      {
        source: '/discover/practices/untitled-practice-2',
        destination: '/discover/practices/daily-hypnosis',
        permanent: true,
      },
      // The pricing "five doors" (ADR-590/591). Only genuinely RETIRED persona slugs belong here.
      //
      // These rules used to assume a short-slug rename (coaches / hosts / communities) that the funnel
      // registry never adopted: lib/marketing/funnel-config.ts still keys the doors on the LONG slugs,
      // and PERSONA_LOADOUTS + the sitemap both point at those. So three rules were shadowing live
      // pages — /for/coaches-and-healers redirected to /for/coaches, which is not a registry slug and
      // 404s under `dynamicParams = false`, and /for/event-hosts + /for/community-builders bounced
      // back to the very page their card was clicked from. Three of the five doors on /pricing were
      // dead, and all three are advertised in the sitemap. A redirect must never shadow a real route:
      // the guard in lib/marketing/funnel-redirects.test.ts now fails if one does.
      // ADR-1863: the launch has six doors. The two retired ones land on the closest survivor.
      { source: '/for/community-builders', destination: '/for/venues', permanent: true },
      { source: '/for/teachers', destination: '/for/studios', permanent: true },
      { source: '/for/event-spaces', destination: '/pricing', permanent: false },
      { source: '/for/service-businesses', destination: '/pricing', permanent: false },
      { source: '/for/product-businesses', destination: '/pricing', permanent: false },
      // LIVE-2093 (menu overhaul, owner ruling 2026-11-03): thirteen doors cut to nine. Each retired door lands
      // on the survivor that sells the same Space Mode; Search Console showed no impressions on any of the four.
      { source: '/for/creators', destination: '/for/coaches-and-healers', permanent: true },
      { source: '/for/wellness-and-retreats', destination: '/for/studios', permanent: true },
      { source: '/for/markets-and-festivals', destination: '/for/event-hosts', permanent: true },
      { source: '/for/schools-and-programs', destination: '/for/clubs-and-groups', permanent: true },
      // LIVE-2381: FlowWeb's reply drafts link to six short niche doors (/for/teacher and five more) that the
      // registry never served, so each was a 404. Each lands on the closest live door, query tags kept.
      // Temporary, so the short slugs stay free for real doors later.
      { source: '/for/teacher', destination: '/for/coaches-and-healers', permanent: false },
      { source: '/for/studio', destination: '/for/studios', permanent: false },
      { source: '/for/venue', destination: '/for/venues', permanent: false },
      { source: '/for/music', destination: '/for/event-hosts', permanent: false },
      { source: '/for/gathering', destination: '/for/clubs-and-groups', permanent: false },
      { source: '/for/maker', destination: '/for/local-businesses', permanent: false },
      // /calm-down-fast MERGED into /mindless (LIVE-2093): the guide's promise was five quiet minutes, and the
      // timer is that promise kept. The member help twin is self-canonical now.
      { source: '/calm-down-fast', destination: '/mindless', permanent: true },
      // LAUNCH REWORK (Phase 3): the five /go campaign doors are retired. Live ads and printed links still point
      // at them, so each one 308s to the closest survivor; query strings (utm_*) ride through untouched.
      { source: '/go/calm-down-fast', destination: '/mindless', permanent: true },
      { source: '/go/find-your-people', destination: '/events', permanent: true },
      { source: '/go/host-one-circle', destination: '/launch-your-business', permanent: true },
      { source: '/go/bring-your-practice', destination: '/launch-your-business', permanent: true },
      { source: '/go/run-it-together', destination: '/launch-your-business', permanent: true },
      { source: '/go/:path*', destination: '/launch-your-business', permanent: true },
      // The Vera page drafter at /spaces/launch is retired: the wizard is the one builder.
      { source: '/spaces/launch', destination: '/launch-your-business', permanent: true },
      // Entry points are a section of Your codes (LIVE-3681, feature consolidation Wave A): one personal
      // screen for every code a member shares. Saved links, sign-in bounces and old emails land on it.
      { source: '/entry-points', destination: '/codes#entry-points', permanent: true },
      // The /free-spotlight landing is retired (same job as the Create a Space wizard); its link still works.
      // Founder-pricing retirement: the founders marketing funnel is gone and the beta
      // price framing is "Opening Beta" on /pricing. Permanent — the routes are deleted
      // for good, so inbound links + old emails should transfer straight to /pricing.
      { source: '/founders', destination: '/pricing', permanent: true },
      { source: '/founders/offer', destination: '/pricing', permanent: true },
      { source: '/founders/business', destination: '/pricing', permanent: true },
      // Housing namespace move (ADR-596 cleanup): the last member-facing /marketplace/* URL
      // moved to /housing. Permanent (308) so old indexed URLs, bookmarks, and saved links
      // transfer their signals to the new canonical home. :path* also matches zero segments,
      // but keep the bare rule explicit so the pair reads like the other retired routes.
      { source: '/marketplace/housing', destination: '/housing', permanent: true },
      { source: '/marketplace/housing/:path*', destination: '/housing/:path*', permanent: true },
      // Events namespace merge (ADR-866, closing ADR-862's flagged follow-up): the commerce
      // hub's Events tab was a literal twin of /events (same data, same surface, canonical
      // already pointed here), so the duplicate route is retired and everything lands on the
      // one events home. Permanent (308), same shape as the housing pair above.
      { source: '/marketplace/events', destination: '/events', permanent: true },
      { source: '/marketplace/events/:path*', destination: '/events/:path*', permanent: true },
      // The /discover/events/<slug> twin (SCAN-672): a second prerendered copy of /events/<slug>,
      // with its own loading file and OG image route per event, that already canonicalised to the
      // member page and that nothing linked to but itself. Retired; every event now builds once.
      // Permanent (308) so any crawl signal the twin collected transfers. ONE segment only: it must
      // not shadow the live /discover/events/in/<city>/<category> hubs or
      // /discover/events/organizer/<handle>, and lib/marketing/redirect-shadow.test.ts proves it.
      { source: '/discover/events/:slug', destination: '/events/:slug', permanent: true },
      // /broadcast -> /nearby (ADR-1020). "Broadcast" was retired from member copy long ago
      // (NAMING.md §Dispatch) and the route was its last member-reachable survivor. The visible
      // label did not change: it was, and stays, "Around You".
      //
      // Permanent (308) is REQUIRED here, not cosmetic. Three classes of link already point at
      // the old URL and cannot be rewritten: notification emails that have already been sent,
      // member bookmarks, and one live operator menu_items row. The 308 also preserves the
      // request method, which a 301 would not. Query strings ride through automatically, so the
      // compose deep link (/broadcast?compose=true&scope=<id>) lands correctly too.
      //
      // The :path* pair covers the [id] Dispatch detail page. It also matches zero segments, but
      // the bare rule stays explicit to read like the retired routes above.
      { source: '/broadcast', destination: '/nearby', permanent: true },
      { source: '/broadcast/:path*', destination: '/nearby/:path*', permanent: true },
      // LIVE-242 / ADR-1439: Hubs and Nexuses fold into Space. A Hub or Nexus is a Space
      // that contains other Spaces. Member URLs were never a nav noun; production held 3 hubs
      // and 2 nexuses, all forming, none with Circles. Permanent (308): printed QR codes,
      // help links, and bookmarks cannot be rewritten. The minted Space keeps the same slug
      // (migration 20270345006200), so /hubs/encinitas-hub lands on that Space. Staff
      // geography editors stay at /admin/hubs and /admin/nexuses (exact, not :path*).
      { source: '/hubs', destination: '/spaces', permanent: true },
      { source: '/hubs/:path*', destination: '/spaces/:path*', permanent: true },
      { source: '/nexuses', destination: '/spaces', permanent: true },
      { source: '/nexuses/:path*', destination: '/spaces/:path*', permanent: true },
      // LIVE-681 / ADR-1678: one front door for practices. The owner ruled (2026-09-29) that
      // Practices and the Library were two doors to overlapping things, and merged the Library
      // INTO /practices: the ranked practices-and-journeys lane is the `practices-best-of` block
      // there now, and its `type` tab reads the same query key this page used, so the query that
      // rides through (/library?type=journey) lands on the same lane. Permanent (308): bookmarks
      // and any operator menu row still naming /library cannot be rewritten from here.
      //
      // EXACT source, no :path* pair, ON PURPOSE. /library/review is the staff review queue and
      // keeps its own route (the ruling says so); a wildcard would take it out
      // (lib/marketing/redirect-shadow.test.ts fails if one is added).
      { source: '/library', destination: '/practices', permanent: true },
      // Default Funnel merged into Funnels (owner ruling 2026-10-14, ADR-1746): the default flow's
      // live-preview editor is now the Default Funnel TAB of /pages/sequences, and its old page is
      // deleted, so this shadows nothing. A 301 because the ruling names one; an operator bookmark
      // and any stored `admin_header` row still naming /pages/splash land on the same editor.
      { source: '/pages/splash', destination: '/pages/sequences?tab=default', statusCode: 301 },
      // Funnels rename (ADR-1090): the sign-up feature is Funnels and its routes moved to /join.
      // Old links are IN THE WILD and cannot be rewritten — QR codes on posters, shared splash
      // links, and CTAs in sent emails all point at /beta/<slug> and /onboarding/beta — so all
      // three moves are permanent (308). Query strings ride through automatically, which is
      // load-bearing here: /onboarding/beta?seq=<slug>&persona=… must land on /join with the
      // same params or the audience funnel and persona pick are silently dropped.
      //
      // /beta ITSELF is now redirected too (ADR-1294, LIVE-251). The page sold "free during the
      // beta" for a window the owner closed on 2026-08-17, and under the core model free is
      // PERMANENT, so its premise was gone rather than just its dates. It was also the
      // second-highest priority URL in the sitemap, so an inbound link would 404 without this.
      // Re-pointed straight at /join when /start merged into it (2026-10-14): one hop, not two.
      { source: '/beta', destination: '/join', permanent: true },
      { source: '/beta/:slug', destination: '/join/:slug', permanent: true },
      { source: '/onboarding/beta', destination: '/join', permanent: true },
      // The retired operator-calendar beta door was a product route, not a Funnel slug.
      // Sending it through the wildcard would land on the nonexistent /join/operator-calendar.
      { source: '/onboarding/beta/operator-calendar', destination: '/join', permanent: true },
      { source: '/onboarding/beta/:path*', destination: '/join/:path*', permanent: true },
      // /spaces/:slug/community is a PAGE again (ADR-1938, LIVE-2077): a Space's Community wall. The
      // 308 that used to send it to /circles (C3.3, ADR-1091, re-pointed ADR-1094) is gone, because a
      // redirect is checked before the filesystem and would shadow the page. Browsers that cached the
      // old 308 keep landing on /circles until their cache clears; that is the Circles tab, which is
      // still a real page, so nothing dead-ends.

      // ── HYG-043 / HYG-044: 41 redirect-only route files become config rules (ADR-1199) ──────────
      //
      // Each of these was a `page.tsx` whose entire body was a redirect. A route file costs a build
      // entry and a line of the per-function budget to do what the edge does for free before the
      // filesystem router is consulted. The standing rule this establishes: a consolidation is not
      // finished until the thing it replaced is deleted — every previous one in this repo ADDED the
      // new surface and left the old one running.
      //
      // Permanence is preserved exactly as each file had it, never "tidied": of the 41 deleted files
      // 22 used `redirect()` (a 307) and stay `permanent: false`, and 19 used `permanentRedirect()`
      // (a 308) and stay `permanent: true`. A 308 is cached by browsers effectively forever, so
      // turning a 307 into one is not a cleanup, it is an irreversible decision made by accident.
      //
      // (The rule COUNT is lower than 41: the three circle tabs sharing a destination collapse into
      // one `:tab(...)` alternation, and `/admin/crm/deals` needs a bare rule beside its `:path*`
      // pair. Counting rules and counting files are different questions and it is worth saying which
      // this sentence answers — an earlier draft of this comment said "15 and 15", which was the
      // split of the 30 STATIC files only, sitting above a block that covers all 41.)
      //
      // 🔴 SOURCES ARE EXACT WHERE A LIVE CHILD EXISTS. Redirects are checked BEFORE the filesystem
      // router, so a careless `:path*` does not merely overlap a live route, it replaces it. Two here
      // would be silent and total: `/spaces/:slug/settings` has 19 live sub-pages beneath it, and
      // `/spaces/:slug/settings/services` has a live `new/` child. `lib/marketing/redirect-shadow.test.ts`
      // now fails the build if any rule shadows a real route file.

      // Admin CRM + Marketing reorg. All 307 — the mapping is still settling (same reasoning as the
      // /crm and /marketing rules above, which these join rather than duplicate).
      { source: '/admin/crm/deals', destination: '/admin/crm/pipeline', permanent: false },
      { source: '/admin/crm/deals/:path*', destination: '/admin/crm/pipeline/:path*', permanent: false },
      { source: '/admin/crm/graph', destination: '/admin/crm/intelligence', permanent: false },
      { source: '/admin/crm/inbox', destination: '/admin/crm/conversations', permanent: false },
      // CRM Tasks folded into the Console Work page (SCAN-1346, owner ruling 2026-11-25).
      { source: '/admin/crm/tasks', destination: '/admin/work', permanent: false },
      // The Console Work rollup retired into Today (SCAN-1400, the four places plan, ADR-1994): an old link or
      // bookmark lands on /admin/today, which runs the Console's gate itself.
      { source: '/admin/work', destination: '/admin/today', permanent: false },
      { source: '/admin/crm/playbooks', destination: '/admin/crm/intelligence', permanent: false },
      { source: '/admin/crm/today', destination: '/admin/crm/intelligence', permanent: false },
      // Demo Studio retired with demo content (owner, 2026-12-01): old links land on the console home.
      { source: '/admin/demo/:path*', destination: '/admin', permanent: false },
      { source: '/admin/marketing/campaigns', destination: '/admin/crm/marketing', permanent: false },
      // Exact source only: messaging/ still has live actions.ts, control-panel/, funnels/ and new/.
      { source: '/admin/marketing/messaging', destination: '/admin/crm/marketing', permanent: false },
      // Referrals became a section of Insights > Traffic (LIVE-4521): old links and bookmarks land there.
      { source: '/admin/referrals', destination: '/admin/insights?tab=traffic', permanent: false },
      // Density by city became the city table on Host health (LIVE-4522).
      { source: '/admin/keystone/density', destination: '/admin/hosts', permanent: false },

      // Member surfaces folded into the one-page settings suite and the network/commerce moves.
      { source: '/connections/import', destination: '/network/contacts', permanent: false },
      { source: '/marketplace/new', destination: '/classifieds', permanent: false },
      // The four settings sections are anchors on /settings now. A fragment is legal in a config
      // destination — Next passes it straight into the Location header.
      { source: '/settings/account', destination: '/settings#account', permanent: false },
      { source: '/settings/appearance', destination: '/settings#appearance', permanent: false },
      { source: '/settings/connections', destination: '/settings#connections', permanent: false },
      { source: '/settings/notifications', destination: '/settings#notifications', permanent: false },
      // One Inbox (SCAN-1348): /notifications listed the same notices as /inbox. Exact path only;
      // the server actions under app/(main)/notifications are still what the bell and the Inbox call.
      { source: '/notifications', destination: '/inbox', permanent: false },
      { source: '/vault', destination: '/crew/store', permanent: false },

      // The 15 retired marketing/SEO guides. All 308, as they already were: these slugs are indexed,
      // linked from sent email, and are never coming back, so the signals should transfer for good.
      // All 15 also come out of check-seo.mjs's INTENTIONALLY_EXCLUDED in this same change — that
      // allowlist warns on an entry with no backing page, so leaving them would trade one stale
      // record for another.
      // /build is no longer a retired guide: it is the link-only index of partner pages (owner 2026-11-18).
      { source: '/demo', destination: '/the-community', permanent: true },

      // The link-only partner pages moved under /build (owner 2026-11-18). Permanent, and Next carries the
      // query across, so a shared ?r=<reader> link keeps its reader code.
      { source: '/how', destination: '/build/how', permanent: true },
      { source: '/facilities', destination: '/build/facilities', permanent: true },
      { source: '/lab', destination: '/build/lab', permanent: true },
      // The four Ownership chapters merged into the one Fifth Seat page (owner 2026-12-22). Temporary: the
      // destination keeps its own invite gate.
      { source: '/build/ownership', destination: '/build/founding', permanent: false },
      { source: '/build/ownership/:path*', destination: '/build/founding', permanent: false },
      { source: '/feel-less-awkward-in-groups', destination: '/how-to-be-more-social', permanent: true },
      { source: '/find-like-minded-people', destination: '/friendship-as-an-adult', permanent: true },
      { source: '/host-a-recurring-gathering', destination: '/how-to-build-community', permanent: true },
      // /what-is-frequency merged into /about (SCAN-1017), so this lands on the survivor, not on a chain.
      { source: '/how-it-works', destination: '/about', permanent: true },
      { source: '/how-to-reconnect-with-old-friends', destination: '/friendship-as-an-adult', permanent: true },
      { source: '/how-to-run-a-community-space', destination: '/how-to-build-community', permanent: true },
      // /tools-for-community-builders merged into /how-to-build-community (SCAN-1017): no chain.
      { source: '/lead-funnel-kit', destination: '/how-to-build-community', permanent: true },
      { source: '/life-after-the-feed', destination: '/loneliness', permanent: true },
      { source: '/meet-people-new-city', destination: '/friendship-as-an-adult', permanent: true },
      // Re-pointed past /the-quest (merged 2026-10-14), so the old slug takes one hop, not two.
      { source: '/practice', destination: FREQUENCY_DESIGN ? '/features#f-zaps' : '/help/the-quest', permanent: FREQUENCY_DESIGN },
      { source: '/social-life-without-drinking', destination: '/how-to-be-more-social', permanent: true },
      { source: '/spread', destination: '/the-community', permanent: true },
      { source: '/what-is-a-third-space', destination: '/loneliness', permanent: true },

      // The param-only stubs (HYG-044). Read one at a time, not batch-converted: the four circle tab
      // stubs do NOT share a destination — three go to whats-on and leaderboard goes to stats — which
      // is exactly the kind of thing a sweep gets wrong.
      { source: '/circles/:slug/:tab(events|journey|practice)', destination: '/circles/:slug/whats-on', permanent: true },
      { source: '/circles/:slug/leaderboard', destination: '/circles/:slug/stats', permanent: true },
      // LIVE-237 (ADR-1333): one editor per entity. The three losing editors and the thin Practice
      // console are deleted, not parked, and their URLs land on the survivor. Permanent (308): each
      // retired route's job now lives on a route that is not going away, so a cached answer stays
      // right. Sources are EXACT: nothing lives beneath any of them, and the shadow test would fail a
      // `:path*` here the moment something did.
      //   Circle: the hand-written settings form retires into the Manage hub's Settings tab, which
      //   mounts the circle.settings module (the manifest-derived rail, ADR-1281).
      //   Event: the EventForm-in-edit-mode page and the Basics + Danger console both retire into the
      //   Manage hub's Settings tab, which mounts event.settings (the manifest-derived rail) and now
      //   carries the danger zone (cancel, delete, duplicate) those two pages held.
      //   Practice: the thin /manage console (the practice.settings module in a page frame) retires
      //   into the full editor every Practice flow already lands on; the module stays in the rail.
      { source: '/circles/:slug/settings', destination: '/circles/:slug/manage?section=settings', permanent: true },
      { source: '/events/:slug/edit', destination: '/events/:slug/manage?section=settings', permanent: true },
      { source: '/events/:slug/settings', destination: '/events/:slug/manage?section=settings', permanent: true },
      { source: '/practices/:id/manage', destination: '/practices/:id/edit', permanent: true },
      // LIVE-238 (ADR-1336): one Space-settings door. The Manage hub's Profile & Settings tab now
      // renders the identity editor beneath its cards, so the two other doors are deleted, not
      // parked, and land there. Permanent (308) for the same reason as the rows above: the tab is
      // not going anywhere. Sources are EXACT: /settings/basics had no children, and the shadow test
      // pins that no `/spaces/:slug/settings/:` rule exists because sixteen live sub-pages share
      // that prefix; /manage/settings had none either.
      //   /settings/basics: the page carried its own copy of the identity form beside Info & Connect,
      //   the location form and the FAQ editor; the tab renders the rail's forms plus those three.
      //   /manage/settings: a second frame over the same card index, with zero inbound links.
      { source: '/spaces/:slug/settings/basics', destination: '/spaces/:slug/manage?section=settings', permanent: true },
      { source: '/spaces/:slug/manage/settings', destination: '/spaces/:slug/manage?section=settings', permanent: true },
      // LIVE-239 (ADR-1347): one contacts roster. /admin/marketing/contacts was a SECOND roster over the
      // same cohort (both read searchContacts) that lost its menu leaf in 2026-07 and lived on widget
      // deep links for two months. It is deleted, not parked, and lands on the Resonance CRM's Contacts
      // leaf, which now carries the per-row consent control, the bulk consent power action (ADR-379) and
      // the scan-intro switch that were the only things the retired page had and it did not.
      // Permanent (308) for the reason the rows above are: the survivor is a registered catalog
      // destination, so a cached answer stays right.
      // 🔴 The :id rule is EXACT and its own line, NOT folded into a :path* over the parent. `:id` is a
      // CONTACT id and /admin/crm wants a PROFILE id, so the forwarding page moved with the retirement
      // (app/(main)/admin/crm/contacts/[id]/page.tsx resolves one to the other) and this rule only has
      // to reach it. A :path* here would answer for paths nothing serves.
      { source: '/admin/marketing/contacts', destination: '/admin/crm/contacts', permanent: true },
      { source: '/admin/marketing/contacts/:id', destination: '/admin/crm/contacts/:id', permanent: true },
      // crm/ keeps its directory: actions.ts is imported by ../manage/circle-member-viewer.tsx.
      { source: '/circles/:slug/crm', destination: '/circles/:slug/manage', permanent: false },
      // Same shape: crm/actions.ts is imported by ../event-member-viewer.tsx.
      { source: '/events/:slug/manage/crm', destination: '/events/:slug/manage', permanent: false },
      { source: '/spaces/:slug/crm/inbox', destination: '/spaces/:slug/crm/conversations', permanent: false },
      // 🔴 EXACT, never :path* — 19 live sub-pages sit under /spaces/:slug/settings.
      { source: '/spaces/:slug/settings', destination: '/spaces/:slug/manage', permanent: false },
      { source: '/spaces/:slug/settings/enroll', destination: '/spaces/:slug/settings/offerings#enroll', permanent: false },
      // 🔴 EXACT, never :path* — services/new/page.tsx is a live sibling.
      { source: '/spaces/:slug/settings/services', destination: '/spaces/:slug/settings/shop', permanent: false },

      // ── Public page cuts (owner rulings 2026-10-14) ───────────────────────────────────────────
      // /stories is HIDDEN, not retired: the page is a stub until three real stories exist. A 302
      // (statusCode, not `permanent: false`'s 307, because the ruling names a 302) keeps it out of
      // every cache, and the route file stays so it can come back by deleting this one rule.
      // lib/marketing/redirect-shadow.test.ts lists it as PARKED, the one shadow it allows.
      { source: '/stories', destination: '/the-community', statusCode: 302 },
      // /the-quest MERGED into the Features page's Zaps card (owner ruling 2026-10-14). The route file
      // is deleted; printed QR codes (lib/qr/destinations.ts) keep working through this rule. /features
      // is Frequency-only, so a DAWN build sends it to the Quest help category with a temporary 307.
      FREQUENCY_DESIGN
        ? { source: '/the-quest', destination: '/features#f-zaps', permanent: true }
        : { source: '/the-quest', destination: '/help/the-quest', permanent: false },
      // /the-lab MERGED into /vision (2026-10-14), and /vision MERGED into /about (LIVE-2103, owner ruling
      // 2026-11-03): the Lab's dated plan and short answers are blocks on the About page, which both
      // designs serve, so both rules are permanent. The printed QR destination keeps working through them.
      { source: '/the-lab', destination: '/about', permanent: true },
      { source: '/vision', destination: '/about', permanent: true },
      // /networks MERGED into its /for door (LIVE-2103): one Network page, the door that already sells it.
      { source: '/networks', destination: '/for/networks', permanent: true },
      // /system MERGED into /features (LIVE-2103). /features is Frequency-only, so a DAWN build sends the
      // old URL to /pricing with a temporary 307, never a cached 308 that would block a later switch.
      FREQUENCY_DESIGN
        ? { source: '/system', destination: '/features', permanent: true }
        : { source: '/system', destination: '/pricing', permanent: false },
      // /start (the Build / Practice / Spread picker) MERGED into /join, the one front door, whose own
      // picker replaced it. LAUNCH REWORK (Phase 3): /start/[flow] is retired too. /start/host is the one
      // DM door; the printed-QR flows land on the survivor that fits (member QR: /join, venue QR: /start/host).
      { source: '/start', destination: '/join', permanent: true },
      { source: '/start/welcome', destination: '/join', permanent: true },
      { source: '/start/event', destination: '/join', permanent: true },
      { source: '/start/partner', destination: '/start/host', permanent: true },
      // /discover/places MERGED into /discover/cities: one town template, which now renders any town
      // with something public (noindex below the local index floor) as well as the density cities, and
      // one index carrying both lists. The slug is the same citySlug() form on both sides.
      { source: '/discover/places', destination: '/discover/cities', permanent: true },
      { source: '/discover/places/:citySlug', destination: '/discover/cities/:citySlug', permanent: true },
      // /discover/partners MERGED into /discover/spaces (owner ruling 2026-10-14): the partners are a
      // section of the Spaces directory now (#partners, Frequency body). A partner carries no link to a
      // Space in the schema (partners has no space_id), so each partner page lands on the directory.
      { source: '/discover/partners', destination: '/discover/spaces', permanent: true },
      { source: '/discover/partners/:slug', destination: '/discover/spaces', permanent: true },
      // Two comparisons RETIRED (owner ruling 2026-10-14): they framed Frequency as a link-in-bio and a
      // booking tool, off both wings. /vs/[slug] reads the registry, so without these they would 404.
      { source: '/vs/linktree', destination: '/vs', permanent: true },
      { source: '/vs/calendly', destination: '/vs', permanent: true },
    ]
  },
  images: {
    // A database on this machine (local development only) serves uploads from localhost, which the
    // optimizer refuses, so an event photo broke its page. Show the file as it is there. Production
    // and Vercel previews are never "development", so they keep the optimizer and the list below.
    unoptimized: LOCAL_DATABASE,
    // Serve modern formats + responsive sizes via Next's optimizer.
    formats: ["image/avif", "image/webp"],
    // Allow optimizing images uploaded to the public Supabase Storage buckets
    // (site-media for marketing pages, plus avatars/post media).
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
      // Supabase custom domain (branded API/storage host). Storage public URLs move
      // here once NEXT_PUBLIC_SUPABASE_URL points at the custom domain; the wildcard
      // above does not cover a non-supabase.co host, so it needs its own entry.
      {
        protocol: "https",
        hostname: "api.frequencylocal.com",
        pathname: "/storage/v1/object/public/**",
      },
      // Demo/seed placeholder imagery (circle covers + member avatars). Harmless
      // to allow; simply unreferenced once demo content is cleared.
      { protocol: "https", hostname: "picsum.photos" },
      // Product photos imported from a Squarespace store keep their original CDN URL (The Group's Shop
      // cards showed broken images because the optimizer refuses a host that is not listed here).
      { protocol: "https", hostname: "images.squarespace-cdn.com", pathname: "/content/**" },
      // Photos on Spaces built from a business's own Wix site keep their Wix CDN URL until the owner swaps them
      // (Shear Karma, 2026-12-15): the optimizer refuses an unlisted host and the photo renders broken.
      { protocol: "https", hostname: "static.wixstatic.com", pathname: "/media/**" },
      // The workshop's original photos also appear in the Space Shop and its product previews.
      { protocol: "https", hostname: "aidentyack.com", pathname: "/sites/aiden-tyack/photos/**", search: "" },
      { protocol: "https", hostname: "i.pravatar.cc" },
    ],
  },
};

// Wrap with Sentry's Next plugin (H0-4). This is SAFE WHEN UNCONFIGURED: with no
// SENTRY_DSN the runtime SDK never initialises (see lib/observability/sentry.ts),
// and with no SENTRY_AUTH_TOKEN / org / project the build-time source-map upload is
// skipped — withSentryConfig becomes a near pass-through that doesn't break the build.
// org/project/authToken come from env so nothing Sentry-specific is hardcoded.
//
// THE BUILD LOG IS BILLED (HYG-162, ADR-1706). Vercel counts build log lines as observability
// events, and one build of this app wrote about 10,000 lines, nearly all of them this plugin
// listing every `.js.map` it uploaded (`silent: !process.env.CI` was *loud* on Vercel, where CI
// is set). September's Observability Events line ($234) tracked the build count day by day, not
// member traffic: days with no build billed cents. So the upload is quiet, and source maps go up
// for PRODUCTION only: a preview's stack traces are read by nobody, and the upload was also the
// slowest step of the build. Errors in the upload still surface: the plugin warns and continues
// by default, which is the behaviour this config had before.
//
// SOURCE MAPS ARE OFF UNTIL THE COMPILE HAS HEADROOM (HYG-232). With sourcemaps enabled, the Sentry
// plugin forces `productionBrowserSourceMaps = true` under Turbopack (getFinalConfigObjectBundlerUtils
// `maybeEnableTurbopackSourcemaps`), and the maps are built inside the compile. Measured on Vercel
// 2026-11-14: the `next-build` process peaked at 7.06 GB with them (production, container 8.05 GB of
// 8 GB, OOM-killed) against 6.8 GB without (previews). SENTRY_SOURCEMAPS=1 turns them back on, in
// production only, once the compile fits; until then client stack traces in Sentry are minified.
const isProductionBuild = process.env.VERCEL_ENV === 'production'
const uploadSourceMaps = envFlag('SENTRY_SOURCEMAPS')
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  // Quiet: the per-file upload listing is thousands of billed log lines per build.
  silent: true,
  telemetry: false,
  sourcemaps: {
    // Readable production stacks only, and only while SENTRY_SOURCEMAPS is on (see above). A preview
    // is an e2e target, not a place anyone debugs.
    disable: !isProductionBuild || !uploadSourceMaps,
  },
  // Upload a wider set of source maps for readable client stack traces.
  widenClientFileUpload: true,
  // Tree-shake Sentry logger statements from the production client bundle (Sentry 11 moved
  // `disableLogger` to `webpack.treeshake.removeDebugLogging`; it has no effect under Turbopack).
  webpack: { treeshake: { removeDebugLogging: true } },
});
