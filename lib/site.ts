import { LAUNCH_ON, LAUNCH_DAY_LABEL } from "@/lib/core/launch-dates";
import { headerTriggers, marketingFooterLinks } from "@/lib/nav/registry";
import { PLAN_STORY } from "@/lib/pricing/plan-story";

// Canonical site URL. Override per-environment with NEXT_PUBLIC_SITE_URL;
// falls back to the production apex so canonical/sitemap/OG stay correct even if
// the env var is missing in a deploy.
//
// ⚠️ THIS IS ONE OF A PAIR. NEXT_PUBLIC_APP_URL carries the same origin for the in-product links
// (auth callbacks, claim/invite/outreach URLs) and defaults to the same apex; NEXT_PUBLIC_SITE_URL
// is the public/canonical half (SEO, sitemap, robots, JSON-LD, email links) and is exported here so
// those callers share one value. Setting only ONE of the two is the failure mode — see the App
// block in .env.example, which documents the pair once (LIVE-169, 2026-09-06). Neither is being
// removed; the split is historical, not semantic.
export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ??
  "https://frequencylocal.com";

// The site OG card, as an absolute URL, and the ONE definition of it.
//
// `app/opengraph-image.jpg` is the static metadata file. The canonical URL below must keep its
// extension. A legacy bare `/opengraph-image` URL was still reported as a 404 in Search Console
// on 2026-11-29; `next.config.ts` permanently redirects that old address to this image.
// Per-entity metadata routes under route groups are hash-suffixed, so only this root static asset
// has a stable URL that can be named in structured data. `lib/jsonld.test.ts` checks that
// every same-origin image URL resolves to a real file on disk (LIVE-205, ADR-1220, SCAN-1559).
//
// ⚠️ A METADATA ROUTE CANNOT BE NAMED THIS WAY AT ALL. A per-entity card
// (`app/(public)/events/[slug]/opengraph-image.tsx`) sits under a route group, so Next appends a
// six-character hash derived from the parent path and the bare path is dead. Only a STATIC file at
// a non-grouped root has a URL stable enough to hardcode, which is why this constant names one and
// `lib/jsonld.test.ts` checks that same-origin image URLs resolve to real files on disk.
export const SITE_OG_IMAGE = `${SITE_URL}/opengraph-image.jpg`;

export const SITE_NAME = "Frequency";

// The two Open Graph keys every page's block must carry itself (SCAN-659): Next replaces a nested
// metadata object such as `openGraph` wholesale, so a page that sets its own block loses the root
// layout's og:site_name and og:locale unless it spreads these back in. Spread first, so a page can
// still override either.
export const OG_SITE = { siteName: SITE_NAME, locale: "en_US" } as const;
// The brand tagline, and the exact words under the mark in the logo lockup. No leading "The":
// NAMING.md §ADR-811 makes "Community Collective" the canonical descriptor for the platform, and
// the artwork sets it that way, so the lockup, the OG card, the <title> and llms.txt all agree.
// NOT to be confused with "The Community Collective" the TIER LADDER (also ADR-811) — that is a
// billing surface heading, a different name that keeps its article.
export const SITE_TAGLINE = "Community Collective";
// The plain sign-off; the logo descriptor above stays unchanged.
export const SITE_SIGNOFF = "Get people together. Do things on purpose.";
// The category line, one everywhere (owner ruling R1, LIVE-912). What Frequency IS in one breath,
// where SITE_TAGLINE is only the words under the mark. SITE_DESCRIPTION and llms.txt read it.
export const CATEGORY_LINE = "Local groups that keep meeting.";
// The root share card, for a public page that has no segment card of its own (SCAN-798). The file
// convention app/opengraph-image.jpg attaches ONLY to the root layout: Next replaces a child
// segment's `openGraph` wholesale, so a page that declares openGraph without `images` ships no
// og:image at all and previews as a bare text link. Spread this into that page's block. NEVER add
// it to a page that has (or inherits) an opengraph-image file: owning `images` suppresses that card
// (LIVE-141), which is why it is a separate constant and not part of OG_SITE.
export const ROOT_OG_IMAGES = [
  { url: SITE_OG_IMAGE, width: 1200, height: 630, alt: `${SITE_NAME} · ${SITE_TAGLINE}` },
];
// The site description: the root layout's default <meta> description, the Organization and WebSite
// JSON-LD `description`, and the llms-full.txt header. The home page has its own, which names the
// founding place (FREQUENCY_PAGE_SEO.home in lib/seo/frequency-pages.ts, SCAN-1206). It used to close on "a small, shrinking network-only take-rate", which is the
// rate-ladder framing ADR-1350 retired: the reason a business is here is not that the fee goes down.
// The three lines are READ from the leaf spine (lib/pricing/plan-story.ts, no imports of its own), so
// this sentence, the home hero and the crawler corpus cannot argue different models (PROG-R8,
// ADR-1499). Kept under the ~160 characters a search result shows (scripts/check-seo.mjs Scan E).
// The tagline is unchanged and the two OG `.alt.txt` files carry it; lib/og/root-card.test.ts pins
// that pairing, which is what CORE-MODEL §5 item 6.2 means by "move together".
// LIVE-912: it opens on the category line, "Local groups that keep meeting." (owner ruling R1,
// docs/LAUNCH-MARKETING-PLAN.md §3.2, amends ADR-944). "Community Collective" stays the logo lockup
// (SITE_TAGLINE above) and is no longer the category claim here.
export const SITE_DESCRIPTION =
  `${CATEGORY_LINE} Build community around Circles and Events. ${PLAN_STORY.linesFree}`;

