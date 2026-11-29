import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import localFont from "next/font/local";
import "./globals.css";
// The ACTIVE design's sheets (ADR-1737). Each is a stub in app/themes/active/ that
// scripts/write-design-assets.mjs points at the build's design (scripts/lib/design-styles.mjs): under
// Frequency, its generated core, then its alias layer, then the shared primitives' Frequency classes
// (templates, ui, cards, and their fallback for a page inside no product kit); under DAWN, nothing, so a
// DAWN deploy ships none of Frequency's CSS. Never import app/themes/<id>/*.css directly.
import "./themes/active/core";
import "./themes/active/alias";
import "./themes/active/members-ui";
import { SITE_URL, SITE_NAME, SITE_TAGLINE, SITE_DESCRIPTION, FOUNDING_PLACE, SOCIAL_PROFILES } from "@/lib/site";
import { THEME_BOOTSTRAP_SCRIPT, THEME_COLOR_LIGHT } from '@/lib/theme/mode'
import { SITE_DESIGN } from '@/lib/theme/design'
import { siteVerification } from '@/lib/seo/verification'
// The ACTIVE design's own faces (lib/theme/design-fonts/). `./active` is one static re-export written by
// scripts/write-design-assets.mjs before the build, so only that design's next/font module is in this
// graph. Historical registry entries do not need empty font modules. The shared base faces below
// stay on <html> because Space and Spotlight themes still use them.
import { DESIGN_FONT_CLASS, FONTS_DESIGN } from '@/lib/theme/design-fonts/active'
import { INSTALL_CAPTURE_SCRIPT } from '@/lib/pwa/install-capture'
import { POPOVER_DISMISS_SCRIPT } from '@/lib/ui/popover-dismiss'
import { ThemeModeSync } from '@/components/layout/theme-mode-sync'
import { JsonLd } from "@/components/json-ld";
import { organizationSchema, websiteSchema } from "@/lib/jsonld";
import { FirstPartyAnalyticsPolicy, GoogleAnalytics } from "@/components/analytics/google-analytics";
import { CookieBanner } from "@/components/consent/cookie-banner";
import { WebVitals } from "@/components/analytics/web-vitals";
import { FunnelLanding } from "@/components/analytics/funnel-landing";
import { Analytics } from "@/components/analytics/vercel-analytics";

// Nunito: closest Google Font to the Frequency brand logo's rounded, bold letterforms.
// Weights: 400 body, 600 semibold, 700 bold, 800 extrabold, 900 black (headings/branding).
// `preload: false` on DAWN's three faces (SCAN-855): the Frequency design draws none of them outside a
// Space page, so a preload on every route was three wasted font fetches ahead of the LCP on a phone.
// next/font options must be literals, so this cannot follow FONTS_DESIGN; the @font-face still loads
// each face wherever its text renders (space-page.css, DAWN Space websites).
const nunito = localFont({
  src: "./fonts/nunito/nunito.woff2",
  variable: "--font-nunito",
  weight: "200 1000",
  display: "swap",
  preload: false,
});

const geistMono = localFont({
  src: "./fonts/geist-mono/geist-mono.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
  display: "swap",
  preload: false,
});

// Anton: heavy condensed display face for the public marketing headlines
// (editorial, fills the width). Used via the `.font-display` utility; the
// in-app product keeps Nunito. Single weight (400) — it's already very heavy.
const anton = localFont({
  src: "./fonts/anton/anton.woff2",
  variable: "--font-anton",
  weight: "400",
  display: "swap",
  preload: false,
});

// Member-selectable Spotlight fonts (lib/spotlight/theme.ts maps ids → these vars). Loaded
// once on <html> so they self-host and cascade to the public /spotlight route. Variable
// fonts where possible (Caveat needs explicit weights).
// `preload: false` on all three (SCAN-676): they are Spotlight faces, and without it next/font put a
// <link rel="preload"> for each in the <head> of EVERY route, three font fetches ahead of the LCP on
// pages that never draw a glyph in them. The CSS @font-face still loads each one where it is used.
const playfair = localFont({ src: "./fonts/playfair-display/playfair-display.woff2", variable: "--font-playfair", weight: "400 900", display: "swap", preload: false, adjustFontFallback: "Times New Roman" });
const caveat = localFont({ src: "./fonts/caveat/caveat.woff2", variable: "--font-caveat", weight: "400 700", display: "swap", preload: false });
const spaceGrotesk = localFont({ src: "./fonts/space-grotesk/space-grotesk.woff2", variable: "--font-grotesk", weight: "300 700", display: "swap", preload: false });

