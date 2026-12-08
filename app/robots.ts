import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Keep auth-walled app surfaces out of the index — crawlers hitting them only
// get redirected to /sign-in, wasting crawl budget. Mirror the PROTECTED_PATHS
// list in proxy.ts. One DISALLOW constant is shared by the wildcard rule and
// every per-bot rule so the two never drift.
const DISALLOW = [
  "/api/",
  "/feed",
  "/nearby",
  "/circles",
  "/practices",
  "/channels",
  // /events + /events/<slug> are PUBLIC (SEO/AIO); only the create flow stays out of the
  // index. Host manage sub-routes are proxy-protected (anon gets redirected), so a crawler
  // never indexes them even though they aren't listed here.
  // `$` anchors the rule (Google and Bing honour it): a bare "/events/new" is a PREFIX rule and
  // would also hide every public event whose slug starts with "new" (SCAN-654). The `?` arm keeps
  // the composer's own query forms (?circle=, ?space=, ?duplicate=) out of the index.
  "/events/new$",
  "/events/new?",
  // THE FILTER COMBINATIONS (SCAN-1273). /events and /discover/spaces carry their filters in the
  // query string, as plain links: category x date x energy x format x price x sort on one, subject x
  // sort x page on the other. Every combination is the same listing re-sorted, canonical to the
  // bare path, but a crawler has to FETCH each one to learn that. Measured on production
  // 2026-11-19: of 3,000 URLs a link-following crawl reached, 958 were /events filter views and 68
  // were /discover/spaces ones, a third of the crawl spent on pages that can never be indexed.
  // The trailing `?` walls the query forms only. The bare listings stay crawlable, and so does
  // everything beneath them (/events/<slug>, /discover/spaces/<type>): each event and Space is
  // reached through app/sitemap.ts and the city and category hubs, not through a filter.
  "/events?",
  // The light public frame a signed-out /events renders through (PERF-045). proxy.ts rewrites to it, so
  // its own address is never linked; it canonicals to /events.
  "/events-public",
  "/discover/spaces?",
  // App-shell TWINS of canonical /discover surfaces — these pages canonical to
  // /discover/journeys (and /partners to /discover/spaces), so keep crawlers off the twins to stop them cannibalizing
  // the canonicals. (/discover/* is NOT disallowed.) NOTE: the four marketplace indexes —
  // /store, /market, /housing, /classifieds — are deliberately NOT listed, but only so a
  // PREFIX rule on any of the four does not catch the /<vertical>/<id> detail URLs beneath
  // them. Those detail pages are self-canonical + indexable (Product / Accommodation schema)
  // and are what app/sitemap.ts advertises. The indexes themselves are members-only
  // (lib/nav/public-detail-routes.ts allows the detail patterns alone): an anonymous visitor
  // or crawler fetching /store or /market gets a 307 to /, so they are not crawl hubs. Detail
  // pages are discovered through app/sitemap.ts and the Space shop pages (SCAN-786).
  "/partners",
  "/journeys",
  // Support tickets are a member page: signed out, /support goes home. The member nav that lists it can
  // render on a public listing, so keep crawlers from spending a fetch on the bounce (SCAN-1276). Exact
  // path plus subtree, never a bare prefix, which would also wall the public /support-chat.
  "/support$",
  "/support/",
  // /spaces/directory is the app-shell twin of the canonical /discover/spaces (it canonicals there),
  // so keep crawlers off it. NOT a blanket "/spaces" rule: the /spaces/<slug> Space profile pages are
  // self-canonical + indexable (LocalBusiness/Organization schema), which a "/spaces" rule would deindex.
  "/spaces/directory",
  "/messages",
  "/people",
  "/search",
  "/crew",
  // The Mindless timer. Added to PROTECTED_PATHS in the same change (LIVE-136) so a sign-in
  // triggered from the timer keeps the timer as its destination; a crawler reaching it only
  // gets the 307 to /sign-in, so it belongs here too.
  "/on-air",
  "/groups",
  "/profile",
  "/admin",
  "/onboarding",
  "/settings",
  // The /join SUBTREE (ADR-1090): the Funnel splashes and Circle invite tokens at /join/<slug>, and
  // /join/complete|preview. Same intent the pieces carried before the move — each splash sets per-page
  // noindex (formerly /beta/<slug>). The trailing slash walls the subtree only: /join itself is
  // crawlable on purpose (owner 2026-10-26) so Google can read its noindex and follow its links, which
  // a Disallow hides (a blocked page's noindex is never seen).
  "/join/",
  "/unsubscribe",
  "/manage-emails",
  // Capture funnel landing paths (warm-intro accept, check-in, unlock, exchange, event RSVP). Each page
  // already sets per-page noindex; disallowing here is belt-and-suspenders so crawlers never
  // spend budget on a single-use, token-gated URL.
  "/intro",
  "/checkin",
  "/unlock",
  "/exchange",
  "/rsvp",
  // One-time claim landings (operator outreach → the real owner claims their seeded
  // Space/listing/event). Same shape as the capture funnel above: token-gated, single-use,
  // and the Space one renders the SAME block body as the canonical /spaces/<slug> profile,
  // so an indexed copy would cannibalize it exactly like the /spaces/directory twin would.
  // The pages that render also carry their own noindex; /events/claim only ever redirects.
  "/spaces/claim/",
  "/listings/claim/",
  "/events/claim/",
  // QR splash landings (/q/<token>) and the QR lead scan/unsubscribe surface (/u/). Same
  // shape as the capture funnel: token-attributed, single-purpose 200s that would pollute
  // the index and the scan attribution if crawled. The splash HTML also carries its own
  // noindex meta (lib/qr/splash-render.ts), matching the belt-and-suspenders pattern above.
  "/q/",
  "/u/",
  // Member cards (LIVE-1282): the tap link a card holds (/c/<token>, a redirect) and the card face it
  // opens (/card/<token>, which carries its own noindex). Token-addressed, one person's card each.
  "/c/",
  "/card/",
  // Short share links (LIVE-1960): redirects to a public page that is indexed on its own address.
  "/s/",
  // THE SCRAPER TRAP (SEC-049). Every event page carries a hidden link here. A crawler that honours this
  // file (Googlebot, Bingbot, every AI engine below) never fetches it, so search and AI citation are
  // untouched; a scraper that walks raw HTML and ignores this file gets its address refused on event pages
  // for a day. Must equal TRAP_PATH in lib/security/event-scrape-guard.ts (its test holds the two together).
  "/events/_all",
];

