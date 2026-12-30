import { guides, limited, toolPath } from "@/components/frequency/site/pages/tools/offers";
import { claimedThemeIds } from "@/lib/theme/exclusives";
import { themePagePath } from "@/lib/themes/library";
import { themeKitTemplateSlugs } from "@/lib/themes/kit-pages";
import type { MetadataRoute } from "next";
import { resolveProfileSiteCanonical } from '@/lib/sites/profile-canonical'
import { SITE_URL } from "@/lib/site";
import { SITE_DESIGN } from "@/lib/theme/design";
import {
  getTopicalChannels,
  getPublicCircles,
  walkPublicCirclesPast,
  PUBLIC_CIRCLES_WALK_CAP,
  isTransientDiscoverError,
  isTransientDiscoverStatus,
} from "@/lib/discover";
import {
  listSitemapEventEntries,
  type SitemapEventEntry,
} from "@/lib/events/series-seo";
import { getSeriesDisplayConfig } from "@/lib/events/series-config";
import { listPublicJourneys, withoutSandboxJourneys } from "@/lib/journey-plans";
import { houseSpaceId } from "@/lib/courses/library";
import { courseHref, isCourse } from "@/lib/courses/tracks";
import { listPublicPractices } from "@/lib/practices";
import {
  DISCOVERY_FETCH_LIMIT,
  listNetworkedSpaces,
  listNetworkedSpaceProfileTabs,
} from "@/lib/spaces/discovery";
import { listShopProducts, listMarketListings } from "@/lib/commerce/products";
import { listHousingListings } from "@/lib/listings/housing";
import { listListings as listClassifieds } from "@/lib/marketplace";
import { switchedOffAreas, type MarketArea } from "@/lib/marketplace/visibility";
import { listPublicShowsBySpace } from "@/lib/airwaves/shows";
import { DIRECTORY_TYPES } from "@/components/spaces/space-type";
import { createPublicClient } from "@/lib/supabase/public";
import { listPublishedSpotlightHandles } from "@/lib/spotlight/data";
import { getAllArticles, getAllCategories } from "@/lib/help/content";
import { getCityCategoryHubs } from "@/app/discover/events/_data";
import { listDiscoverCities } from "@/app/discover/cities/_towns";
import { meetsIndexFloor } from "@/lib/seo/index-floor";
import { listDensityCities } from "@/app/discover/cities/_data";
import { COMPARISONS, comparisonPath } from "@/lib/marketing/comparisons";
import { funnelSlugs } from "@/lib/marketing/funnel-config";
import { GUIDE_LAST_MODIFIED, pageLastModified } from "@/lib/seo/guide-dates";

// Organizer profiles (/discover/events/organizer/[handle]) — one URL per host with
// at least one upcoming PUBLIC event. Reads the redaction-safe RPC, which carries the
// same gate as the page itself (ADR-899), so this never submits a URL that renders its
// empty state: never a host whose only upcoming events are draft, removed, unlisted,
// demo, circle_only or private, or tenanted to a walled Space (Events B-4).
// Published Spotlight profiles (/spotlight/[handle]) — public when published. The
// published flag lives in profiles.meta (RLS-protected), so this reads server-side with
// the admin client; only the handle crosses out (never meta/contact/geo).
async function getSpotlightRoutes(): Promise<MetadataRoute.Sitemap> {
  try {
    const handles = await listPublishedSpotlightHandles(1000, { failClosed: true });
    return handles.map((handle) => ({
      url: `${SITE_URL}/spotlight/${handle}`,
      changeFrequency: "weekly" as const,
      priority: 0.5,
    }));
  } catch (err) {
    return failSection("spotlights", err);
  }
}

async function getOrganizerRoutes(): Promise<MetadataRoute.Sitemap> {
  try {
    const supabase = createPublicClient();
    const { data, error, status } = await supabase.rpc("public_organizer_handles", { _limit: 500 });
    if (error) {
      // Preserve both HTTP status and the PostgREST code for the shared classifier.
      throw Object.assign(new Error(error.message), error, { status });
    }
    if (!Array.isArray(data)) return [];
    return (data as { handle: string; next_starts: string | null }[]).map((h) => ({
      url: `${SITE_URL}/discover/events/organizer/${h.handle}`,
      // The RPC supplies the next event start, not a content modification timestamp.
      // Omit lastModified until a real organizer update time is available (SCAN-661).
      changeFrequency: "weekly" as const,
      priority: 0.6,
    }));
  } catch (err) {
    return failSection("organizers", err);
  }
}

// ── The commerce verticals are PAGED, and this is what still says when one is cut short ──
//
// Store, market, housing and classifieds used to be read with a bare row limit and no page behind
// it (SCAN-203): past 100 active listings in a vertical, the oldest dropped out of this file with
// only a log line. The three clamping readers still honour at most 100 rows a call, so the walk
// lives here and in the readers together (SCAN-1262):
//
//   · listShopProducts / listMarketListings (lib/commerce/products.ts), listHousingListings
//     (lib/listings/housing.ts) and listListings (lib/marketplace.ts) each take an `offset` now.
//     Naming one turns the read into a page: `.range()` over the same gates, ordered by `id` after
//     `created_at` so a row cannot sit on two pages. No migration; these are plain table reads.
//   · `walkCommercePages` below asks for COMMERCE_SITEMAP_CAP rows at a time until a page comes
//     back short, up to COMMERCE_SITEMAP_MAX_PAGES pages (COMMERCE_WALK_CAP rows a vertical).
//
// CIRCLES ARE PAGED THE SAME WAY (SCAN-1226). `public_circles` still ends
// `LIMIT GREATEST(1, LEAST(_limit, 200))`, so the walk lives in the reader: the first page is the
// same `getPublicCircles` read as before and `walkPublicCirclesPast` (lib/discover.ts), only when
// that page comes back full, asks `public_circles_page` (migration 20270346066000) for the rows
// after it. Its own ceiling is PUBLIC_CIRCLES_WALK_CAP.
//
// Two things can still cut a section short, and both are LOUD, because a fail-safe nobody can see
// fire is an invisible regression:
//   · the walk reaches its ceiling: `atCap` below logs it, once per section per render;
//   · a reader hands back a full page that holds nothing new (it ignored the offset): the walk
//     stops rather than read the same rows fifty times, and logs the section and the reader.
// Do not raise a number here to make either warning stop. COMMERCE_SITEMAP_CAP is the most rows
// the READERS return per call, and a bigger one changes nothing.

/** Rows per page on each commerce vertical (store / market / housing / classifieds). Matches the
 *  hard clamp inside those readers, the largest limit they will honour, so it is the page size
 *  of the walk and no longer the section's cap (SCAN-1262). */
const COMMERCE_SITEMAP_CAP = 100;

/** The most pages `walkCommercePages` reads for one vertical before it stops and `atCap` says so. */
const COMMERCE_SITEMAP_MAX_PAGES = 50;

/** The most rows one commerce vertical can put in the sitemap. A section holding this many has been cut short. */
const COMMERCE_WALK_CAP = COMMERCE_SITEMAP_CAP * COMMERCE_SITEMAP_MAX_PAGES;