// Space-page THEME fonts (ADR-578, lib/theme/space-themes.ts). Each Space profile theme pairs a display +
// body face; these load the ones not already on <html>. next/font self-hosts them, and `preload: false`
// keeps the five theme-only faces out of every page's <link rel="preload"> — without it next/font preloads
// each registered face on EVERY route, so pages that never render a themed Space would still fetch all five.
// (The browser then downloads a face only when its @font-face is actually matched by rendered text.)
// Fraunces additionally loads its `opsz` + `SOFT` optical axes: the editorial theme's light display
// treatment (font-variation-settings in globals.css) needs them, and next/font ships only `wght` by default.
// Variable fonts where possible; PT Serif + Atkinson need explicit weights.
// Fraunces({ axes: ["opsz", "SOFT"] }) as downloaded: the committed file carries both axes plus wght
// (checked with fontTools: opsz 9-144, wght 100-900, SOFT 0-100), which editorial's light treatment needs.
const fraunces = localFont({ src: "./fonts/fraunces/fraunces.woff2", variable: "--font-fraunces", weight: "100 900", display: "swap", preload: false, adjustFontFallback: "Times New Roman" });
const ptSerif = localFont({ src: [{ path: "./fonts/pt-serif/pt-serif-400.woff2", weight: "400" }, { path: "./fonts/pt-serif/pt-serif-700.woff2", weight: "700" }], variable: "--font-pt-serif", display: "swap", preload: false, adjustFontFallback: "Times New Roman" });
const fredoka = localFont({ src: "./fonts/fredoka/fredoka.woff2", variable: "--font-fredoka", weight: "300 700", display: "swap", preload: false });
const lexend = localFont({ src: "./fonts/lexend/lexend.woff2", variable: "--font-lexend", weight: "100 900", display: "swap", preload: false });
const atkinson = localFont({ src: [{ path: "./fonts/atkinson-hyperlegible/atkinson-hyperlegible-400.woff2", weight: "400" }, { path: "./fonts/atkinson-hyperlegible/atkinson-hyperlegible-700.woff2", weight: "700" }], variable: "--font-atkinson", display: "swap", preload: false });
// Menswork theme faces (lib/theme/menswork.ts): a condensed caps display, a plain body and a mono for
// labels and numbers. Theme-only, so `preload: false` like the five above.
const sofiaCondensed = localFont({ src: "./fonts/sofia-sans-extra-condensed/sofia-sans-extra-condensed.woff2", variable: "--font-sofia-xc", weight: "1 1000", display: "swap", preload: false });
const barlow = localFont({ src: [{ path: "./fonts/barlow/barlow-400.woff2", weight: "400" }, { path: "./fonts/barlow/barlow-500.woff2", weight: "500" }, { path: "./fonts/barlow/barlow-600.woff2", weight: "600" }], variable: "--font-barlow", display: "swap", preload: false });
const plexMono = localFont({ src: [{ path: "./fonts/ibm-plex-mono/ibm-plex-mono-400.woff2", weight: "400" }, { path: "./fonts/ibm-plex-mono/ibm-plex-mono-500.woff2", weight: "500" }], variable: "--font-plex-mono", display: "swap", preload: false });

// A `next dev` / `next build` that skipped the pre-script would wear one design's tokens with another's
// faces. Say so loudly at render time rather than ship it quietly.
if (FONTS_DESIGN !== SITE_DESIGN) {
  console.warn(`[design] fonts are ${FONTS_DESIGN}'s but SITE_DESIGN is ${SITE_DESIGN}: run node --experimental-strip-types scripts/write-design-assets.mjs`)
}

