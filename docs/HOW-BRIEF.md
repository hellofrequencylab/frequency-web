# /build: the link-only partner pages

Status and open owner actions live in docs/BUILD-BACKLOG.json (rows LIVE-2323, LIVE-2344, LIVE-2345,
LIVE-2380), not here.

Every page Daniel shows a partner lives under `/build`. None is secret: each is shared by link, carries
`LINK_ONLY_ROBOTS` (`lib/seo/link-only.ts`: noindex, nofollow, noarchive, nosnippet, noimageindex), and is
kept out of `app/sitemap.ts`, the site nav and `app/robots.ts` DISALLOW (a blocked page's noindex is never read).

| URL | What it is | Source |
|---|---|---|
| `/build` | The library index: the viewer's shelves and cards | `app/(brief)/build/page.tsx`, rows in `build_categories` / `build_items` |
| `/build/vision` | The Frequency Vision, Encinitas: the whole plan in seven chapters | `app/(brief)/build/vision/` (generated, below) |
| `/build/system-map` | Interactive system map with Stage and Commons views | `app/(marketing)/build/system-map/` |
| `/build/how` | How Frequency works, and where the money comes from (the advisor brief) | `app/(brief)/build/how/` |
| `/build/facilities` | Frequency third spaces: the facilities vision | `app/(marketing)/build/facilities/page.tsx` |
| `/build/lab` | The Lab, the 2028 third-space plan | `app/(marketing)/build/lab/page.tsx` |
| `/build/governance` | Governance & Org Structure: Council, COO, Janitor, owners, personnel, open decisions | `app/(brief)/build/governance/` (generated, below) |
| `/build/founding` | The Fifth Seat, one page (ADR-2031): "What if we owned Frequency together?", how it works, the First 500, the five board seats, the season calculator, launch and questions. Words in `platform_settings` `build_founding_v2`. Governance shelf, item `founding` (sort 12). The old `/build/ownership` routes redirect here. | `app/(brief)/build/founding/` |
| `/build/governance/coo` | Chief Operating Officer, role and requirements, plus the PDF at `/downloads/frequency-coo-role-and-requirements.pdf` | `app/(brief)/build/governance/coo/` (generated) |
| `/build/governance/coo/job-description` | Frequency COO Job Description (owner copy verbatim, LIVE-3693), plus the PDF at `/downloads/frequency-coo-job-description.pdf`; Job descriptions shelf, item `coo-job` | `app/(brief)/build/governance/coo/job-description/` (built on the COO page shell) |

**Gated (LIVE-3691, owner 2026-12-13).** Every page here sits behind the library gate: `buildGate(slug)`
(`app/(brief)/build/_library/gate.tsx`) runs first and the page is force-dynamic. Sign in first. Invites and staff
access cover only standard pages listed in `lib/build-access/access.ts`. New pages default to private.
At `/admin/build-access` an admin can approve a specific account for Finance, Ownership, or one
individual page. The review roles have no invite links. Personnel pages require individual grants.
Check for overlapping grants when revoking access. Keep sensitive values out of Git and client bundles.
The server reads `build_access_grants` again on each request, including PDF downloads. Shelves and items are rows
(`build_categories`, `build_items`); the index lists only what the viewer holds, in the Stage chrome of
`app/(brief)/build/_library/library.css`. A page added under `/build` needs a `build_items` row and its gate call.

The old `/how`, `/facilities` and `/lab` 308 to their `/build` paths (`next.config.ts`), query included, so
a link already sent with `?r=` keeps its reader. **To add a page:** put it under `/build`, give it
`robots: LINK_ONLY_ROBOTS`, a `PrivatePageTracker` and a `buildGate` call, add its path to `PRIVATE_PAGES`, and add
its `build_items` row (from a migration or the admin page).

## /build/vision

Generated from the design canvas "The Frequency Vision - Encinitas" in the Frequency Facilities Project
(Claude Design). The canvas runs on a runtime that compiles its script at load, which the site's CSP does
not allow, so the port is: `vision-markup.tsx` (the canvas template turned into JSX, bindings intact),
`vision-data.ts` (the seven bands and their chapters), `vision.css` (the design-system token sheets from
`design_handoff/frequency/tokens` plus the canvas's own styles, scoped under `.vx-root`) and `vision-page.tsx`
(the canvas's logic, by hand: hash chapters `#/852` and `#/852/2`, the chapter mega menu, the header that
tightens on scroll, the marker on the frequency line). The canvas's invite gate, a wireframe mock that let
any code through, is not ported: the page is link-only. The three generated files say not to hand-edit:
change the canvas and regenerate. The canvas's uploaded photos could not be exported, so each photo slot
uses the same shoot already in `public/brand/frequency` and `public/images/site`. The opening date reads 2028
(owner, 2026-11-18), matching /build/facilities and /build/lab.

Headings (SCAN-1540): the canvas exports every title as a span, so the port carries real headings by hand and a
regeneration must keep them. The home hero line is the page's one `h1`, each of the seven band titles is an `h2`, a
chapter's title is `role="heading" aria-level={1}` (only one view renders at a time) and its section titles are `h2`.
`scripts/probes/scan-1540-vision-headings.mjs` fails if they are lost.

## /build/governance and /build/governance/coo

Generated from the "Governance & Org Structure" design handoff (Claude Design, 2026-12-13): the two preview
pages became `governance-html.ts` and `coo/coo-html.ts` (markup, served through `governance-doc.tsx`, which adds
the tablist and the rail's scroll-spy) and `governance.css` / `coo/coo.css` (the preview styles scoped under
`.gv-root` and `.gc-root`). Copy is verbatim from the handoff's `content/`. Regenerate rather than hand-edit;
the handoff's header and footer are swapped for /build ones, photos load from `public/brand/frequency/photos`
through `/_next/image`, and the Roadmap section is held back until its phase names exist (owner 2026-12-13).
"Talk to us" emails hello@frequencylocal.com. The COO PDF is a static file built by the handoff's
`pdf-source/build-pdf.sh`; if the COO copy changes, rebuild it there and replace
`public/downloads/frequency-coo-role-and-requirements.pdf`. It carries `X-Robots-Tag: noindex` (next.config.ts)
because it states the working valuation and buy-in terms.

# /build/how: the Frequency overview brief

A link-only page that explains how Frequency works and where the money comes from. It is written
for coaches, advisors and partners, and is shared by direct link only.

- **URL:** `https://frequencylocal.com/build/how` (`/how` 308s here)
- **Not indexed:** page-level `robots` metadata (noindex, nofollow, noarchive, nosnippet,
  noimageindex). It is deliberately **not** disallowed in `robots.txt`, because a blocked page's
  noindex is never read.
- **Not in the nav or sitemap:** it lives in the `app/(brief)` route group, outside `(marketing)`,
  with no SiteShell header, menu or footer. It is not listed in `lib/frequency/site-nav.ts` or
  `app/sitemap.ts`.

## Sharing it

Give each reader their own link, so you can see who read what:

```
https://frequencylocal.com/build/how?r=jane-coach
```

`r` is any short code you choose (letters, digits, `-` and `_`, up to 40 characters). It is kept
for that reader's visit and attached to every event they send. `utm_*` parameters are recorded
too.

## Files

| Path | What it is |
|---|---|
| `app/(brief)/layout.tsx` | Route group layout: self-hosted Unbounded, Hanken Grotesk and Fraunces italic |
| `app/(brief)/build/how/page.tsx` | Metadata (noindex) and a static render |
| `app/(brief)/build/how/how-brief.tsx` | Client component: mounts the brief, runs the calculators, rail and tracking |
| `app/(brief)/build/how/brief-html.ts` | **Generated** page markup. Do not hand-edit |
| `app/(brief)/build/how/brief.css` | **Generated** styles (design-system tokens plus the brief's own) |
| `app/(brief)/build/how/brief-motion.ts` | Side index rail, and the "Groups fade" loop that winds down when the reader stops scrolling |
| `lib/how/brief-tracker.ts` | Client tracker for every private page: batches events to the beacon |
| `lib/how/private-readers.ts` | Folds the events into readers and clicks for the admin view |
| `app/api/how/beacon/route.ts` | Anonymous event intake: consent and GPC checks, rate limit, writes via `track()` |
| `lib/how/brief-calc.ts` | Calculator maths, shared by the page and its tests |
| `lib/how/brief-events.ts` | Event names and batch validation |
| `public/how-assets/` | Logo, photos and program logos |

The markup and CSS are generated from the design canvas "Frequency Overview" (Claude artifact). To
change copy or layout, edit the design and regenerate. Hand edits to the generated files are
overwritten.

## Tracking

**All private pages.** The same tracker runs on every `/build` page (`PRIVATE_PAGES` in
`lib/how/brief-events.ts`). Every event carries `page`. The `?r=` code carries across the private pages
in one tab, so `frequencylocal.com/build/facilities?r=jane` followed by a click to `/build/lab` stays Jane. Clicks
are page-wide (every link, button and expander, header and footer included) and a form submit records
only the option picked, never what was typed. **See it at `/admin/growth#private-pages`** (the Private pages
section at the bottom of the Growth dashboard; not its own route, because the deploy sits at the 8 GB
build budget): one row per reader and the full click log.

Every event goes to `engagement_events` with `source = 'web'`, no profile (`actor_profile_id` is
null), and its details in `context`. Each event carries `sid` (one visit), `ref` (the `?r=` code)
and `page` (`'/build/how'` here; events from before the move say `'/how'`). Nothing is sent when the browser signals Global Privacy Control, or when the
visitor has declined analytics.

| Event | When | Key details |
|---|---|---|
| `how.view` | Page opened | `utm_*`, `referrer_host`, `device`, `tz`, `visit` (count on this browser) |
| `how.section_view` | A section reaches mid-screen | `section`, `idx`, `at_s` |
| `how.section_dwell` | A section leaves mid-screen | `section`, `ms` |
| `how.scroll_depth` | 25, 50, 75, 90, 100 percent | `pct` |
| `how.heartbeat` | Every 15s of engaged (visible, active) time | `engaged_s` |
| `how.calc_input` | A calculator slider settles | `calc`, `key`, `value` |
| `how.appendix_open` | An appendix item opens | `item` |
| `how.link_click` | Rail, nav, "next" or summary link used | `kind`, `target` |
| `how.copy` | Text copied | `section`, `chars` |
| `how.complete` | Reader reaches the closing section | `engaged_s` |
| `how.exit` | Page hidden or left | `engaged_s`, `max_pct`, `sections`, `calc_touches`, `total_s` |

Section views, scroll depth, completion and calculator use are also mirrored to GA4 when the
visitor allows Google analytics.

### Reading it

Who opened it, and how far they got:

```sql
select context->>'ref'                                    as reader,
       min(created_at)                                    as first_seen,
       count(distinct context->>'sid')                    as visits,
       max((context->>'engaged_s')::int)
         filter (where event_type = 'how.exit')           as best_engaged_s,
       max((context->>'max_pct')::int)
         filter (where event_type = 'how.exit')           as best_scroll_pct,
       bool_or(event_type = 'how.complete')               as finished
from engagement_events
where event_type like 'how.%'
group by 1
order by first_seen desc;
```

Time spent on each section for one reader:

```sql
select context->>'section' as section,
       round(sum((context->>'ms')::int) / 1000.0) as seconds
from engagement_events
where event_type = 'how.section_dwell' and context->>'ref' = 'jane-coach'
group by 1
order by seconds desc;
```

Which calculator inputs they tried:

```sql
select created_at, context->>'calc' as calc, context->>'key' as input, context->>'value' as value
from engagement_events
where event_type = 'how.calc_input' and context->>'ref' = 'jane-coach'
order by created_at;
```
