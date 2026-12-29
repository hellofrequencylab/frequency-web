# The admin menu contract — one system, locked

**Status:** Locked 2026‑07‑06 (ADR‑553); **corrected 2026‑08‑04 (ADR‑927)** to describe what the code
actually does. This is the standard for the operator admin menu + admin rail. It is
**machine‑enforced** (`pnpm check:menu` + drift‑guard tests in CI), so it can't be silently
overwritten — including by an AI agent. Extend it; do not rewrite it.

> ⚠️ **What changed on 2026‑08‑04.** This doc used to claim three catalogs were the only module
> sources and that `check:menu` enforced it. Both were false. `APPS` composes **five** lanes from
> **four** registered catalogs plus one file‑local seed list, and **two per‑scope menus are hand‑declared
> in the rail** — which the old guard could not see, because it matched catalogs by the `*_MODULES`
> *name*. The guard has been rewritten to enforce the invariant by shape and structure, the real
> sources are listed below, and the hand‑declared menus are now **frozen debt** (§Frozen debt), not
> an unmentioned exception.

## The one rule

**Every operator admin surface — the in‑page rail ("Customize" / Edit) AND the `/manage`
console, for every scope — derives its menu from ONE place: the module catalogs.** No surface
hand‑rolls its own list. Said as the thing CI checks: **every menu row traces to a catalog row.**

## The registered catalogs (the only places a menu row is typed by hand)

| Catalog | File | Feeds | Gate |
| --- | --- | --- | --- |
| `SPACE_MODULES` | `lib/admin/modules/space-modules.ts` | the Space menu | `SpaceFunctionKey` + SpaceRole |
| `ADMIN_MODULES` | `lib/admin/modules/registry.ts` | every other scope (circle, hub, nexus, event, practice, channel, journey, global/account) | `Capability` |
| `LAYOUT_MODULES` | `lib/widgets/modules.ts` | the page/layout blocks (`PAGE_APPS`) | self‑gating blocks |
| `STUDIO_LEAVES` | `lib/nav/studio.ts` | the operator destinations (ADR‑848); `ADMIN_NAV` + `ADMIN_GROUPS` also derive from it | `web_role` staff axis |

Adding or changing a menu item = editing a row in one of these. That is the "little tweak" path:
safe, local, data‑only. `scripts/check-menu.mjs` holds the same list in `REGISTERED_CATALOGS`; the two
must agree, and CI fails if a registered catalog moves or stops exporting its symbol.

## How the surfaces resolve (never re‑implement these)

```
   SPACE_MODULES   ADMIN_MODULES   LAYOUT_MODULES   STUDIO_LEAVES   (ELEMENT_SEEDS ⚠️)
        │               │                │               │                │
        └───────────────┴──── lib/apps/catalog.ts ───────┴────────────────┘
                                    │
                            APPS  (the one App contract — FIVE lanes)
                                    │
          ┌─────────────────────────┴─────────────────────────┐
   RAIL:  appsForScope(scope, viewer, kind)          CONSOLE:  resolveSpaceMenu (space)
          (components/layout/settings-panel.tsx)               resolveEntityConsole (others)
                                                               (the /manage pages)
```

The five `APPS` lanes, and what each derives from — pinned in `APP_LANES` in `scripts/check-menu.mjs`,
so a sixth lane or a repointed lane fails the build until it is registered:

| Lane | Derives from | Status |
| --- | --- | --- |
| `EDITOR_APPS` | `ADMIN_MODULES` | ✅ registered catalog |
| `PAGE_APPS` | `LAYOUT_MODULES` | ✅ registered catalog |
| `SPACE_EDITOR_APPS` | `SPACE_MODULES` | ✅ registered catalog |
| `ADMIN_NAV_APPS` | `STUDIO_LEAVES` | ✅ registered catalog |
| `ELEMENT_APPS` | `ELEMENT_SEEDS` | ⚠️ a file‑local re‑declaration of `lib/library/element-catalog.ts`, drift‑guarded by `lib/apps/catalog.test.ts`. LP2 exports the source list and repoints the lane. |