/** The FIRST page of the public circles read: one call's ceiling in the `public_circles` RPC's own
 *  SQL (the same 200 as PUBLIC_CIRCLES_PAGE in lib/discover.ts). No longer the section's cap
 *  (SCAN-1226): `walkPublicCirclesPast` reads on from here. */
const CIRCLE_SITEMAP_CAP = 200;

/** Pass a section's rows through on the way to the map, and say so in the log when it came back
 *  full. Never throws and never alters the rows: the sitemap's job is to emit what it read. */
function atCap<T>(rows: T[], cap: number, section: string, reader: string): T[] {
  if (rows.length >= cap) {
    console.warn(
      `sitemap: ${section} returned ${rows.length} row(s) at its cap of ${cap} — URLs past the cap ` +
        `are being dropped silently. Page ${reader} (see the cap note in app/sitemap.ts).`,
    );
  }
  return rows;
}

/**
 * Every row of one commerce vertical, a page at a time (SCAN-1262). `read` is the vertical's own
 * reader, so each page carries the reader's gates and its failure contract: a transport failure on
 * any page throws and `sectionRead` abandons the regeneration, and a database answer resolves `[]`
 * inside the reader, with the reader's own log line, which ends the walk with the rows in hand.
 *
 * Keyed by id, because a listing published between two calls shifts every row after it down one
 * and the same row then opens the next page.
 */
async function walkCommercePages<T extends { id: string }>(
  section: string,
  reader: string,
  read: (page: { limit: number; offset: number }) => Promise<T[]>,
): Promise<T[]> {
  const all: T[] = [];
  const seen = new Set<string>();
  for (let page = 0; page < COMMERCE_SITEMAP_MAX_PAGES; page++) {
    const rows = await read({ limit: COMMERCE_SITEMAP_CAP, offset: page * COMMERCE_SITEMAP_CAP });
    const before = all.length;
    for (const row of rows) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      all.push(row);
    }
    if (rows.length < COMMERCE_SITEMAP_CAP) break;
    if (page > 0 && all.length === before) {
      // A full page with nothing new in it: the reader is not honouring the offset, so this
      // section is held at what one call returns and everything past it is missing.
      console.warn(
        `sitemap: ${section} returned ${all.length} row(s) at its cap of ${COMMERCE_SITEMAP_CAP} a page and ` +
          `the next page repeated them, so the walk stopped and URLs past it are being dropped. ` +
          `Page ${reader} (see the cap note in app/sitemap.ts).`,
      );
      break;
    }
  }
  return all;
}

/** A marketplace area an operator is holding back has no public listing pages, so none are advertised. */
async function heldBack<T>(area: MarketArea, read: () => Promise<T[]>): Promise<T[]> {
  return (await switchedOffAreas()).has(area) ? [] : read();
}

// ── A failed section read TELLS, and a transport failure KEEPS the last good copy (LIVE-329) ──
//
// Ten section reads below used to end in a bare catch returning []: a hiccup in one cost that vertical
// and nothing else, which is the right shape, but it fired in silence. Under a database window
// like 2026-09-14's (REST edge 503 for an hour, ADR-1328) a regeneration landing inside it
// shipped a sitemap with those sections EMPTY, `revalidate = 3600` cached it for the hour, and
// no log line said which section came back empty for a failure rather than for emptiness. That is
// the invisible-regression shape AGENTS.md names; `atCap` above is the same file doing it right.
//
// `sectionRead` is the one seam every fail-safe section goes through now, and it sorts a failure
// into two classes:
//   · TRANSIENT (the discover classifier says transport: fetch failed / ECONNRESET / a 5xx with no
//     PostgREST code, LIVE-327) logs one line and RETHROWS, so this regeneration fails as a whole.
//     Next keeps serving the last good copy of an ISR route whose regeneration throws (its App
//     Router ISR guide, "Handling uncaught exceptions": "the last successfully generated data will
//     continue to be served from the cache", and the response cache re-sets the previous entry
//     with a 30 s retry; measured against next/dist/server/response-cache in the LIVE-329 PR), so
//     an hour-long hole becomes a copy that is at worst an hour stale. A hollow 200 is the one
//     outcome a crawler cannot tell from the truth; a failed regeneration is not.
//   · DETERMINISTIC (a real PostgREST/Postgres code, a thrown bug) logs one line naming the
//     section and the error, and fails safe to [] for THAT section only, exactly as before.
//
// The classifier can only see what is THROWN. When this seam shipped (LIVE-329) every one of the
// ten readers resolved a supabase-js transport error into `[]` inside itself (`const { data } =
// await q; return data ?? []`, or an internal try/catch), so under the ADR-1328 window none of
// the ten catches could fire. LIVE-331 closed that one level down: each section reader now goes
// through `listReadFailClosed` (lib/discover.ts), which retries transport through the discover
// ladder and then THROWS `TransientReadError` with the supabase error on `cause` and the edge's
// status on `status`, exactly the shape `isTransientRead` below walks. A database answer still
// resolves `[]` inside the reader with its own log line, so this seam sees it as a healthy empty
// section, which is what it is. app/sitemap.test.ts drives one real reader through the mocked
// client to prove the throw arrives here.
//
// The TRANSIENT class throws this, so the outer catch around the dynamic block can rethrow it
// rather than degrade the whole sitemap to its static routes.
class SitemapTransientReadError extends Error {
  constructor(section: string, cause: unknown) {
    super(`sitemap: ${section} read failed on transport; regeneration abandoned`);
    this.name = "SitemapTransientReadError";
    this.cause = cause;
  }
}

/** The discover classifier, walked down the `cause` chain: a reader that wraps its supabase error
 *  (DiscoverReadError does) still reads as transport when the wrapped error does. */
function isTransientRead(err: unknown): boolean {
  let cur: unknown = err;
  for (let depth = 0; cur && typeof cur === "object" && depth < 5; depth++) {
    const e = cur as { status?: unknown; cause?: unknown };
    if (isTransientDiscoverError(cur) || isTransientDiscoverStatus(e.status, cur)) return true;
    cur = e.cause;
  }
  return false;
}

function describeError(err: unknown): string {
  if (err && typeof err === "object") {
    const e = err as { name?: unknown; code?: unknown; message?: unknown };
    const code = typeof e.code === "string" && e.code.trim() ? ` code=${e.code}` : "";
    const message = typeof e.message === "string" ? e.message : String(err);
    return `${typeof e.name === "string" ? e.name : "Error"}${code}: ${message}`;
  }
  return String(err);
}

/** Sort one section's failure. Logs one line naming the section and the error either way; a
 *  transient one then rethrows so the regeneration fails and the last good copy stays, a
 *  deterministic one yields [] for that section. The catch blocks that cannot go through
 *  `sectionRead` (podcasts, profile tabs) call this directly, so every section speaks one way. */