// ── Unified site navigation ───────────────────────────────────────────────────
// One nav, used by every header (the in-app AppShell top bar, the marketing
// header, and the Discover/SiteHeader) via <PrimaryNav>. Two dropdowns:
//   • "Discover" — the live community (Circles / Events / Topics)
//   • "About"    — the mission + site pages (members get a mission-focused subset)
// `desc` powers the subtitle line in the dropdown panels.
type NavLink = { label: string; href: string; desc?: string }

// ── DISCOVER_NAV was retired here on 2026-08-25 (HYG-019). ───────────────────
// It was a hand-maintained list of the five /discover destinations, and the record
// (ADR-352 on the shared mega menu, plus the OPEN-THREADS B4 note) name it as a CONCEPT:
// "the shared community core", the surfaces the public menu and the in-app nav were
// meant to keep in sync.
//
// THE CONCEPT SURVIVES; ONLY ITS OBSOLETE IMPLEMENTATION IS GONE. Keeping two lists in
// sync was the job, and a SECOND hand-kept list is the weakest possible way to do it —
// it holds only while someone remembers to edit both. All five destinations are rows of
// the ONE nav registry below, which every header already projects, so they are now in
// sync by construction rather than by discipline. Its last renderer was the marketing
// phone sheet, which has projected the `header` menu since ADR-1118, so by 2026-08-24
// this export was tested and drawn by nothing.
//
// The five are still guarded, and more strictly than before: lib/site.test.ts asserts the
// registry itself reaches /discover, /discover/circles, /discover/events,
// /discover/journeys and /discover/topics. That test used to check a list nothing
// rendered; it now checks the list every header draws.

// The public header tabs, in nav order. LIVE-250 took this from six to four; LIVE-254
// grouped The Quest under The Community, so the TABS are The Community, Spaces, About.
// DERIVED from the ONE nav registry (lib/nav) — the public header TRIGGER nodes, in order
// — so this list, the header tabs (PUBLIC_MEGA_NAV), and the footer (MARKETING_NAV) all
// project a single source and cannot drift. Build / Practice / Spread were FOLDED into the
// primaries (their routes 308-redirect here), and the SEO articles (loneliness,
// friendship-as-an-adult, …) + /help stay off the nav. Each trigger node's `href` is its
// canonical tab landing, so the mapping is a straight projection.
//
// The flat marketing footer (MARKETING_NAV) is still SIX and is not a mirror of this list
// — the footer is the site map. lib/nav/registry.ts carries the derivation; do not restate
// the count here as a second place to get it wrong.
export const PRIMARY_NAV: NavLink[] = headerTriggers().map(({ node }) => ({
  label: node.label,
  href: node.href,
}));