- The **rail** is `appsForScope` over `APPS` — one path for every scope. **Do not touch its render
  machinery** (`settings-panel.tsx`, `lib/apps/*`, `components/layout/admin-bar/*`) to add a menu
  item; add a catalog row instead.
- The **Space console** resolves via `resolveSpaceMenu` (`lib/admin/modules/space-menu.ts`).
- The **entity consoles** (circle/hub/nexus/practice) resolve via `resolveEntityConsole`
  (`lib/admin/entity-console.ts`) → the same `appsForScope` the rail uses, rendered by the shared
  `EntityManageConsole` (`components/admin/modules/entity-manage-console.tsx`).
- **HOW a body loads is a different axis from WHAT is in the menu** (ADR‑1066, ADR‑1074). The rail
  resolves ids from the catalog and then mounts each inline body through `next/dynamic` — the
  catalog modules in `components/admin/modules/module-map.tsx` (a count that grows with the catalog;
  some ids compose several editors, so loaders outnumber map keys), the registry itself via
  `module-body.tsx`, and the five hand‑mounted `allExtraItems` bodies in `settings-panel.tsx`.
  `settings-panel.tsx` consults `module-ids.ts` (a `Set<string>`, no imports) to decide whether an id
  has a body at all, because that decision feeds the section count. None of that is a menu edit: no
  row was declared, moved, or renamed, and `pnpm check:menu` is unaffected. **Do not "tidy" those
  `dynamic()` calls into static imports** — `scripts/check-shell-weight.test.ts` fails by name if you
  do, and it costs every member on every page.
- **Route‑local hub sections are not catalogs.** The Space (`lib/admin/modules/space-hub.ts`), event
  (`app/(main)/events/[slug]/manage/hub.ts`, ADR‑828) and channel
  (`app/(main)/channels/[id]/manage/hub.ts`, ADR‑870) `?section=` registries are `{ key, label, blurb }`
  groupings over the catalogs, not module lists — they carry no destination and no renderer, and the
  guard's shape rule correctly ignores them. Each hub's Settings tab mounts the SAME catalog module the
  rail does; it never builds a parallel form.

## The consolidated IA (ADR‑1745, amended by ADR‑1746, 2026‑10‑14)

Both consoles follow one framework: **at most seven top‑level groups, at most seven links per group,
one canonical home per function, every surface within two clicks of the console home** (group, then
link). The member shell carries one door into each console; the console carries its own navigation.

**Operator console** (`ADMIN_NAV_SPECS` in `lib/nav/studio.ts`, rendered as `admin_header`):

| Section | Groups |
| --- | --- |
| Overview | (the `/admin` exec read) |
| Community | Spaces & groups · People · Activity · Trust & safety |
| Content | Library · Rewards · Assets (Loom Studio) |
| Growth | Acquisition (incl. QR Studio) · Onboarding (Funnels holds the Default Funnel as a tab) · Marketing |
| People & Messages | Engine · Audiences |
| Vera AI | Assistant · Intelligence |
| Platform | Today · Commerce (Market) · Accounts · Tools · Settings (every platform switch and configuration page: Menu, Pages, Page layout, Themes, Elements, Roles, Payments, Pricing, Text messages, Connections, Onboarding, AI) |

**Each link carries its own leaf's gate**, not its section's (this replaces ADR‑390's section stamp and
retires the reason ADR‑979 gave Loom Studio a section of its own). Every leaf states its page's gate:
the eleven `FROZEN_GATE_DEBT` rows were fixed on the catalog side (ADR‑1746), the list is empty, and
there is no per‑item `gate` override. `lib/menus/gates.test.ts` pins the sections, one place per href,
and that every `STUDIO_LEAVES` row is reachable.