function failSection<T>(section: string, err: unknown): T[] {
  if (isTransientRead(err)) {
    console.error(
      `sitemap: ${section} read failed on TRANSPORT (${describeError(err)}); abandoning this ` +
        `regeneration so the last good copy keeps serving instead of an hour-long hole.`,
      err,
    );
    throw new SitemapTransientReadError(section, err);
  }
  console.error(
    `sitemap: ${section} read failed (${describeError(err)}); emitting that section EMPTY in ` +
      `this copy and nothing else changes.`,
    err,
  );
  return [];
}

/** Await one section's read. A healthy read passes through untouched and logs nothing; a failed
 *  one goes through `failSection`. */
async function sectionRead<T>(section: string, read: Promise<T[]>): Promise<T[]> {
  try {
    return await read;
  } catch (err) {
    return failSection<T>(section, err);
  }
}

// Dynamic sitemap. Static marketing routes plus every public, redaction-safe
// /discover URL (topics, circles, events) pulled through the same column-safe
// RPCs the pages use. Authed app surfaces are excluded — they're robots-
// disallowed and only redirect to /sign-in.
export const revalidate = 3600;

/** An ISO instant that parses and is not in the future, or null. A lastmod ahead of the clock is
 *  the one value Google documents as grounds to distrust the field for the whole file (SCAN-661). */