// The mission / splash pages — shown as flat tabs beside the Discover dropdown,
// to VISITORS only. These are marketing/educational surfaces (the story, the
// game, the space, the community); they are deliberately NOT shown in-app, so the
// feed nav isn't cluttered with splash.
export const SITE_NAV: NavLink[] = PRIMARY_NAV;

// `SITE_NAV_MEMBER` was here: a bare `= PRIMARY_NAV` alias, left over from ADR-076, which set out to
// keep the "main menu" and the "feed menu" in sync minus splash. It ended up with zero importers —
// the left rail owns in-app nav, so members never read a top nav at all — and a second exported name
// for the same array is how two menus start to drift. Deleted 2026-08-25 (SCAN-501); the rule it
// encoded still holds and now has exactly one spelling, above.

// ── The public mega menu (the header nav) ─────────────────────────────────────
// The header is a MEGA MENU: the three tabs are the top-level triggers, and each can
// open a dropdown of sub-pages. A panel with `items` (one column of sub-pages) or
// `sections` (multi-column) renders as a disclosure trigger; a panel with only `href`
// renders as a plain link. LIVE-250 grouped Home and The Lab; LIVE-254 grouped The Quest
// into The Community. The plain-link branch below is kept, because it is what a future
// tab with no sub-pages needs. This is the FALLBACK
// for the DB-backed `header` surface (lib/menus): operators edit the LIVE menu in
// /admin/menu, adding pages and categories, and the live seed mirrors this shape.
// Copy carries no em or en dashes.
type MegaNavItem = { label: string; href: string; desc?: string };
type MegaNavGroup = { heading?: string; items: MegaNavItem[] };
type MegaNavFeatured = { title: string; desc: string; href: string; cta?: string };
type PublicMegaMenu = {
  label: string;
  /** A plain link (no dropdown). Used when the panel has no `items` and no `sections`. */
  href?: string;
  /** A single dropdown column of sub-pages. Renders the trigger as a disclosure. */
  items?: MegaNavItem[];
  /** Multi-column dropdown. Each group is one column (optional heading + items). */
  sections?: MegaNavGroup[];
  featured?: MegaNavFeatured;
};

// The three tabs as mega-menu triggers, in nav order. Every one opens a dropdown of
// sub-pages today (LIVE-250, then LIVE-254). DERIVED from the ONE nav registry
// (lib/nav → surface:'header' nodes: each parentless trigger + its parented sub-links),
// so this fallback, the DB `header` seed, and the live menu all project a single source
// and cannot drift. A trigger with sub-links becomes a dropdown panel (its `items`); a
// trigger with none stays a plain link carrying its href. Operators grow this in
// /admin/menu (that edits the same registry via the DB override layer).
export const PUBLIC_MEGA_NAV: PublicMegaMenu[] = headerTriggers().map(({ node, items }) =>
  items.length > 0
    ? {
        label: node.label,
        items: items.map((it) => ({
          label: it.label,
          href: it.href,
          ...(it.blurb ? { desc: it.blurb } : {}),
        })),
      }
    : { label: node.label, href: node.href },
);

// Flat list for the marketing footer — DERIVED from the registry's FLAT marketing
// surface:'footer' nodes (the six primary pages, same order — the footer is the site map
// and did NOT drop to four with the header), so the footer projects one
// source. (The member sitemap footer is a separate, column-grouped set of footer nodes;
// marketingFooterLinks() scopes this to the parentless marketing pages only.)
export const MARKETING_NAV: NavLink[] = marketingFooterLinks().map((node) => ({
  label: node.label,
  href: node.href,
  ...(node.blurb ? { desc: node.blurb } : {}),
}));