**Tab families (SCAN‑1446).** Pages that do one job are ONE sidebar link with a tab strip on the page.
Declare it on the group's leaf refs in `ADMIN_NAV_SPECS`: the lead carries `family` (the link's name) and
`tab`; each other member carries `tabOf: '<lead leaf id>'` and `tab`. Every member stays a listed leaf with
its own address and gate, so the catalog, the dashboard and gate parity do not change. The sidebar folds
the family (`foldTabFamilies`), and each page renders `<AdminFamilyTabs page="/admin/…" />`, which lists
only the tabs the viewer can open. Families: Seeders (Businesses · Listings · Events), Market (Catalog · Orders · Reports · Disputes · Reviews), QR Studio (Codes · Scans), Practices (Library · Health), Circles (Circles · Templates), Verification (Partners · Non Profits, under Platform · Accounts), Vera (Config · Help gaps · AI Studio; the Vera page already draws these tabs itself), Marketing (Campaigns · Control panel · Automations · Nurture, under People & Messages; the three engine pages keep their /admin/marketing addresses and the marketing layout gate), Insights (Overview · Market read · Email · Deliverability · Density, under Vera AI; the Overview page keeps its own second row of tabs), Conversations (Inbox · Support tickets, under People & Messages), People (Contacts · Members, under People & Messages).

**One IA, three surfaces (ADR‑1746).** The `/admin` dashboard's sections (`ADMIN_GROUP_SPECS`) are
DERIVED from `ADMIN_NAV_SPECS`: the same seven, same order, same labels, each card bucketed under its
console group heading (People & Messages also lists the Roster, which the console reaches by its landing).
The member rail's Admin rows (`NAV_AREAS` in `lib/nav-areas.ts`) carry the same names: Overview,
Community, Content, Growth, People & Messages, Vera AI, Platform, with Market's row named Commerce (its
console group) under Platform. Keys are unchanged (`area_permissions` is keyed by them). The Default
Funnel is a tab of Funnels (`/pages/sequences?tab=default`); `/pages/splash` 301s there and has no
catalog row.