// The first-paint theme-color values and the pre-paint bootstrap both come from lib/theme/mode.ts,
// which is the single statement of the light/dark law (see its header). This file used to re-declare
// the two literals AND hand-roll the script; both are now imported, so the viewport metadata, the
// bootstrap and the induction's light lock cannot disagree about what "light" is.

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // No maximumScale / userScalable cap: blocking pinch-zoom fails WCAG 1.4.4 / 1.4.10
  // (low-vision + older users on mobile could not magnify any page). Zoom stays enabled
  // site-wide; the DAWN base font size already avoids iOS input-focus auto-zoom.
  viewportFit: "cover",
  // ONE theme-color, light, with NO `media` split (changed 2026-09-11 — see ADR-1323).
  //
  // The media-split pair was two bugs at once, and both showed on exactly the surface this pass is
  // about: a phone. `themeColor: [{light}, {dark}]` renders TWO <meta name="theme-color"> tags, and
  //
  //   1. the pre-paint bootstrap writes to `querySelector('meta[name="theme-color"]')`, which is the
  //      FIRST of them — so on a device whose OS is in dark mode the second tag kept winning and the
  //      status bar stayed ink no matter what the script resolved; and
  //   2. it hands the decision to `prefers-color-scheme` in the first place, which is precisely the
  //      thing that no longer decides mode here. A signed-out visitor is light now (they have no
  //      account, so they cannot be in dark), and their status bar has to agree with their page.
  //
  // So the static value is the canonical light canvas, unconditionally, and the bootstrap repaints
  // it to --color-ink for the one viewer who actually resolves dark. One tag, one writer, no race.
  themeColor: THEME_COLOR_LIGHT,
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} · ${SITE_TAGLINE}`,
    template: `%s · ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  manifest: "/manifest.json",
  // Search Console / Bing Webmaster verification by tag; unset unless the env values are set (LIVE-1136).
  verification: siteVerification(),
  // Search + answer-engine presentation limits. Without these, every indexable page is served
  // at Google's defaults: a THUMBNAIL image and a capped snippet. The whole per-entity OG card
  // investment (events, spaces, circles, spotlight, help) only reaches a result page at full
  // size if `max-image-preview: large` is set, and AI Overviews are multimodal.
  //
  // ⚠️ `robots` is a NESTED metadata field: a route segment that defines it OVERWRITES this
  // wholesale rather than deep-merging (Next 16, generate-metadata docs). That is correct here —
  // the pages that set `robots: { index: false }` are noindexed, so dropping the googleBot block
  // on them changes nothing. But it means you cannot set half of this object in a child segment
  // and expect the rest to survive.
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: `${SITE_NAME} · ${SITE_TAGLINE}`,
    description: SITE_DESCRIPTION,
    url: "/",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} · ${SITE_TAGLINE}`,
    description: SITE_DESCRIPTION,
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Frequency",
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
  icons: {
    icon: [
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};


// The ROOT layout stays STATIC (no per-request cookie/DB reads) so the public marketing +
// discover pages keep prerendering (static/ISR). All data-driven theming — the personal
// `fxtheme` cookie, the active DB skin/occasion `<style>`, and the data-* axis attributes — is
// resolved in the authed in-app shell instead (app/(main)/layout.tsx), which is dynamic by
// nature. The public site renders the canonical default look; the `.dark` mode and a `freq-skin`
// design preview are still applied client-side by the pre-paint script below (no SSR cost).
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-design={SITE_DESIGN}
      // The pre-paint script may re-stamp data-design (the `?design=` preview) and .dark before React
      // hydrates; both are deliberate, so the root element alone is exempt from the attribute diff.
      suppressHydrationWarning
      className={`${nunito.variable} ${geistMono.variable} ${anton.variable} ${playfair.variable} ${caveat.variable} ${spaceGrotesk.variable} ${fraunces.variable} ${ptSerif.variable} ${fredoka.variable} ${lexend.variable} ${atkinson.variable} ${sofiaCondensed.variable} ${barlow.variable} ${plexMono.variable}${DESIGN_FONT_CLASS ? ` ${DESIGN_FONT_CLASS}` : ''} h-full antialiased`}
    >
      <head>
        {/* Theme script must run synchronously before any paint */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
        {/* Holds Chromium's install prompt for a later tap, keeps its first-visit mini-bar off, and
            stamps the device's first visit (LIVE-703). Here, not in a component, because the
            prompt can fire before hydration and is not fired again until the next full load. */}
        <script dangerouslySetInnerHTML={{ __html: INSTALL_CAPTURE_SCRIPT }} />
        {/* Closes any <details data-popover> on an outside click, an item pick or Escape (LIVE-745).
            Document listeners from the head, so it covers prerendered pages and every navigation. */}
        <script dangerouslySetInnerHTML={{ __html: POPOVER_DISMISS_SCRIPT }} />
        {/* Site-wide structured data for search/answer engines. The Organization
            node carries the founding location (city-level only) so engines can
            resolve Frequency as a real, place-rooted entity. */}
        <JsonLd data={[organizationSchema({ foundingLocation: FOUNDING_PLACE, sameAs: SOCIAL_PROFILES }), websiteSchema()]} />
        {/* GA4 — inert unless NEXT_PUBLIC_GA_MEASUREMENT_ID is set in production, and, since
            OWN-061, inert for a visitor in the prior-consent region who has not said yes. The
            browser law is checked synchronously; the head then waits for the private request-policy
            decision before loading GA. The layout stays static without server auth imports. */}
        <GoogleAnalytics />
        <FirstPartyAnalyticsPolicy />
      </head>
      <body className="min-h-full flex flex-col">
        {/* Anonymous Core Web Vitals capture (no cookies, no profile link — keeps the
            root layout static). Member-tied trackers stay in the (main) layout. */}
        {/* Keeps the resolved mode true after the first paint — client-side navigations into the
            public community tree, rotation across the mobile breakpoint, OS changes, other tabs.
            Renders null. In <Suspense> because usePathname suspends on unresolved dynamic params
            once `cacheComponents` is on (next/dist/docs .../use-pathname.md); it is off today, so
            this costs nothing and stops the flag flip from failing the build later. */}
        <Suspense fallback={null}>
          <ThemeModeSync />
        </Suspense>
        <WebVitals />
        {/* The acquisition funnel's first step (EMAIL-089): one cookie-free count per outside arrival. */}
        <FunnelLanding />
        {/* Vercel Web Analytics (OWN-047). The dashboard toggle only opens the endpoint — this
            script is what sends a pageview, so the project reported zero for as long as it was
            enabled without this. It covers the SIGNED-OUT funnel, which is the gap: the repo's own
            nav.page_view events cover members well and see nothing of the ~20 public marketing
            surfaces or the /for/* operator doors, which is where every acquisition decision is
            made. Cookie-free and ~1KB, so it costs the shell budget nothing meaningful. This is
            @vercel/analytics behind a client wrapper whose beforeSend replaces Journey, Circle and
            topic slugs with [slug] (LIVE-810). */}
        <Analytics />
        {/* The cookie consent banner (OWN-061). It mounts here, in the ROOT layout, because the gap
            it closes is exactly the one the (main) layout cannot see: an anonymous visitor on a
            marketing, discover or help page, who never reaches the authenticated shell. It renders
            null unless the edge has said prior consent is required and no choice exists yet, so for
            everyone else it is one cookie read and nothing on screen. Bottom-LEFT by the corner
            arbitration in docs/CHAT-SHELL-PLAN.md §2, which gives the bottom-right to one owner per
            surface (the dock in (main), the support widget on the public pages). */}
        <CookieBanner />
        {children}
        {/* The anonymous live-chat widget (ADR-816) no longer mounts here: corner arbitration
            (docs/CHAT-SHELL-PLAN.md §2) gives each surface ONE bottom-right owner. The widget
            mounts in the PUBLIC layouts ((marketing), (help), /discover); the member (main)
            shell's corner belongs to the dock (VeraLauncher), so the two can never stack. */}
      </body>
    </html>
  );
}