// THE SEEKER call to action, and the site-wide default because most public surfaces are
// seeker surfaces (the guides, /discover, the-community). The operator half is below. Clicking the
// primary opens the default Funnel induction directly (/join, the Funnels front door, ADR-1090;
// formerly /onboarding/beta, which now 308s here). Signed-out visitors get the cinematic
// welcome with sign-in embedded (app/join/(induction)/induction.tsx), not a cold
// sign-in form; after auth the route renders the full induction.
//
// 🔴 THE /beta MARKETING PAGE IS GONE (LIVE-251, 2026-09-09). It was kept as the campaign landing
// page for the Beta PROGRAM, and the program's window closed on 2026-08-17: it sold "Free during
// the beta" and a membership price "when paid membership launches", and under the current model
// free is permanent, so its premise died with the window rather than just its dates. These two
// constants KEEP their BETA_ names, on the beta_audit_log convention (NAMING.md §Funnels): a
// persisted identifier is not the feature's name, and renaming them would relabel every shared CTA
// on the site for nothing a reader can see.
// NOTE: changing BETA_CTA_LABEL re-labels every shared CTA site-wide (nav,
// hero, mid-page, close); page templates that bake the literal into a published DB
// doc need a re-publish to pick it up (see docs/DOCS-PROTOCOL.md + page-editor).
// OWNER RULING 2026-10-14 (amends ADR-1735/ADR-1197): the people CTA is "Find your Circle"
// everywhere, with "Host a Circle" for hosts and "Open your Space" for Spaces. It replaced
// "Find your people" (and "Join free" as a people CTA). The design site (lib/frequency/site-nav.ts)
// already said it; this makes the shared constant agree.
export const BETA_CTA_LABEL = "Find your Circle";
export const BETA_CTA_HREF = "/join";

/** The join door for a visitor who pressed Join ON a specific thing (a Circle, a Space, an event): the
 *  same /join, carrying `next` so the new member lands back on that thing instead of a bare Feed
 *  (LIVE-3432). /join re-validates `next` as a same-origin in-app path, so a bad value only drops it. */
export function betaJoinHrefFor(path: string): string {
  return path.startsWith('/') && !path.startsWith('//') ? `${BETA_CTA_HREF}?next=${encodeURIComponent(path)}` : BETA_CTA_HREF
}

// ── THE OPERATOR CALL TO ACTION ──────────────────────────────────────────────
// The rest of the approved set (ADR-1197, owner ruling 2026-09-04, re-worded by the owner ruling of
// 2026-10-14). A site can carry more than one verb; what it cannot carry is five for one entrance,
// invented per page. So the set is exactly three, each named for the reader it addresses, and
// lib/site.cta.test.ts fails a marketing surface that ships a fourth.
//
//   PEOPLE   (above)  "Find your Circle" -> /join  · the guides, /discover, the-community, about
//   HOSTS    (here)   "Start a Circle"   -> /join  · the host guides (how-to-start-a-circle; owner 2026-12-11)
//   SPACES   (here)   "Open your Space"  -> /join  · /pricing, /spaces, the /for/<niche> doors
//
// "Start free" was the Spaces verb until 2026-10-14; it survives only on plan cards, as a fact.
//
// ⚪ WHY THE SEEKER VERB MOVED OFF "Start a Circle". It was the hardest ask on the site and it was
// the DEFAULT under six SEO guides whose readers had just searched "how to make friends as an adult".
// Circles remain the mechanic every group runs on; they are simply not what a first-time reader is
// being asked to do. Owner directive, 2026-09-04: "start a circle does not have to be the primary
// thing. circles are what all the groups run on, but there doesn't have to be specific rules."
// (2026-10-14: the people verb is now "Find your Circle". "Find your people" stays as an eyebrow and a
// headline on the discover pages, where it is a description, not a button.)
export const OPERATOR_CTA_LABEL = "Open your Space";
/** The host verb (owner ruling 2026-10-14): for a reader who already gathers people. Same door.
 *  Owner 2026-12-11 (LIVE-3640, "The circle page button should say start a circle"): the verb is "Start a Circle"
 *  again, on the how-to-start-a-circle guide that carries it. This overrules the 2026-09-04 retirement below for
 *  the host verb only; the seeker verb stays "Find your Circle". */