// AI answer engines and their crawlers. We name each one explicitly (allow "/",
// same disallow list as the wildcard) so every engine is unambiguously welcomed
// on public pages. AI citation is a primary acquisition channel (CONTENT-VOICE
// §8), so we opt in rather than rely on the "*" default: GPTBot (OpenAI training),
// OAI-SearchBot + ChatGPT-User (ChatGPT search / browsing), ClaudeBot + Claude-Web
// + Claude-User + Claude-SearchBot + anthropic-ai (Anthropic crawl / on-demand /
// search), PerplexityBot + Perplexity-User, Applebot + Applebot-Extended (Apple /
// Apple Intelligence), Google-Extended (Gemini / Vertex), Meta-ExternalAgent +
// Meta-ExternalFetcher (Meta AI), Amazonbot (Alexa/Rufus), DuckAssistBot
// (DuckDuckGo AI), and CCBot (Common Crawl, which many models train on).
const AI_BOTS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-Web",
  "Claude-User",
  "Claude-SearchBot",
  "anthropic-ai",
  "PerplexityBot",
  "Perplexity-User",
  "Applebot",
  "Applebot-Extended",
  "Google-Extended",
  "Meta-ExternalAgent",
  "Meta-ExternalFetcher",
  "Amazonbot",
  "DuckAssistBot",
  "CCBot",
  // SCAN-1561: Google's general fetcher and three more answer engines, named for the same reason.
  "GoogleOther",
  "MistralAI-User",
  "cohere-ai",
  "YouBot",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: DISALLOW },
      ...AI_BOTS.map((userAgent) => ({
        userAgent,
        allow: "/",
        disallow: DISALLOW,
      })),
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    // No `host` line (HYG-250). `Host:` is not part of the robots standard (RFC 9309): Google and Bing
    // ignore it and Search Console lists it as an unknown directive, and Yandex, the one engine that read
    // it, expected a bare host name, not the full URL this printed. The canonical host is already said
    // by every page's canonical link and by the sitemap's absolute URLs.
  };
}
