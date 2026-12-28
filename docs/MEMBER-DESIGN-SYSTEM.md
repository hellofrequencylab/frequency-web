# Member Design System

The standard for every member-facing surface under `app/(main)/**` (the in-app
experience: feed, spaces, the Quest, profiles, messaging). The member sibling of
[`ADMIN-DESIGN-SYSTEM.md`](ADMIN-DESIGN-SYSTEM.md): same warm canvas-and-tiles bones,
tuned for a member instead of an operator. With the marketing language
([`DESIGN-LANGUAGE.md`](DESIGN-LANGUAGE.md)) and the admin spec, this is the third leg of
**one uniform site**. ADR-240.

> The kit is already ~85% adopted (the in-app overhaul, ADR-061/1046). This finishes and
> enforces it: composition, not reinvention. Voice + naming bind every word
> (docs/NAMING.md, docs/CONTENT-VOICE.md): no em dashes in member copy.

---

## 0. One site, three rooms

The whole site shares ONE token layer, ONE warm world, and ONE type face split into two
voices. The three contexts differ only in *register*:

| Room | Where | Register | Stats it shows |
|---|---|---|---|
| **Marketing** | `/`, `(marketing)/*` | Editorial: Anton heroes, ink↔light beats, photography. The pitch. | Gated social proof (counts), never operator data. |
| **Member app** | `(main)/*` (this doc) | Warm canvas + white tiles, content-led, gamified. The home. | **ONLY streaks + gamified stats** (§2). |
| **Admin** | `(main)/admin/*` | Warm canvas + white tiles, data-led. The workshop. | Operator KPIs, freshness, drill-downs. |

A member never sees an operator KPI; an operator's data never leaks into a member page.
The look is identical (tokens, type, tiles, charcoal ink); the *content* is what changes.

---

## 1. Principles (ranked)

1. **Design for the body, not the dashboard.** Lens words: *missed · exhale · home*. A
   member page leads with people, places, and what to do next, never a metrics wall.