export const HOST_CTA_LABEL = "Start a Circle";
// 🔴 THE SAME DOOR AS THE SEEKER'S, DELIBERATELY. The first version of this pointed at /pricing,
// which made the primary CTA on /pricing link to /pricing — a self-link on the hero AND the close
// of the page it sits on. Signup is signup: an operator needs an account before they can stand up
// a Space, so both readers walk through /join. What differs is the WORD, because the word is what
// tells a reader the page was written for them. Routing the two verbs to two destinations sounds
// tidier and produces self-links on exactly the pages that carry the operator verb.
// 2026-10-22 (owner): operator buttons skip the member sign-up. They open Create a Space; a signed-out
// visitor makes an account there and comes straight back (app/(main)/spaces/new/page.tsx).
export const OPERATOR_CTA_HREF = "/spaces/new";
/** A plan button's door: signup first, then straight into Create a Space. A signed-in member skips the
 *  sign-up and lands on the same form (app/join/(induction)/page.tsx honours `next`). Plan buttons used to
 *  point at the /spaces explainer, one more page between a visitor and the thing they asked for. */
export const OPERATOR_START_HREF = OPERATOR_CTA_HREF;
/** The same door with the plan the visitor clicked riding along as `?plan=<id>` on Create a Space (ids: free,
 *  business, collective, nonprofit, network). Create a Space may read it; nothing may depend on it. */
export function operatorStartHref(plan: string, extra: Record<string, string> = {}): string {
  const query = new URLSearchParams({ plan })
  // Hints the pricing calculator collects (the Space's name, what it will do). Create a Space reads them as
  // starting values only; an empty one is dropped so the link stays as short as the plain plan link.
  for (const [k, v] of Object.entries(extra)) if (v) query.set(k, v)
  return `${OPERATOR_CTA_HREF}?${query.toString()}`
}

/** THE NARROW-HEADER FORM, and the reason it exists (ADR-1197).
 *
 *  🔴 A HEADER IS NOT A HERO, and this is where that stops being a style opinion. The marketing
 *  header's CTA is `shrink-0 whitespace-nowrap`, so it cannot give; the wordmark is the bar's ONE
 *  designated give-way point (components/layout/header-fit.test.ts). Once the mark hits its floor,
 *  every extra pixel of label pushes the mobile menu button off the screen — and that button is the
 *  only navigation a signed-out visitor has below `md`.
 *
 *  Moving the seeker verb from "Start a Circle" (14 chars) to "Find your people" (16) did exactly
 *  that: `pr-compare` caught the menu button running 18px past a 320px viewport on /discover, at
 *  x 296→338. That file's header says a layout with one give-way point "cannot be broken by a
 *  longer CTA label". It can. It just takes a label long enough to spend the mark's whole budget
 *  first, which is a real limit rather than a refutation, and is now written down.
 *
 *  So the header shows this below `sm` and the full verb above it. The page heroes, where there is
 *  room, always show the full verb. This is a RENDERING accommodation, not a third approved label:
 *  it is deliberately audience-neutral, because the header is global chrome that rides seeker and
 *  operator pages alike.
 *
 *  2026-10-14: it read "Join free" until the owner retired that as a people CTA. "Get started" is the
 *  design site's own name for /join (lib/frequency/site-nav.ts), audience-neutral, and at 11 chars it is
 *  shorter than all three verbs and inside the 14-char phone budget (components/layout/header-fit.test.ts). */
export const CTA_LABEL_COMPACT = "Get started";

/** The approved set, for the guard and for anything that needs to iterate it. A marketing surface
 *  ships one of these three or it fails lib/site.cta.test.ts. `/join` keeps its own arrival word ("Come in"): it
 *  is the door itself, not a call to walk through it. */
export const APPROVED_CTA_LABELS = [BETA_CTA_LABEL, HOST_CTA_LABEL, OPERATOR_CTA_LABEL] as const;

// ── THE PAID STEP (owner ruling 2026-12-02, LIVE-2822) ──────────────────────
// Every marketing page ends on ONE paid membership step: "Join Crew" for a member, "See Founding Year
// pricing" for a host. Both go to /pricing, which reads the catalog, so neither label carries a price.
// They are not acquisition verbs (those stay the three above, the sign-up doors); they are the closer's
// one paid ask, so lib/site.cta.test.ts accepts them as a closer's primary and nothing else.
const CREW_CTA_LABEL = "Join Crew";
const FOUNDING_YEAR_CTA_LABEL = "See Founding Year pricing";
export const PAID_STEP_HREF = "/pricing";
export const PAID_STEP_CTA_LABELS = [CREW_CTA_LABEL, FOUNDING_YEAR_CTA_LABEL] as const;