**Space console** (`SPACE_HUB_SECTIONS` in `lib/admin/modules/space-hub.ts` over `SPACE_MODULES`):
Home · Contacts · Email · Money · Content · Profile & Settings,
plus the website editor door. The sidebar (`spaceNavItems`, `components/frequency/admin/space-console.tsx`) reads
Today, Home, then **Your people** (Email, Messages, Contacts), **Your work** (Calendar, Projects, Content), Your
public pages, Money and reach (Money, Reach), Your Space (Check in, Profile & Settings) ([ADR-2051](DECISIONS.md)).
The Email row opens the Email app; Messages opens the one inbox; Reach holds QR codes, Your reach and Collective
listings. The phone bar is Today, Home, Email, Contacts, More. A row declares its tab in `SpaceModule.hub`; the tab's cards are its links.
Content holds six cards by default and eight once an owner switches on Airwaves and Loom
Studio (ADR‑796 advanced tools). "Your reach" sits on Marketing beside Reach, nested under the Reach box
(ADR‑1746, amending ADR‑1313's placement on Content).

## What is enforced, and how

**`pnpm check:menu`** (`scripts/check-menu.mjs`, CI step) enforces the invariant by **shape and
structure, not by name** — the old name‑only rule was satisfiable by renaming a variable:

| Rule | Scope | Fails when |
| --- | --- | --- |
| 1 · module‑catalog shape | repo‑wide, name‑blind | an array literal holds admin‑module‑shaped rows (a string‑literal `id`/`key` + ≥2 of `requiredCapability`/`deepLink`/`slot`/`render`/`surface`/`tier`/`placement`/`scopes`/`gate`) outside a registered catalog |
| 2 · legacy name floor | repo‑wide | a `const *_MODULES` outside the registered catalogs, or a retired registry (`SPACE_SURFACES` / `ENTITY_SURFACES`) returns |
| 3 · no hand‑declared menu | the menu‑resolution surface | a row with a string‑literal `label`/`title` plus a destination or renderer key is typed by hand — **ratcheted**: the per‑file count may hold or fall, never rise |
| 4 · the `APPS` lane manifest | `lib/apps/catalog.ts` | `APPS` composes an unregistered lane, a lane stops being a `<CATALOG>.map(...)` derivation, a lane is repointed, or a registered lane silently disappears |
| 5 · integrity | the guard itself | a registered catalog, a surface seed, or a frozen‑debt entry is moved, deleted, or stale — so the gate cannot be dodged by moving the thing it inspects |

The **menu‑resolution surface** (rule 3) is `components/layout/settings-panel.tsx`,
`components/layout/admin-bar/**`, `components/admin/modules/**`, `lib/apps/**`, `lib/admin/**`,
`lib/widgets/modules.ts`, **plus every `lib/` file those import directly** — so a hand‑rolled list
cannot escape by moving one file sideways. Two files the surface pulls in are classified `NOT_A_MENU`
with their real system named, never silently skipped: `lib/nav-areas.ts` (the **member** nav registry,
a different system per ADR‑868) and `lib/spotlight/theme.ts` (font stacks and theme presets).

**Drift‑guard tests** (vitest, CI) assert the console and rail resolve the **identical** module set per
scope: `lib/admin/modules/space-menu.test.ts` (Space), `lib/admin/entity-console.test.ts`
(circle/hub/nexus/practice). `scripts/check-menu.test.ts` locks the guard's own rules, including the
adversarial cases (rename the variable, move the list, add a lane).

**`AGENTS.md`** instructs any agent to extend the catalog, never rewrite the renderers.

### 🔴 What is NOT enforced

A hand‑rolled list declared **outside** the menu‑resolution surface **and** rendered directly by a page,
bypassing `APPS` and `appsForScope` entirely, is invisible to this guard. Widening the shape rule to all
of `app/**` produces dozens of false positives (filter chips, stat tiles, page tabs), which is a gate
nobody keeps. Green means "no menu row entered the admin rail or the consoles without a catalog row",
not "no page anywhere renders a list of links". The runtime drift‑guards cover the other half — "the
derivations diverged" — but only for the scopes they name.

## Frozen debt (⚠️ the contract is partly unenforced, on purpose and in the open)

Three hand‑declared menus exist today. They are **frozen, not forgiven**: `FROZEN_MENU_DEBT` in
`scripts/check-menu.mjs` records a per‑file row count that may **hold or fall, never rise**, and an entry
that falls to zero must be deleted (a stale entry fails the build, so the list cannot rot). Adding a row
to any of them fails CI exactly as a new hand‑rolled menu would.

| Site | Rows | Why it is still here | To retire it |
| --- | --- | --- | --- |
| `components/layout/settings-panel.tsx` — `allExtraItems` | 6 | Circle Quest, Page content, the Layout tuner (circle/event/practice) and the event Danger zone are mounted by hand into the rail. ADR‑886 already named this the wrong pattern ("Events mount `EventDangerZone` directly in `settings-panel.tsx` as an inline extra … `hub.danger`, `nexus.danger` and `journey.danger` all render from `ADMIN_MODULES` instead, and that is the pattern this follows"). | One `ADMIN_MODULES` row each, component moved into `MODULE_COMPONENTS`. **Owner call needed** on the three Layout rows: one component parameterised by page noun, gated on three different capabilities. |
| `lib/admin/rail-bank.ts` — `baseBank` | 13 | A `switch` over `scope.kind` returning literal quick‑link arrays for space / global+profile / circle / event / hub+nexus+practice / journey / channel. The second per‑scope menu ADR‑927 found. **OWN-058 (ruled 2026-09-08) raised 11 → 13** to admit the Circle and Event Settings doors; those modules already resolve through `hrefForEntitySurface`, and LIVE-237 retired the standalone `/settings` pages onto the Manage hub Settings tab. | Mint the rows with `placement: 'bank'` (ADR‑515 designed the path; ⚠️ **eight rows now carry `placement: 'bank'`** — this cell said "nothing opts in yet" until 2026-09-05, and `scripts/check-menu.mjs` had already corrected the same sentence on 2026-09-04) and delete `baseBank`. **Owner call needed**: it changes which quick links each scope shows, and several hrefs are DB‑id‑keyed rather than slug‑keyed. |
| `components/admin/modules/channel-settings-module.tsx` | 4 | Four hand‑typed links to the Channel Manage hub sections, duplicating `CHANNEL_HUB_SECTIONS`. Inside a catalog module body, so the *row* traces to a catalog row — but the list can drift from the hub it mirrors. | Render them from `CHANNEL_HUB_SECTIONS`. Mechanical; no product decision. |

## How to extend it (the supported ways)

- **Add / change a menu item:** edit the row in `SPACE_MODULES` or `ADMIN_MODULES` (label, icon,
  order, gate, group, `render`, `deepLink`). Both the rail and the console pick it up.
- **Add a scope:** register its modules in `ADMIN_MODULES` with `scopes: [...]`; the rail + console
  resolve it automatically. No new registry, no new renderer.
- **A genuinely new catalog** (rare): add its file + exported symbol to `REGISTERED_CATALOGS`, add its
  lane to `APP_LANES` in `scripts/check-menu.mjs`, and wire it into `APPS` (`lib/apps/catalog.ts`) as a
  `<CATALOG>.map(...)` lane so it flows through the one contract. Update the tables above in the same pass.
- **Something the guard flags that genuinely is not a menu:** classify the file in `NOT_A_MENU` **naming
  the system it belongs to**, or put `// menu-ok: <reason>` on the declaration line. Never grow
  `FROZEN_MENU_DEBT` — that list only shrinks, except the OWN-058 raise recorded in §Frozen debt.

## Frequency Space public navigation (owner decision, 2026-11-04)

The Frequency Space menu is **Home · Community · Calendar · Program**, with the existing
role-gated **Manage** control separate. The platform root tenant has no Community wall and omits
that destination. Primary links navigate to pages and never contain section fragments. Existing
functions remain reachable from contextual Home links and their existing direct addresses.

Program collects the Space's public Programs, Journeys and Practices. It lives at
`/spaces/<slug>/-/program`: the reserved `-` segment cannot be a custom profile-page slug, so an
existing `/spaces/<slug>/program` page is preserved. Catalog reads are bounded, tenant-filtered,
explicitly public/published and subject to the request client's RLS, even for owners. Unlisted
content remains reachable only through its existing authorized or curated surfaces.

The website keeps its independent custom pages, menu settings and plan entitlement. Stored menu
configuration and page documents are retained. Saved Space URL, dropdown and feature links retain their
existing plan and viewer gates as contextual Home links; website-only visibility stays website-only.
Changing the Frequency navigation does not migrate,
delete or overwrite them. The old role/function gates continue to determine contextual doors and
management access. Primary selection follows the current public section; a management workspace
never marks Home active at the same time.

## The Frequency Space inside the admin console (ADR-2027, 2026-12-15)

The branded Frequency Space (`hq`) is the admin console seen from outside. For platform staff its console rows are drawn as one place, **Frequency Space**, after Team in the admin rail (`frequencySpacePlace` in `components/frequency/admin/admin-console.tsx`, projected from `spaceNavItems`, so it types no row by hand). Its Projects, To-dos and Today redirect to the platform's own (`lib/spaces/frequency-face.ts`); its Calendar stays its own. Non-staff members of hq's team keep the ordinary Space console.

## Do not

- Do not hand‑roll a per‑scope menu array in a page/component — renaming the variable no longer helps.
- Do not reintroduce `ENTITY_SURFACES` / `SPACE_SURFACES` or any parallel "surfaces" registry.
- Do not add a menu item by editing the rail render (`settings-panel.tsx`) or a console page
  directly — edit the catalog.
- Do not rewrite the rail to "fix" a menu; the rail is the stable render, the catalog is the data.
- Do not raise a `FROZEN_MENU_DEBT` count to make a change fit. Migrate the site, or bring the product
  decision to the owner. The one recorded raise is OWN-058 (2026-09-08): Circle and Event Settings
  doors, 11 → 13. A later raise needs a new dated ruling.