2. **Content is the hero; tiles are the supporting cast.** The feed post, the circle, the
   person, the journey is the subject. White tiles carry the few numbers that matter
   (a member's standing), not the content itself.
3. **The only stats are gamified (§2).** Streaks, zaps, gems, season rank. If a number
   isn't part of the game, it doesn't get a tile on a primary page.
4. **Warm and legible.** Charcoal ink `#3D352A`, the type scale (§3), tabular numerals on
   game counts, semantic tokens only: no `text-[..px]` for content, no hardcoded hex.
5. **Compose, never author.** Every page is one of five templates (§4) filled with kit
   parts (§5). If a header, card, tab, or empty state is hand-rolled, it's wrong.
6. **No dead ends.** Every entity cross-links to its neighbors (event↔practice,
   profile↔circles, journey↔streak). Movement is the product.
7. **Calm motion, honest empty states, fast shell.** Transitions ≤300ms behind
   `motion-reduce`; every empty state teaches a next step; server-first with per-section
   `<Suspense>` so the shell paints instantly.
8. **Accessibility is AA.** Contrast ≥4.5:1 (≥3:1 large/non-text), visible focus, ≥24px
   targets, semantic structure.

---

## 2. The gamified-stat law (the member-specific rule)

**Primary member pages feature streaks and gamified stats only.** The member's "data" is
their standing in the Quest, nothing else.

- **The four counts:** **Zaps** (season currency), **Gems** (lifetime/spend), **Streak**
  (the flame + shields), **Season rank** (the badge). These are the *only* values that earn
  a stat tile, a `StatCard`, or a ~~`StreakStrip`~~ **`StreakMeter`** on a primary page.
  (⚠️ Corrected 2026-08-11: `StreakStrip` returns **zero** matches in the tree. The shipped
  primitive is `components/ui/streak-meter.tsx`, in **3** files.)
- **One source of truth for rank.** Rank tier, color, and label come from
  `lib/season-ranks.ts` (`SEASON_RANKS`), never a page-local `RANK_TIERS` (retire the copy
  in `people/[handle]`). Rank renders identically on the feed, crew home, profile, and
  leaderboard.
- **One standing component.** Promote a single **`StandingTiles`** (the crew home's
  Zaps/Rank/Streak/Gems grid) as THE way a member's standing renders anywhere it appears
  (feed JourneyBoard, profile, journey detail). Stop rendering the four counts three
  different ways across surfaces.
- **Counts are gamified, not analytical.** Member-side numbers carry a flame/zap/gem glyph
  and a warm tile, not a delta-vs-last-week or a drill-down (that's the admin register).
- **Everything else is content, not a stat.** Member/event/partner *counts* (e.g. "12
  members", "3 cities") are quiet context inline on a card, never a KPI tile. A page about
  a thing shows the thing, not a number about it.
- **Non-gamified surfaces show no stats.** Messaging, settings, capture/compose, discovery
  intentionally show zero stats. Leave them that way.

Mixed surfaces to fix (audit): `crew/leaderboard` (rank/zaps table is fine; drop any
non-game context stats), `partners` + `market` (partner/city/category counts → inline
context, not a StatStrip), `practices` "Your practices" (zap reward stays; retire the
hard-bordered row → `EntityCard`/RowCard).

---

## 3. Foundations

**Tokens**: the shared layer (`app/globals.css`). Ink warm charcoal `--color-text
#3D352A`; `muted`/`subtle` step down. `canvas` = page; `surface` (white) = tiles. Status +
game accents are semantic tokens only (`primary`/amber for zaps + chrome, the rank colors
from `season-ranks`, `success`/`warning`/`danger` for in-app status). Never hardcode hex.

> **Near-white room (2026-12-28, LIVE-4961).** On the Frequency design the member and admin
> rooms are cool near-white, not sand: the member skin wrapper (`[data-skin]`, day, outside
> Stage and night) turns the Commons ramp `--fq-sand-50/100/200` and `--fq-linen` into
> `#FBFCFD / #F2F5F8 / #E4EAEF / #FFFFFF`, the glass panel into white glass with a cool shadow,
> and the aura's peach haze and the orchid orb into sky and seaglass (`app/themes/frequency.css`,
> "NEAR-WHITE ROOM"). Texture comes only from the sky, aqua and seaglass wash, orbs and hero auras.
> Space websites keep the export sand (never set on `:root`). Literals inside the generated kit
> sheets are overridden from that file, never edited in `kit-*.css`.

**The two faces.** `font-display` (Anton, uppercase, tight) for big editorial moments + big
game numbers; `font-sans` (Nunito) for everything readable. (Marketing leans display; the
app leans sans, with display reserved for hero counts + section moments.)

**Type scale (in-app).** Page title via `PageHeading`; section `SectionHeader` `text-base
font-bold`; card title `text-lg font-bold` (or `EntityCard`'s); game value `font-display`
or `font-bold tabular-nums`; body `text-sm/text-base`; meta `text-xs text-subtle`. No
`text-[9/10/11px]` for content (retire `broadcast`'s `text-[9px]` date → `text-xs`).

**The grammar.** Headers + instructional copy on the **canvas**; content in cards and the
few **white tiles** that carry game stats. Radius **by ROLE, not by literal**: `rounded-card`
(cards/tiles/rows) · `rounded-control` (controls) · `rounded-pill` (chips/pills). One elevation
ladder (`shadow-sm` rest · `shadow-md`/`pop` lift).

> ⚠️ **Corrected 2026-08-11.** This paragraph used to name literals: ~~`rounded-2xl`
> (cards/tiles/rows) · `rounded-3xl` (feature/framed media) · `rounded-md` (chips)~~. **The role
> system is the grammar now**, and writing the literal is what the `literal-radius` ratchet
> counts (**2,450** live, `node scripts/check-adoption.mjs`).
>
> The literals are also no longer the values they were. #2077 re-anchored the roles to the
> steps: `--radius-control` 8px → **14px** and `--radius-card` 16px → **24px**
> (`app/globals.css:195-197`). So `rounded-2xl` is 16px while `rounded-card` is 24px, and a
> "value-identical" swap that was safe when this line was written is a visible resize today.
> Reach for the role and let the token move.

---

## 4. Page-template taxonomy

Every member surface maps to one of five shared templates (`@/components/templates`), plus
a Wizard pattern for onboarding. Compose the template + `PageHeading`; never hand-roll.

1. **Stream**: a flow of items (feed, broadcast). `PageHeading` + optional composer + the
   item flow. Game standing rides in the rail / JourneyBoard, not the stream body.
2. **Index**: a collection to browse (circles, channels, events, practices, journeys,
   people, market, partners, messages, search, library, crew lists). `PageHeading` + a
   filter toolbar (URL-as-state) + an `EntityCard`/`PersonCard` grid + `EmptyState`.
3. **Detail**: one entity (circle, channel, event, hub, nexus, program, profile, market
   listing, partner). A context band (identity, status, key facts, primary actions) +
   **underline tabs** (the one tab vocabulary) + body. Cross-link to neighbors.
4. **Dashboard**: the member's metric-led surface = **the Quest / Crew home**. The ONLY
   member dashboard, and it shows the gamified standing (§2), a next-best-action, and entry
   tiles into the game. (Operator dashboards live in admin.)
5. **Focus**: a centered, rail-less compose/edit/settings/takeover surface (events/new,
   edit forms, messages thread, on-air, settings, scan, claim landings).
6. **Wizard** (onboarding): a staged Focus surface with explicit "continue", a progress
   cue, and the celebration beat. The onboarding suite (`/onboarding/*`) is the only
   bespoke cluster left. Fold it onto Focus + this wizard pattern.

Rail is registered once per route in `lib/layout/page-chrome.ts` (`global`/`scoped`/`none`).
Pages never toggle it.

---

## 5. Component grammar (compose these)

- **`PageHeading`**: the one header (title · eyebrow · description · actions · back).
- **`EntityCard` / `PersonCard` / `RowCard`**: the browse cards. `EntityCard`/`PersonCard`
  for the grid (avatar/icon anchor · title · one-line context · description · meta);
  **`RowCard`** for dense list rows (offers, "your practices", discover) in link-row mode
  (whole row anchors, passive trailing chip) or actions mode (title links, controls sit
  right, never nested in an anchor). Every bespoke "circle/offer card" or "your-practices
  row" is retired onto these.
- **`SectionHeader`**: titled section within a page (title · count · action).
- **`UnderlineTabs`**: the ONE tab vocabulary for Detail (and any tabbed page: profile,
  search, network contacts, library, market). No pill/button tab variants anywhere.
- **`SegmentedControl` / `SegmentedLinks`** (`@/components/ui/segmented-control`, HYG-105, owner
  ruling 2026-09-22): the ONE view-switcher form, a segmented box. One bordered box, the options
  as segments flush inside it, the selected segment filled with the brand pair. Buttons with
  `aria-pressed` for an in-page state switch (the calendar views, the List rail, stacked), real
  links with `aria-current` for navigation (the Marketplace area nav). Pills are retired as a
  switcher: on a two-level browse surface the area box sits above and `UnderlineTabs` holds the
  second level, so the two grammars never stack (HYG-092). Never hand-roll a `<button>` whose
  selected state is a `bg-primary` fill; compose this.
- **Standing kit (game tiles):** **`StandingHero`** (the dashboard centerpiece: rank crest +
  the four counts as feature tiles + the climb ladder, §2; the member analog of the admin
  KPI hero, **5** files) · `StandingTiles` (the compact four-count render for the feed/rail,
  **4** files) · ~~`StreakStrip`~~ **`StreakMeter`** (flame + shields;
  `components/ui/streak-meter.tsx`, **3** files) · `StatCard` (a single game tile, **116**
  files) · `JourneyBoard` (the feed's graduated home, **3** files). Rank ALWAYS from
  `lib/season-ranks`. These are the only "tiles with numbers" a member sees.
  (Counts re-measured 2026-08-11 at `334c3ec`; they are greps, so re-run before quoting.)
- **`EmptyState`**: never a blank pane; teach the next step + one CTA. Fill the gaps
  (on-air/dispatches, library/review, support, some detail sub-pages).
- 📋 **`RoleActions`**: the resolver-fed header action menu (primary + overflow, gate-aware);
  replaces the ~60 inline role checks. ⚠️ **Corrected 2026-08-11: it does NOT exist and was
  never started.** `rg -l '\bRoleActions\b' app components lib` returns **zero** files, so
  "finish building it" mis-states the work as a tail when it is the whole build.
  [`REDESIGN-INAPP.md`](REDESIGN-INAPP.md) makes the same claim in six places (its §3 defect
  table, its kit table, and four sequencing rows) and is stale in the same direction. Treat this
  as unbuilt and unscheduled.
- **Chips/badges:** the tokenized `Pill`/`Badge`/`StatusChip` vocabulary; rank badges from
  `season-ranks`. No inline `bg-danger`/`bg-warning` hex on the profile.

---

## 6. Interaction, states, engagement

- **The Quest is the member's dashboard.** Streak (daily engine), zaps, gems, rank, the
  next-best-action, achievement celebration. Standing is glanceable on the feed and one tap
  away on Crew.
- **Cross-link everything.** Detail pages link down/across (hub→circles, event→practice,
  profile→circles, journey→streak, market listing→author profile).
- **States:** dimension-matched skeletons behind per-section `<Suspense>` (shell never
  blocks); empty states teach; errors are plain + recoverable; success is a quiet toast or
  a celebration beat (achievement unlock).
- **URL-as-state** for browse filters (network/library/market/search), so a filtered view
  is shareable.
- **Honor reduced motion**; keep the marketing parallax/motion to marketing.

---

## 7. The marketing boundary

Marketing keeps its editorial register (Anton heroes, ink beats, photography); it shares
the token layer but not the tile grammar. The seam is the splash → app transition
(sign-in/onboarding). Onboarding belongs to the **app** register (Focus + Wizard, §4), not
the marketing one, so the first in-app moment already feels like home. The marketing
unification backlog stays in `DESIGN-LANGUAGE.md`.

---

## 8. Rollout: SHIPPED (ADR-241)

What ADR-240 framed as a finishing pass became the full member visual redesign (the
owner's admin-style treatment). Run like admin: foundation first, then parallel agents per
cluster, each merged to production as it went green. Per-page definition of done held: on a
shared template; composes the kit (no bespoke header/card/tab/empty); canvas headers + white
tiles; warm type + tabular game numerals; tokens only; gamified-stat law (§2) honored;
states handled; AA.

| Phase | Cluster | Outcome |
|---|---|---|
| **0 · Foundation** | gamification | `StandingHero` built + flagship Quest home (#646). |
| **1 · Standing** | profile + feed | `StandingHero`/`StandingTiles` everywhere; rank unified on `season-ranks` (`RANK_TIERS` retired); four counts de-scattered (#648, #651). |
| **2 · Onboarding** | `/onboarding/*` | Folded onto Focus + the Wizard pattern (shipped earlier). |
| **3 · Browse parity** | circles/events/channels, network, library, market, partners | `IndexTemplate` + URL-as-state; `EntityCard`/`RowCard`; `UnderlineTabs`; §2 stat-strip cleanup (#649). |
| **4 · Detail parity** | market/[id], partners/[slug], journey detail, profile | `DetailTemplate` spine + cross-links (market→author, journey→author/streak, partner→city/scan) (#650, #652). |
| **5 · Polish sweep** | search, broadcast, messages | search→`UnderlineTabs`; `text-[9px]`→token; messages discover→`EntityCard` (#653). |

Deliberate exceptions (intentionally NOT folded): the chat-thread headers
(`messages/[id]`, `messages/r/[roomId]`) stay bespoke takeover chrome (like on-air);
`library`'s `LibraryCard` keeps its shell (two in-card controls `EntityCard` can't nest).

Do-not-touch (on-grammar): the five templates, `EntityCard`/`PersonCard`/`RowCard`/`StatCard`,
`StandingHero`/`StandingTiles`/**`StreakMeter`**/`JourneyBoard`.

> ⚠️ **Corrected 2026-08-11.** Two names in this list do not exist in the tree and cannot be
> "not touched": ~~`StreakStrip`~~ (the shipped primitive is `StreakMeter`,
> `components/ui/streak-meter.tsx`) and ~~`GamificationPanel`~~ (**zero** matches; nothing
> replaced it under a different name, so if the concept is still wanted it is a build). Both
> return 0 from `rg -l '\bNAME\b' app components lib`.

---

## 9. Sources

`ADMIN-DESIGN-SYSTEM.md` (the canvas+tile sibling) · `DESIGN-LANGUAGE.md` (marketing) ·
`REDESIGN-INAPP.md` (the in-app overhaul + kit) · `PAGE-FRAMEWORK.md` (the five templates +
chrome map) · `DESIGN.md` (the warm-editorial standard) · the member-surface audit
(session record). Same research base as the admin spec (Stripe/Linear/Vercel/Polaris/NN-g/
WCAG 2.2).