// The lighter secondary path, paired beside the primary as a quiet text link (never
// a second button). For the Seeker who is not ready to host; routes into the same
// open induction, which branches by intent.
//
// ⚠️ THE WORD "just" WAS REMOVED (2026-09-03, ADR-1197). It read "or just join as a
// member", and it sat under every primary on the site — including the six SEO guides
// whose readers arrived from "how to make friends as an adult". CONTENT-VOICE §2a
// names the Seeker as reader one, and that sentence told reader one they were the
// lesser option in the same breath as inviting them. The path is quieter than the
// primary because it is a text link beside a button; the copy does not need to say so
// as well. Do not put it back.
export const BETA_CTA_SECONDARY_LABEL = "or join as a member";
export const BETA_CTA_SECONDARY_HREF = BETA_CTA_HREF;

// Org footer line. Donations / 501(c)(3) framework deferred — no fundraising
// language on the public site yet (see frequency-site-plan + org-status spec).
export const ORG_LEGAL_NAME = "Frequency Labs Holdings";
export const CONTACT_EMAIL = "hello@frequencylocal.com";

// Social-proof floor. Below this many members, public surfaces show qualitative
// "founding" framing instead of raw counts — a brand-new community showing
// "0 members" is actively anti-persuasive (STUDIO-REVIEW P0). Raise once real.
export const SOCIAL_PROOF_FLOOR = 25;
// Where the first community is taking root — used in founding-stage copy.
export const FOUNDING_PLACE = "North County San Diego";
// The public opening day. One constant: copy and structured data read it, nothing types the date.
export const OPENING_DATE_ISO = LAUNCH_ON;
export const OPENING_DATE_LABEL = `${LAUNCH_DAY_LABEL}, ${LAUNCH_ON.slice(0, 4)}`;
// The stage today (owner 2026-12-04: "we are in open Beta now"): the beta is open to anyone, so public copy says
// "open beta now" and gives April 1 only as the official launch, never as the day Frequency opens.
export const OPEN_BETA_LABEL = "Open beta now";
// Towns of the founding region, emitted as areaServed on the Organization node, listed in llms.txt, and the
// source of the /north-county-san-diego hub's town sections (SCAN-1209, SCAN-1212, SCAN-1226). Cardiff and
// Leucadia are neighbourhoods of Encinitas that people search by name; each carries a centroid in lib/maps/city-centroids.ts.
export const FOUNDING_CITIES = ["Oceanside", "Carlsbad", "Encinitas", "Cardiff", "Leucadia", "Solana Beach", "Del Mar", "Vista", "San Marcos", "Escondido"] as const;

// Canonical social profiles, emitted as the Organization node's `sameAs` (SCAN-205).
// This is an entity-disambiguation signal: it is how a search or answer engine confirms
// that this site and these accounts are ONE entity, which is a primary AIO lever
// (CONTENT-VOICE §8).
//
// ⚠️ ONLY add a profile the brand CONTROLS and that loads SIGNED-OUT. A `sameAs` URL that
// 404s, is private, or bounces to a login wall is a NEGATIVE identity signal, not a neutral
// one — four solid URLs beat six with a dead one. `organizationSchema` filters falsy entries
// and omits the key entirely when the list is empty, so removing one is safe.
export const SOCIAL_PROFILES = [
  "https://www.instagram.com/frequencylocal",
  "https://www.tiktok.com/@frequencylocal",
  "https://www.youtube.com/@frequencylocal",
];

/** The name a visitor reads for a profile URL in a footer link (LIVE-1135). A host this map does not
 *  know falls back to the bare hostname, so a newly added profile still renders, just unprettified. */
const SOCIAL_LABELS: Record<string, string> = {
  "instagram.com": "Instagram",
  "tiktok.com": "TikTok",
  "linkedin.com": "LinkedIn",
  "youtube.com": "YouTube",
  "facebook.com": "Facebook",
};
export function socialLabel(url: string): string {
  const host = new URL(url).hostname.replace(/^www\./, "");
  return SOCIAL_LABELS[host] ?? host;
}