function pastInstant(iso: string | undefined): string | null {
  if (typeof iso !== "string") return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) && ms <= Date.now() ? iso : null;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 },
    // /start MERGED into /join (2026-10-14): it 301s, so it is not listed. /join is the front door.
    // /the-lab and /vision MERGED into /about, /system into /features and /networks into /for/networks
    // (LIVE-2103, owner ruling 2026-11-03): each 301s, so none is listed.
    // Frequency-only pages (ADR-1737) are advertised only when the build wears Frequency. /stories is HIDDEN until
    // three real stories exist (owner ruling 2026-10-14): it 302s to /the-community, so it is not listed.
    ...(SITE_DESIGN === "frequency"
      ? ([
          { url: `${SITE_URL}/launch-your-business`, changeFrequency: "monthly", priority: 0.7 },
          { url: `${SITE_URL}/tools`, changeFrequency: "monthly", priority: 0.7 },
          { url: `${SITE_URL}/tools/mindmap`, changeFrequency: "monthly", priority: 0.7 },
          ...guides.filter(id => !limited(id)).map(id => ({
            url: SITE_URL + toolPath(id), changeFrequency: "monthly" as const, priority: 0.7,
          })),
          { url: `${SITE_URL}/tools/qr`, changeFrequency: "monthly", priority: 0.7 },
          { url: `${SITE_URL}/free-spotlight`, changeFrequency: "monthly", priority: 0.7 },
          { url: `${SITE_URL}/create-a-space`, changeFrequency: "monthly", priority: 0.7 },
          { url: `${SITE_URL}/launch-your-website`, changeFrequency: "monthly", priority: 0.7 },
          { url: `${SITE_URL}/email-marketing`, changeFrequency: "monthly", priority: 0.7 },
          // The host funnel (LIVE-3003): one event, or a weekly series.
          { url: `${SITE_URL}/post-your-event`, changeFrequency: "monthly", priority: 0.7 },
          { url: `${SITE_URL}/start-a-series`, changeFrequency: "monthly", priority: 0.7 },
          // /themes (LIVE-1460): the theme gallery.
          { url: `${SITE_URL}/themes`, changeFrequency: "monthly", priority: 0.6 },
          // /themes/nocturne (LIVE-1380): the Nocturne Theme Kit's feature page (it was /themes/midnight).
          { url: `${SITE_URL}/themes/nocturne`, changeFrequency: "monthly", priority: 0.5 },
          // /themes/designer (LIVE-1743): the Designer Theme Kit's feature page.
          { url: `${SITE_URL}/themes/designer`, changeFrequency: "monthly", priority: 0.5 },
          // /themes/new-world (LIVE-2065): the New World Theme Kit's feature page, public now that New World is offered in the pickers.
          { url: `${SITE_URL}/themes/new-world`, changeFrequency: "monthly", priority: 0.5 },
          // /themes/services (LIVE-1996): the Services theme's feature page, public now that Services is offered in the pickers.
          { url: `${SITE_URL}/themes/services`, changeFrequency: "monthly", priority: 0.5 },
          // /themes/cyberwitch (LIVE-2148): the CyberWitch Theme Kit's feature page, public now that CyberWitch is offered in the pickers.
          { url: `${SITE_URL}/themes/cyberwitch`, changeFrequency: "monthly", priority: 0.5 },
          // /themes/mindless (LIVE-2407): the Mindless theme's feature page, public now that Mindless is offered in the pickers.
          { url: `${SITE_URL}/themes/mindless`, changeFrequency: "monthly", priority: 0.5 },
          // /themes/free-human (LIVE-2430): the Honey theme's feature page.
          { url: `${SITE_URL}/themes/free-human`, changeFrequency: "monthly", priority: 0.5 },
          // /themes/travel (LIVE-3245, LIVE-3260): the Travel theme's feature page, public since Travel joined the pickers (LIVE-3437).
          { url: `${SITE_URL}/themes/travel`, changeFrequency: "monthly", priority: 0.5 },
          // /themes/[theme] (LIVE-1514): the other six themes' kit pages.
          // /themes/network (LIVE-1751): the Network Theme Kit's feature page.
          { url: `${SITE_URL}/themes/network`, changeFrequency: "monthly", priority: 0.5 },
          // /themes/temple (LIVE-1870): the Temple Theme Kit's feature page.
          { url: `${SITE_URL}/themes/temple`, changeFrequency: "monthly", priority: 0.5 },
          // Every other page the shared /themes/[theme] template renders (Bold, Wildheart, Craftsman, Co-Work, Celestial, ...),
          // read from the route's own list so a newly released theme is listed the day its page goes live (SCAN-1642).
          ...themeKitTemplateSlugs().filter((t) => t !== 'travel').map((t) => ({ url: `${SITE_URL}/themes/${t}`, changeFrequency: "monthly" as const, priority: 0.5 })),
        ] satisfies MetadataRoute.Sitemap)
      : []),
    { url: `${SITE_URL}/the-community`, lastModified: GUIDE_LAST_MODIFIED["the-community"], changeFrequency: "monthly", priority: 0.8 },
    // /the-quest MERGED into /features#f-zaps (owner ruling 2026-10-14): it 301s, so it is not listed.
    { url: `${SITE_URL}/about`, lastModified: GUIDE_LAST_MODIFIED["about"], changeFrequency: "monthly", priority: 0.7 },
    // /what-is-frequency MERGED into /about (SCAN-1017): it 308s, so it is not listed. About now carries
    // the explainer FAQ (FAQPage node) beside the founding narrative.
    // /beta is GONE (LIVE-251). It sold "Free during the beta" and a membership price
    // "when paid membership launches" for a window that closed on 2026-08-17, and under
    // the current model free is permanent, so the page's premise died with the window,
    // not just its dates. It also sat at priority 0.9, the second-highest URL on the
    // site, while nothing on the site linked to it. Removed here in the same change that
    // deleted app/(marketing)/beta/page.tsx, so this file never advertises a 404.
    { url: `${SITE_URL}/discover`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/discover/circles`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/discover/events`, changeFrequency: "daily", priority: 0.8 },
    // The community events index — the canonical public events listing (the /discover/events page
    // is a curated browse that links here).
    { url: `${SITE_URL}/events`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/discover/journeys`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/discover/topics`, changeFrequency: "weekly", priority: 0.8 },
    // /discover/partners MERGED into /discover/spaces (owner ruling 2026-10-14): both URLs 301, and the
    // partners are a section of the Spaces directory, so neither the index nor a partner is listed.
    { url: `${SITE_URL}/discover/practices`, changeFrequency: "weekly", priority: 0.8 },
    // Public Business Spaces directory — the indexable, no-rail twin of the in-app /spaces/directory (the
    // per-type hubs /discover/spaces/[type] are dynamic, below).
    { url: `${SITE_URL}/discover/spaces`, changeFrequency: "daily", priority: 0.8 },
    // The city hub (GE11-2): the density-ranked cities, then every live town. /discover/places merged
    // in here on 2026-10-14 (301), so this is the one browse-by-town index, at the priority the places
    // hub carried.
    { url: `${SITE_URL}/discover/cities`, changeFrequency: "daily", priority: 0.8 },
    // The North County hub (SCAN-1209): editorial and always indexable, so it is listed regardless of the
    // local index floor that keeps every per-town page out of this file until the town has activity.
    { url: `${SITE_URL}/north-county-san-diego`, lastModified: pageLastModified("north-county-san-diego"), changeFrequency: "monthly", priority: 0.8 },
    // Comparison ("alternative to X") hub + one page per named alternative
    // (GE11-1). The set is a static registry, so the per-page URLs are safe to
    // advertise here directly.
    { url: `${SITE_URL}/vs`, lastModified: pageLastModified("vs"), changeFrequency: "monthly", priority: 0.6 },
    ...COMPARISONS.map((c) => ({
      url: `${SITE_URL}${comparisonPath(c.slug)}`,
      lastModified: pageLastModified("vs"),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    // The entity Spaces directory (the networked profile network) + the indexable pricing page.
    { url: `${SITE_URL}/spaces`, lastModified: GUIDE_LAST_MODIFIED["spaces"], changeFrequency: "daily", priority: 0.8 },
    // The llms.txt pair. Convention-probing agents find these by path, but anything that
    // discovers URLs from the sitemap did not — they were reachable only by guessing.
    // Deliberately NOT advertised via a robots.txt directive: `Llms:` is not part of the
    // robots grammar and a strict parser can discard the rest of the block after it.
    { url: `${SITE_URL}/llms.txt`, changeFrequency: "weekly", priority: 0.5 },
    { url: `${SITE_URL}/llms-full.txt`, changeFrequency: "weekly", priority: 0.5 },
    // 🔴 /pricing outranks every guide (LIVE-256). It sat at 0.6, BELOW the 0.7 SEO pillar
    // pages, while being the page that answers the one question a prospect asks out loud and
    // the page every answer engine quotes our money model from. It is now the highest-priority
    // URL after the home page.
    { url: `${SITE_URL}/pricing`, lastModified: pageLastModified("pricing"), changeFrequency: "monthly", priority: 0.9 },
    // /features exists only under the Frequency design (DAWN answers 404, see its page.tsx), so it is
    // advertised only on a Frequency deploy. SITE_DESIGN is build-time, so this never varies per request.
    ...(SITE_DESIGN === "frequency"
      ? [{ url: `${SITE_URL}/features`, changeFrequency: "monthly" as const, priority: 0.7 }]
      : []),
    ...(SITE_DESIGN === "frequency"
      ? [{ url: `${SITE_URL}/for`, lastModified: pageLastModified("for"), changeFrequency: "monthly" as const, priority: 0.7 }]
      : []),
    // Operator funnel doors, /for/<niche> (ADR-591). A static registry (lib/marketing/funnel-config), so
    // the per-page URLs are safe to advertise here directly.
    ...funnelSlugs().map((slug) => ({
      url: `${SITE_URL}/for/${slug}`,
      lastModified: pageLastModified("for"),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    // SEO/AIO pillar pages (problem-aware entries: loneliness, adult friendship,
    // building community, life after the feed, always-wired stress, new-city
    // connection). Answer-first; Article + FAQ schema. These complete the five
    // Seeker pain clusters (CONTENT-VOICE §7a) with a pillar each.
    { url: `${SITE_URL}/loneliness`, lastModified: GUIDE_LAST_MODIFIED["loneliness"], changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/friendship-as-an-adult`, lastModified: GUIDE_LAST_MODIFIED["friendship-as-an-adult"], changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/how-to-build-community`, lastModified: GUIDE_LAST_MODIFIED["how-to-build-community"], changeFrequency: "monthly", priority: 0.7 },
    // The course library and the Business of Community sales page (LIVE-2354): the leader track's
    // next step after the build-community guide. Free courses, so they sit with the guides.
    { url: `${SITE_URL}/courses`, lastModified: pageLastModified("courses"), changeFrequency: "weekly", priority: 0.7 },
    { url: `${SITE_URL}/courses/business-of-community`, lastModified: pageLastModified("courses"), changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/launch-school`, lastModified: pageLastModified("courses"), changeFrequency: "weekly", priority: 0.7 },
    { url: `${SITE_URL}/mindless`, changeFrequency: "monthly", priority: 0.6 },
    // Leader-track pillar (CONTENT-VOICE §7b.2): the activation guide for the
    // natural connector — answer-first, HowTo + FAQ schema.
    { url: `${SITE_URL}/how-to-start-a-circle`, lastModified: GUIDE_LAST_MODIFIED["how-to-start-a-circle"], changeFrequency: "monthly", priority: 0.7 },
    // Seeker-track pillar (CONTENT-VOICE §7a): finding your people by shared
    // wavelength — answer-first, Article + FAQ schema.
    // Seeker-track pillar (CONTENT-VOICE §7a): closing the gap between wanting
    // connection and the daily default of staying in — answer-first, Article + FAQ schema.
    { url: `${SITE_URL}/how-to-be-more-social`, lastModified: GUIDE_LAST_MODIFIED["how-to-be-more-social"], changeFrequency: "monthly", priority: 0.7 },
    // Seeker-track pillar (CONTENT-VOICE §7a): a social life without drinking —
    // gather around an activity, not a bar. Answer-first, Article + FAQ schema.
    // Seeker-track pillar (CONTENT-VOICE §7a): reaching back to a friend you
    // drifted from — one warm message, one easy plan. Answer-first, HowTo + FAQ schema.
    // /tools-for-community-builders MERGED into /how-to-build-community (SCAN-1017): it 308s, so it is
    // not listed. The operator guide above carries the "four jobs" section now.
    // The four Pillar landing pages (fixed taxonomy — Mind · Body · Spirit · Expression).
    ...(["mind", "body", "spirit", "expression"] as const).map((slug) => ({
      url: `${SITE_URL}/discover/practices/pillar/${slug}`,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    // /sign-in is intentionally omitted: the page is robots noindex,nofollow, so
    // advertising it here would trigger "Submitted URL marked noindex" in Search Console.
    { url: `${SITE_URL}/privacy`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/terms`, changeFrequency: "yearly", priority: 0.3 },
    // The community guidelines (LIVE-723): the public rule set a report is judged against.
    { url: `${SITE_URL}/guidelines`, changeFrequency: "yearly", priority: 0.3 },
    // The accessibility statement: a dated, citable page of its own.
    { url: `${SITE_URL}/accessibility`, changeFrequency: "yearly", priority: 0.3 },
    // The Space email acceptable-use policy, live since LIVE-729 (ADR-1673): public reference like the two above.
    { url: `${SITE_URL}/space-email-policy`, changeFrequency: "yearly", priority: 0.3 },
    // /subscribe is a retention page, not a search landing (SCAN-1017): robots noindex,follow on the
    // page itself, so it is not listed (the confirm page is noindex + allowlisted in check-seo).
    { url: `${SITE_URL}/help`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${SITE_URL}/help/changelog`, changeFrequency: "weekly", priority: 0.5 },
  ];

  // Help center entries — filesystem-based, safe at build time.
  let helpRoutes: MetadataRoute.Sitemap = [];
  try {
    const [articles, categories] = await Promise.all([
      getAllArticles(),
      getAllCategories(),
    ]);

    // An article whose canonical is another page (a twin of a marketing guide, SCAN-673) is not a
    // URL this site asks crawlers to rank, so it stays out of the sitemap; the guide is already in.
    const articleRoutes: MetadataRoute.Sitemap = articles.filter((a) => !a.canonical).map((a) => ({
      url: `${SITE_URL}/help/${a.category}/${a.slug}`,
      ...((a.updated) ? { lastModified: new Date(a.updated) } : {}),
      changeFrequency: "weekly",
      priority: 0.5,
    }));

    // A category page is a list of its articles, so it last changed when its newest article did
    // (SCAN-1262). Every article counts, a canonical twin included: the category page lists it.
    // `updated` is a YYYY-MM-DD string, so the newest is the greatest; one that does not parse, or
    // sits ahead of the clock, is skipped, and a category with no dated article emits no lastmod
    // rather than an invented one (LIVE-197).
    const newestInCategory = new Map<string, string>();
    for (const a of articles) {
      if (!pastInstant(a.updated)) continue;
      const held = newestInCategory.get(a.category);
      if (!held || a.updated > held) newestInCategory.set(a.category, a.updated);
    }

    const categoryRoutes: MetadataRoute.Sitemap = categories.map((c) => {
      const newest = newestInCategory.get(c.slug);
      return {
        url: `${SITE_URL}/help/${c.slug}`,
        ...(newest ? { lastModified: new Date(newest) } : {}),
        changeFrequency: "weekly",
        priority: 0.4,
      };
    });

    helpRoutes = [...categoryRoutes, ...articleRoutes];
  } catch (err) {
    // Fall back gracefully; help content missing shouldn't break the sitemap. Filesystem, never
    // transport, so this is always the deterministic class: say so and carry on.
    console.error(
      `sitemap: help center read failed (${describeError(err)}); emitting that section EMPTY in this copy.`,
      err,
    );
  }

  // Best-effort dynamic entries: a deterministic data failure never breaks the sitemap, and a
  // transport failure never ships a hollow one (see the LIVE-329 note above `sectionRead`).
  let dynamicRoutes: MetadataRoute.Sitemap = [];
  let organizerRoutes: MetadataRoute.Sitemap = [];
  let spotlightRoutes: MetadataRoute.Sitemap = [];
  let hubRoutes: MetadataRoute.Sitemap = [];
  try {
    // How many dates past the series page get their own URL is the operator knob
    // (/admin/events > Repeating events), and it MUST be the same number the event page's robots
    // directive uses — a sitemap that advertises date three while that page says noindex is a
    // self-contradicting crawl signal. Read sequentially because it sizes the fold below; it is one
    // request-cached settings row, and it never throws (a failed read returns the shipped defaults).
    const { indexedOccurrences } = await getSeriesDisplayConfig();
    const [channels, circles, events, journeys, organizers, spotlights, hubs, practices, spaces, cities, shopProducts, marketListings, housingListings, classifieds] = await Promise.all([
      sectionRead("channels", getTopicalChannels({ failClosed: true })),
      // Paged (SCAN-1226): every public circle, 200 at a time. See the cap note above this function.
      sectionRead(
        "circles",
        getPublicCircles(CIRCLE_SITEMAP_CAP, { failClosed: true }).then((first) =>
          walkPublicCirclesPast(first, { failClosed: true }),
        ),
      ),
      // Event URLs, FOLDED per series (ADR-897). Before this, one weekly cowork series advertised
      // ~9 URLs and ~9 image entries and a daily one ~61, all with the same title and description,
      // out of a GLOBAL 200-row cap — so a single daily series could crowd real one-offs out of the
      // sitemap entirely. Now a series contributes its page plus the next `indexedOccurrences`
      // dates; the rest stay live and reachable but go noindex,follow on the page itself. The reader
      // also applies the full public gate directly, which is why it exists: for its first year the
      // public_events RPC gated nothing but is_cancelled + starts_at, so unlisted, draft and
      // moderator-removed events were advertised here. ADR-903 closed that at the RPC, but this
      // reader stays a direct table read — it needs the recurrence columns the RPC never projected.
      sectionRead("events", listSitemapEventEntries({ occurrences: indexedOccurrences, failClosed: true })),
      sectionRead("journeys", listPublicJourneys({ failClosed: true }).then(withoutSandboxJourneys)),
      getOrganizerRoutes(),
      getSpotlightRoutes(),
      // Each legacy reader opts into the shared fail-closed ladder for this sitemap.
      // Other callers retain their existing empty-on-error behavior.
      //
      // Every read below goes through `sectionRead`, which logs a failure by section and lets a
      // transport failure abandon the regeneration (see the note above the helper). Since LIVE-331
      // every reader in this chain reports a transport failure by THROWING, so the seam fires.
      //
      // City × category hubs — only pairs that actually have upcoming public
      // events (empty/low-value facets never get a URL, so they stay out of crawl).
      sectionRead("city x category event hubs", getCityCategoryHubs()),
      sectionRead("practices", listPublicPractices("top")),
      // Networked entity Spaces, via the same redaction-safe reader the directory uses. It returns
      // ONLY visibility='network', status='active' Spaces and excludes the root, so PRIVATE Spaces
      // are isolated OUT of the sitemap by construction (fail-safe to [] on a deterministic error).
      sectionRead("networked Spaces", listNetworkedSpaces()),
      // Browse-by-place city hubs — only cities with ≥1 public circle or upcoming event
      // (empty places never get a URL, so low-value facets stay out of crawl).
      sectionRead("discover places", listDiscoverCities()),
      // The four commerce verticals are PAGED (SCAN-1262, see the note above this function): every
      // active row, COMMERCE_SITEMAP_CAP at a time. Each fails safe to [] on a deterministic error,
      // so a hiccup in one costs that vertical and nothing else.
      //
      // Frequency Store products — platform-owned, ACTIVE only (the same gate /store/[id] renders on),
      // so a draft/archived item never enters the crawl.
      sectionRead("store products", walkCommercePages("store products", "listShopProducts", listShopProducts)),
      // Global Market listings (/market/[id]) — active + market-published maker/Space products only
      // (listMarketListings gates on both), so an unpublished item stays out.
      sectionRead("market listings", walkCommercePages("market listings", "listMarketListings", listMarketListings)),
      // Housing listings (/housing/[id]) — active only.
      sectionRead("housing listings", heldBack("housing", () => walkCommercePages("housing listings", "listHousingListings", listHousingListings))),
      // Classifieds (/classifieds/[id]) — active market_listings only.
      sectionRead("classifieds", heldBack("market", () => walkCommercePages("classifieds", "listListings", listClassifieds))),
    ]);

    // ⚠️ Four reads above are CAPPED but were not wrapped in atCap(), so they dropped URLs
    // silently — the exact shape the cap note exists to prevent. The Spaces one matters most:
    // its 200-row array also sizes the /discover/spaces/[type] hubs (via the >= 3 threshold) and
    // EVERY podcast Show URL, so a truncation there quietly shrinks three sections. Wrapping is
    // observability only; no behaviour changes until a cap is actually reached.
    atCap(spaces, DISCOVERY_FETCH_LIMIT, "spaces", "listNetworkedSpaces");
    atCap(organizers, 500, "organizers", "public_organizer_handles");
    atCap(spotlights, 1000, "spotlights", "the spotlight read in getSpotlightRoutes");

    // Density-gated city landing pages (GE11-2) — ONLY cities above the density
    // threshold (lib/analytics/density) get a per-city landing URL, so thin/empty
    // city pages never enter the crawl. Fails safe to [] on a deterministic error.
    const densityCities = await sectionRead("density cities", listDensityCities());
    const densityCityRoutes: MetadataRoute.Sitemap = densityCities.map((c) => ({
      url: `${SITE_URL}/discover/cities/${c.slug}`,
      changeFrequency: "daily" as const,
      priority: 0.6,
    }));
    organizerRoutes = organizers;
    spotlightRoutes = spotlights;

    // Space profile roots. `lastModified` (LIVE-197) rides `spaces.updated_at`, which the discovery
    // reader now projects: Spaces are the entity with the most tabs behind them, so lastmod is the
    // one signal that tells a crawler which of ~20 profiles is worth re-fetching. It is OPTIONAL by
    // design — a row with no `updated_at` emits no `<lastmod>` rather than a synthesised one, because
    // an invented date is worse than none (Google demotes a whole sitemap's lastmod once it catches
    // one that lies). ⚠️ `spaces` has no set_updated_at trigger and most write paths do not stamp the
    // column, so today this is a FLOOR on freshness (often the row's creation time), not a precise
    // edit time; making it precise is a write-side change, not a sitemap one.
    const canonicalSites = new Map(spaces.map((space) => [space.slug, space.canonicalSite]))
    // Foreign-domain twins advertise themselves in their own sitemap. Do not submit their
    // Frequency aliases as competing canonicals in this host's sitemap.
    // A profile with nothing on it stays out (SCAN-1617, lib/seo/thin-space.ts); the page says noindex on the same rule.
    const spaceRoots = await Promise.all(spaces.filter((s) => !s.thin).map(async (s) => ({
      space: s, twin: await resolveProfileSiteCanonical(s.canonicalSite),
    })))
    const spaceRoutes: MetadataRoute.Sitemap = spaceRoots.filter(({ twin }) => twin === null).map(({ space: s }) => ({
      url: `${SITE_URL}/spaces/${s.slug}`,
      ...((s.updatedAt) ? { lastModified: new Date(s.updatedAt) } : {}),
      changeFrequency: "weekly" as const,
      priority: 0.6,
      // The Space's own operator-supplied cover, when set (LIVE-207). `coverUrl` is already a URL
      // (`spaces.cover_image_url`), so no storage resolution is needed on this side.
      ...(s.coverUrl ? { images: [s.coverUrl] } : {}),
      // ⚠️ NO PER-SPACE OG CARD HERE, DELIBERATELY. This carried
      // `${SITE_URL}/spaces/<slug>/opengraph-image` until 2026-09-07, and that URL is not an
      // image: the per-Space card sits under the (main) route group, so Next serves it at a
      // hashed path, and the bare one falls through to the home page as 200 text/html. An image
      // sitemap advertising an HTML document is worse than none — Google fetches it, and nothing
      // on our side reports the mismatch. Naming the shared site card instead would be spam (one
      // image on every URL). Carrying each entity's REAL cover is the right answer and needs the
      // reader to project `cover_image_path` through the storage helper; that is LIVE-207.
    }));

    // Programmatic type hubs (/discover/spaces/[type]) — include ONLY types with enough networked
    // Spaces to clear the page's own index threshold, so we never advertise a noindex hub (matches
    // HUB_MIN_INDEX in app/discover/spaces/[type]/page.tsx).
    const spaceHubCounts = new Map<string, number>();
    for (const s of spaces) spaceHubCounts.set(s.type, (spaceHubCounts.get(s.type) ?? 0) + 1);
    const spaceHubRoutes: MetadataRoute.Sitemap = DIRECTORY_TYPES.filter(
      (t) => (spaceHubCounts.get(t.value) ?? 0) >= 3,
    ).map((t) => ({
      url: `${SITE_URL}/discover/spaces/${t.value}`,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }));

    const practiceRoutes: MetadataRoute.Sitemap = practices.map((p) => ({
      url: `${SITE_URL}/discover/practices/${p.slug ?? p.id}`,
      changeFrequency: "weekly" as const,
      priority: 0.5,
    }));

    // One town template since /discover/places merged into /discover/cities (2026-10-14): a density
    // city is already listed above (densityCityRoutes), so a town is added here only when it is NOT a
    // density city, and the same URL is never listed twice (SCAN-656's dedup, now by set membership
    // over one path). The density slug and the town slug are the same `citySlug(name)` form.
    const densitySlugs = new Set(densityCities.map((c) => c.slug));
    // THE LOCAL INDEX FLOOR (LIVE-807): a town page is advertised only when it says index, the
    // same rule its robots meta reads (app/discover/cities/[citySlug]/page.tsx). The summary carries no Space count (a Space never creates
    // a place URL on its own), so the sitemap asks the Event half of the floor.
    const placeRoutes: MetadataRoute.Sitemap = cities
      .filter((c) => !densitySlugs.has(c.slug))
      .filter((c) => meetsIndexFloor({ upcomingEvents: c.eventCount }))
      .map((c) => ({
      url: `${SITE_URL}/discover/cities/${c.slug}`,
      changeFrequency: "daily" as const,
      priority: 0.6,
    }));

    hubRoutes = hubs
      .filter((h) => meetsIndexFloor({ upcomingEvents: h.events.length }))
      .map((h) => ({
      url: `${SITE_URL}/discover/events/in/${h.citySlug}/${h.category.slug}`,
      changeFrequency: "daily" as const,
      priority: 0.6,
    }));

    const topicRoutes: MetadataRoute.Sitemap = channels.map((c) => ({
      url: `${SITE_URL}/discover/topics/${c.slug}`,
      changeFrequency: "weekly",
      priority: 0.7,
    }));

    const circleRoutes: MetadataRoute.Sitemap = atCap(
      circles,
      PUBLIC_CIRCLES_WALK_CAP,
      "circles",
      "walkPublicCirclesPast further (PUBLIC_CIRCLES_MAX_PAGES in lib/discover.ts)",
    ).map((c) => ({
      // The slug, not the uuid (LIVE-182). circles.slug is NOT NULL and public_circles has always
      // returned it; advertising the uuid froze a keyword-free URL into every citation and QR code.
      url: `${SITE_URL}/discover/circles/${c.slug ?? c.id}`,
      changeFrequency: "weekly",
      priority: 0.6,
    }));

    // Event dates retain the community day-floor series ordinal fold, then exclude actual ended
    // occurrences using the same end instant as page metadata (they go noindex,follow
    // on the page until pruned). The CANONICAL event URL is /events/<slug> (the discover detail
    // canonicalises here), so the sitemap points at it. A series' own page outranks its individual
    // dates, which is the ranking we want a crawler to infer: land a member on the series, not on
    // week three. (This comment promised "each entry carries the per-event OG image for the image
    // sitemap" until 2026-09-07; it did carry a URL, and that URL served HTML — see below.)
    const eventRoutes: MetadataRoute.Sitemap = (events as SitemapEventEntry[]).map((e) => ({
      url: `${SITE_URL}/events/${e.slug}`,
      // lastModified is the row's `updated_at` (SCAN-1184), never the start date (SCAN-661): a start
      // date is in the future for every upcoming event, and a future lastmod is what Google names as
      // grounds to ignore the field for the whole file. The same future guard applies here, so a
      // clock-skewed write still cannot poison the file; a missing stamp emits nothing (LIVE-197).
      ...(pastInstant(e.updatedAt) ? { lastModified: new Date(e.updatedAt as string) } : {}),
      changeFrequency: "daily",
      priority: e.isSeriesHome ? 0.8 : 0.7,
      // The event's own PUBLIC cover, when it has one (LIVE-207). A row with no uploaded cover
      // emits NO image rather than a placeholder or the shared site card — the same rule LIVE-197
      // applied to lastmod. The reader deliberately resolves only `cover_image_path`: the other two
      // artwork sources are signed URLs and would expire out from under the sitemap.
      ...(e.image ? { images: [e.image] } : {}),
    }));

    // ONE HOME PER COURSE (owner 2026-11-18): a Journey that is one of Frequency's courses is listed by its
    // /courses home and its free Week 1 page, never by /discover/journeys/<slug>, whose canonical points home.
    // The hand-built BOC page is already in the static list above.
    const hq = await houseSpaceId();
    const journeyRoutes: MetadataRoute.Sitemap = journeys.flatMap((j) => {
      const lastModified = j.updated_at ? { lastModified: new Date(j.updated_at) } : {};
      if (!isCourse({ ...j, category: j.category ?? null }, hq)) {
        return [{ url: `${SITE_URL}/discover/journeys/${j.slug}`, ...lastModified, changeFrequency: "weekly" as const, priority: 0.6 }];
      }
      const home = courseHref(j.slug);
      return [
        ...(home === `/courses/${j.slug}` ? [{ url: `${SITE_URL}${home}`, ...lastModified, changeFrequency: "weekly" as const, priority: 0.7 }] : []),
        { url: `${SITE_URL}/courses/${j.slug}/week-1`, ...lastModified, changeFrequency: "monthly" as const, priority: 0.6 },
      ];
    });

    // Frequency Store product detail pages (/store/[id]) — mirrors the spaceRoutes pattern; each
    // carries its first photo for the image sitemap when set.
    const storeRoutes: MetadataRoute.Sitemap = atCap(
      shopProducts,
      COMMERCE_WALK_CAP,
      "store products",
      "walkCommercePages further (COMMERCE_SITEMAP_MAX_PAGES in app/sitemap.ts)",
    )
      .map((p) => ({
        url: `${SITE_URL}/store/${p.id}`,
        ...((p.updatedAt) ? { lastModified: new Date(p.updatedAt) } : {}),
        changeFrequency: "weekly" as const,
        priority: 0.6,
        ...(p.images[0] ? { images: [p.images[0]] } : {}),
      }));

    // Marketplace listing detail pages — the active-only readers each page uses, so a
    // sold/closed/draft listing is isolated OUT of the sitemap by construction.
    const marketRoutes: MetadataRoute.Sitemap = atCap(
      marketListings,
      COMMERCE_WALK_CAP,
      "market listings",
      "walkCommercePages further (COMMERCE_SITEMAP_MAX_PAGES in app/sitemap.ts)",
    ).filter((p) => p.productKind !== 'journey').map((p) => ({
      url: `${SITE_URL}/market/${p.id}`,
      ...((p.updatedAt) ? { lastModified: new Date(p.updatedAt) } : {}),
      changeFrequency: "weekly" as const,
      priority: 0.5,
    }));

    const housingRoutes: MetadataRoute.Sitemap = atCap(
      housingListings,
      COMMERCE_WALK_CAP,
      "housing listings",
      "walkCommercePages further (COMMERCE_SITEMAP_MAX_PAGES in app/sitemap.ts)",
    ).map((l) => ({
      url: `${SITE_URL}/housing/${l.id}`,
      ...((l.updatedAt) ? { lastModified: new Date(l.updatedAt) } : {}),
      changeFrequency: "weekly" as const,
      priority: 0.5,
    }));

    const classifiedRoutes: MetadataRoute.Sitemap = atCap(
      classifieds,
      COMMERCE_WALK_CAP,
      "classifieds",
      "walkCommercePages further (COMMERCE_SITEMAP_MAX_PAGES in app/sitemap.ts)",
    ).map((l) => ({
      url: `${SITE_URL}/classifieds/${l.id}`,
      ...((l.updated_at) ? { lastModified: new Date(l.updated_at) } : {}),
      changeFrequency: "weekly" as const,
      priority: 0.5,
    }));

    // Podcast Show pages + the per-Space Shows index (/spaces/<slug>/podcasts[/<showSlug>]). Only
    // PUBLISHED, public-feed Shows are advertised (the same filter both podcast pages render, which
    // 404 otherwise), and the index is advertised only when a Space has ≥1 such Show — so an empty
    // podcasts index (which itself 404s) never enters the crawl.
    //
    // ONE grouped read for every Space, not one per Space (FINALIZE-PLAN §9.9). The old loop issued
    // a read per networked Space inside this route's degrading try/catch, so a slow database dropped
    // the entire podcast surface out of the index without a word. The batch is O(rows), not O(Spaces):
    // it pages at PostgREST's max_rows rather than passing a `.limit()` the server silently ignores,
    // so a network past 1000 public Shows still gets every URL. Failure behaviour is unchanged and
    // now lives in the reader: listPublicShowsBySpace returns an empty Map rather than throwing, so
    // a failure costs the podcast entries and nothing else in the sitemap. The emitted URL set is
    // pinned against the old per-Space loop in app/sitemap.test.ts.
    let podcastRoutes: MetadataRoute.Sitemap = [];
    try {
      const showsBySpace = await listPublicShowsBySpace(spaces.map((s) => s.id));
      podcastRoutes = spaces.flatMap((s) => {
        const shows = showsBySpace.get(s.id) ?? [];
        if (shows.length === 0) return [] as MetadataRoute.Sitemap;
        const index = {
          url: `${SITE_URL}/spaces/${s.slug}/podcasts`,
          changeFrequency: "weekly" as const,
          priority: 0.6,
        };
        const showEntries: MetadataRoute.Sitemap = shows.map((sh) => ({
          url: `${SITE_URL}/spaces/${s.slug}/podcasts/${sh.slug}`,
          ...((sh.updatedAt) ? { lastModified: new Date(sh.updatedAt) } : {}),
          changeFrequency: "weekly" as const,
          priority: 0.6,
        }));
        return [index, ...showEntries];
      });
    } catch (err) {
      podcastRoutes = failSection("podcasts", err);
    }

    // ── The public Space PROFILE TABS (LIVE-184) ────────────────────────────────────────────────
    //
    // Seven crawlable siblings live beside each Space profile — book, calendar, circles,
    // collaborators, reviews, shop and the operator's own custom pages. Every one stamps its own
    // canonical through `spaceProfileMetadata` and none of them is noindex, so all seven were
    // indexable and advertised NOWHERE: ~7 tabs x ~20 networked Spaces of URLs a crawler could only
    // reach by walking in from the profile, including the two (/shop, /calendar) carrying the
    // commercial and local-intent content an answer engine is actually looking for.
    //
    // The reader emits only the tabs a Space ACTUALLY HAS — each gated the way its own page (or, for
    // the pages that render an honest empty rather than 404ing, its nav entry) gates it — so an
    // empty tab never gets a URL. That is the same rule `podcastRoutes` above already follows.
    //
    // Priority 0.5, one step under the profile root's 0.6: a tab is a facet OF the profile, and the
    // ranking we want a crawler to infer is "land on the Space, not on its reviews list". They carry
    // the profile's own weak-but-honest lastmod (see the spaceRoutes note above).
    //
    // Fail-safe like every other section: the reader returns [] on any error, which costs the tabs
    // and nothing else in the sitemap.
    let spaceTabRoutes: MetadataRoute.Sitemap = [];
    try {
      // An operator's custom page slug is validated against `RESERVED_PAGE_SLUGS`, which blocks
      // `book` but NOT `podcasts` — and `/spaces/<slug>/podcasts` is a static sibling that wins the
      // routing and is already advertised above. So the tab entries are deduped against everything
      // this Space section has already emitted: one URL, advertised once, is the invariant the
      // "emits no duplicate URLs" test in app/sitemap.test.ts holds this file to.
      const already = new Set([...spaceRoutes, ...podcastRoutes].map((e) => e.url));
      const tabs = await listNetworkedSpaceProfileTabs();
      const canonicalTabs = await Promise.all(tabs.map(async (tab) => ({ tab, twin: await resolveProfileSiteCanonical(canonicalSites.get(tab.slug), tab.segment) })))
      spaceTabRoutes = canonicalTabs.filter(({ twin }) => twin === null)
        .map(({ tab: t }) => ({
          url: `${SITE_URL}/spaces/${t.slug}/${t.segment}`,
          ...((t.updatedAt) ? { lastModified: new Date(t.updatedAt) } : {}),
          changeFrequency: "weekly" as const,
          priority: 0.5,
        }))
        .filter((e) => !already.has(e.url));
    } catch (err) {
      spaceTabRoutes = failSection("Space profile tabs", err);
    }

    dynamicRoutes = [
      ...topicRoutes,
      ...circleRoutes,
      ...eventRoutes,
      ...hubRoutes,
      ...journeyRoutes,
      ...practiceRoutes,
      ...spaceRoutes,
      ...spaceTabRoutes,
      ...spaceHubRoutes,
      ...placeRoutes,
      ...densityCityRoutes,
      ...storeRoutes,
      ...marketRoutes,
      ...housingRoutes,
      ...classifiedRoutes,
      ...podcastRoutes,
    ];
  } catch (err) {
    // A transport failure must NOT be degraded here: `sectionRead` already logged it by section
    // and threw so this regeneration fails and the last good copy keeps serving. A raw transient
    // throw from one of the six unwrapped reads above gets the same treatment. Everything else is
    // the deterministic class: log it and fall back to the static routes, as this always did.
    if (isTransientRead(err)) {
      if (!(err instanceof SitemapTransientReadError)) {
        console.error(
          `sitemap: the dynamic block failed on TRANSPORT (${describeError(err)}); abandoning this ` +
            `regeneration so the last good copy keeps serving.`,
          err,
        );
      }
      throw err;
    }
    console.error(
      `sitemap: the dynamic block failed (${describeError(err)}); emitting the STATIC routes only in this copy.`,
      err,
    );
  }

  // A theme a Space bought outright is off sale and its page 404s (LIVE-4201), so it is not advertised either.
  const claimedPages = new Set([...(await claimedThemeIds())].map((id) => `${SITE_URL}${themePagePath(id)}`));
  const listed = claimedPages.size ? staticRoutes.filter((r) => !claimedPages.has(r.url)) : staticRoutes;
  return xmlSafe([...listed, ...helpRoutes, ...dynamicRoutes, ...organizerRoutes, ...spotlightRoutes]);
}

// Next's sitemap serializer writes <loc> and <image:loc> verbatim (resolve-route-data.js), so one
// '&' in an operator- or importer-supplied cover URL makes the whole file ill-formed XML and every
// URL in it unreadable (SCAN-785). Our own URLs carry no reserved characters; the images can.
const XML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
export function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => XML_ESCAPES[c]);
}
// Resolve source image paths against the configured public origin, never a request Host header.
// Preserve legitimate external CDNs; unsupported schemes and credential-bearing URLs are omitted.
function sitemapImageUrl(value: string): string | null {
  const input = value.trim()
  if (!input || /^[?#]/.test(input) || /[\u0000-\u001f\u007f]/.test(input)) return null
  try {
    const image = new URL(input, `${SITE_URL}/`)
    if (!['https:', 'http:'].includes(image.protocol) || image.username || image.password) return null
    image.hash = ''
    return image.href
  } catch { return null }
}
function xmlSafe(entries: MetadataRoute.Sitemap): MetadataRoute.Sitemap {
  return entries.map((e) => {
    const images = e.images?.map(sitemapImageUrl).filter((image): image is string => image !== null)
    return {
      ...e,
      url: escapeXml(e.url),
      ...(images ? { images: images.map(escapeXml) } : {}),
    }
  });
}
