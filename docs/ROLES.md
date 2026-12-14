# Roles & access: the canonical model

> Source of truth for Frequency's role architecture. Mirrors the Notion "Roles &
> Community Map" (training view). Status: **design, not yet built** (the current code
> still uses the old global `community_role` enum incl. admin/janitor; build plan in
> [ONBOARDING-BUILD-LIST.md](ONBOARDING-BUILD-LIST.md) §11, decision in
> [DECISIONS.md](DECISIONS.md) ADR-163).

> ✅ **"Not yet built" above expired (checked 2026-09-04): the two-axis split SHIPPED** in `supabase/migrations/20260613000050_naming_canon_roles_split.sql` (ADR-208), and `lib/database.types.ts` carries `web_role` beside `community_role`. Names for every rank and role are locked in [NAMING.md](NAMING.md) §Roles; this doc is the model's rationale. Status lives in [`docs/BUILD-BACKLOG.json`](BUILD-BACKLOG.json).

## The shape: three independent systems + a billing entitlement

Access is the **union** of four orthogonal things. A person can hold a position in each
at once (e.g. a **Host** of one circle, a paid **Crew** member, a **Practitioner + Collaborator**,
and **Support** staff). Adding a role anywhere lights up its surfaces; nothing else changes.


| Layer | Answers | How you get it | Stored as | Stack? |
|---|---|---|---|---|
| **1 · Community** | how much do you steward, *where*? | community position | stewardship **edges** (role × place) | one per scope |
| **· Entitlement** | Member (free) or Crew (paid)? | self-serve billing | tier flag | n/a |
| **2 · Partners** | what are you here to do/sell? | **paid upgrade package** (sign up) | persona rows (multi-select) | yes, any combo |
| **3 · Admin** | what platform tooling do you run? | granted, top-down | super-ladder + capability matrix | one |

## The place tree + overlays

**Backbone (geographic spine):** **Nexus → Hub → Circle.** Nexus is the top community
unit; city/region grouping is `nexus_regions`. *(Outpost is no longer the top container.)*

**Overlays**, cross-link members & circles, two twins:
- **Channel**: the **online** topical overlay (links members & circles by interest).
- **Outpost**: the **in-person** twin: a local *clubhouse / Club* that forms **inside a
  Nexus**, cross-engages its Circles, and hosts the **primary local events**. Aspirationally
  housed in a **Frequency Lab** (a for-profit venue program). An Outpost exists with or
  without a Lab and "graduates" into one when it opens.

## System 1: Community (scoped stewardship ladder)

A role is a **stewardship edge** `(person · role · scope)`; the global level is *derived*
from the highest edge. These are the **management roles: extra work, layered on top of
membership.** Platform `admin`/`janitor` are **not** here (→ System 3), and **Crew is not a
rung here; it's the paid membership tier** (→ Entitlement).

| Role | Scope | Responsibility | Unlocks |
|---|---|---|---|
| 🌱 **Member** | global (base) | participate, show up, contribute | post/engage, RSVP, log practices, DM friends |
| 🔑 **Host** | a Circle | **admin-manages their own circle(s)** as host | manage circle page, set events, dispatch, `@everyone`, DM/group within the circle |
| 🧭 **Guide** | a Hub | **oversees a Hub of local circles** | manage all circles under them; `@hosts`; `@hub` dispatch + hub dashboard |
| 🌟 **Mentor** | a Nexus | **oversees the Guides' hubs** (a Nexus of hubs) | `@nexus`; deep Nexus admin dashboard |
| 📍 **Outpost Lead** | an Outpost *(overlay)* | convenes the local in-person community | runs the Outpost's events + calendar; cross-engages its Circles; usually also a Host/Guide/Mentor |

Broadcasts flow **downward by scope**: Mentor → Nexus · Guide → Hub · Host → Circle ·
Channel/Outpost lead → its members. **Management roles get the full member site** (they need it
to do the work). Access comes from the role, not from paying.

## Entitlement: Member (free) → Crew (paid) (billing axis)

The **membership** axis, orthogonal to every role. *"Everyone is part of the Crew on the paid
tier, that's the membership point."*

| Tier | Cost | Access |
|---|---|---|
| 🌱 **Member** *(free, default)* | $0 | The community and **the whole Quest**, including the Vault: earn Gems, spend them, compete. A few paid-only surfaces stay ✋ (Studio Overview, Connections, QR Studio). |
| 🚀 **Crew** *(paid membership)* | paid | **The full member site: no core feature is limited.** A lower fee on network-sourced sales, Vera without the daily cap, the badge, and the paid-only surfaces above. This is the membership. |

> 🔴 **The Vault left the ✋ column on 2026-09-09** ([ADR-1295](DECISIONS.md), `OWN-071`). The Quest is
> a side thing we all do together, and a member who earns Gems but can never spend them is not
> playing the same game as one who can. The `vault_cash_in` and `gamification_full` gates, the
> `canCashIn` predicate and the Vault's PAID_FULL matrix row all opened in one change. Crew is not
> the price of playing.

**Supporter is not a rung.** It was one, briefly. ADR-458 turned it into a pay-what-you-want
BADGE on Crew (`profiles.is_supporter`), ADR-878 took it off the sellable ladder, and on 2026-08-24
the owner retired the label outright: it left `EntitlementTier`, and `profiles.membership_tier`
CHECKs to exactly `free` / `crew`. A member who contributes beyond the membership still earns the
Supporter badge, which is recognition, not access. Retiring a rung is not retiring a way to give.

**Partner packages are separate paid upgrades** (a higher monthly rate for added services):
Practitioner · Collaborator · Business · Organization (→ System 2). Stored as `membership_tier`
(`free` → `crew`); paying for a partner package is its own persona + billing.

## System 2: Partners (self-serve account roles · multi-select hats)

Sign up → a feature suite + own dashboard. Verified where money moves. Stack any; they sit
on top of normal Community membership.

| Partner | Who | Unlocks | Money |
|---|---|---|---|
| 📣 **Collaborator** | influencers, authors, teachers, speakers **with an audience** | bring-your-audience tools; their Practices/Journeys in a **featured directory**; **influencer program** (rewards tied to their activity + gamification) | rewards only; no affiliate money, by owner ruling (ADR-1569) |
| 🧘 **Practitioner** | teachers, coaches and bodyworkers **running their own client network** (the Builders family, CONTENT-VOICE §2f) | **sell what they do** through the live money paths: **tickets** and **Market products** from any account (ADR-914), **paid bookings** and **memberships** from a Space, **Journeys** from a paid Space (ADR-1397). Re-scoped by [ADR-1675](DECISIONS.md) (LIVE-709): the old "paywalled Programs" promise named something nothing can sell | Stripe Connect (verified) |
| 🏪 **Business** | local businesses | business **listing** + network integration; **loyalty rewards**; **CRM**, **web builder**, deep business tools | payments + loyalty |
| 🏢 **Organization** | nonprofits / orgs | a full suite tied to whoever's tagged with the org: their own **branded Space website**, CRM, gamification, promotion | tenant billing |

**Verification ladder (P2.7, ADR-165).** A claim is a *request*, not an instant unlock:
`claimed` (pending review) → staff **verify** → `active` (suspend/reinstate as needed). A
persona's tools light up only once **verified/active**: a `profiles`-domain operator (or
janitor) runs the queue at `/admin/personas`. The per-persona **Stripe Connect** binding is
the money gate at `active` (stubbed until Connect is configured).

> ⚠️ **The white-label tenancy model below is UNDER REWORK** (owner, 2026-08-26). The `hookNetwork`
> surface it described is retired (ADR-1168) and **Hook is a separate app** the owner intends to
> embed, not the vehicle for Frequency's white-label tenants. The isolation PRINCIPLE stated here
> still holds; what is not yet decided is what the tenant *is*. Read the next three mentions of
> "Hook tenant" as "the tenant, vehicle TBD", not as a live design.

**Organization isolation rule.** An org runs its **own editable admin/staff roles inside its
Hook tenant**. On the main Frequency site that admin **does not bleed over**: org people are
Frequency participants *tied to* the org (an organizer is usually Crew, may also be Host/Guide/
Mentor). **Collaborator vs Practitioner** = *audience / personal-brand + affiliate* vs
*run-your-own-network + sell-what-you-do*.

## System 3: Admin (internal platform staff)

A small **super-ladder** at the top, then domain-scoped capability roles. The old community
`janitor`/`admin` live here now.

| Role | Access |
|---|---|
| 🛡️ **Janitor** | The mega role, **everything**: financials, destructive DB edits, sensitive owner features, role-granting, the permission grid. *(The joke: the highest role leads from service.)* |
| 🗝️ **Admin** | Almost everything: runs the platform, assigns roles below, **except** financials (write), destructive DB edits, sensitive owner features. |
| 🛠️ **Operations** | circles · channels · events · structure · members · moderation · QR *(financials read-only)* |
| 📈 **Marketing** | marketing · CRM · outreach · segments · growth |
| 💰 **Accounting** | billing · subscriptions · payouts *(members read-only)* |
| 🎧 **Support** | moderation · member assist · help gaps |
| 📊 **Analyst** | read-only across insights & analytics |

Everything below Admin is **specced under Admin** as domain-scoped capabilities.
Organizations get their **own** instance of this matrix, sandboxed to their tenant.

### Role dashboards on console Today (LIVE-3730)

Console Today (`/admin/today`) opens with a dashboard of cards above the to-dos. Which one a person lands
on is decided by `pickDashboard` (`lib/dashboards/config.ts`): their **pin**, else their **staff role**
(the `team_members` role; a `web_role` janitor reads as Owner and a site admin as Admin), else the
**default**. Owner and Admin can tab to every dashboard; everyone else sees their own and the default.

- **Cards** are code: `lib/dashboards/cards.ts` names and gates each one, and its panel lives under the
  same key in `components/dashboards/cards/`. A card with a `need` renders only for a role that holds that
  staff domain at that level, whatever dashboard it is on.
- **Dashboards and assignments** are data: one JSON value in `platform_settings` (key
  `console_dashboards`), read and written whole by `lib/dashboards/store.ts`. No migration to add, rename
  or re-card a dashboard. With no row stored, the three built-ins apply (Default, Janitor, COO).
- **Managed on `/admin/dashboards`** (Platform, Dashboards; `requireAdmin('admin')`): make, rename and
  delete dashboards, pick and order cards, set the default and each role's dashboard, and pin people by
  handle. `parseDashboardSet` runs on every read and write, so an unknown card or a dangling assignment
  never reaches the page.
- **The COO cards (LIVE-3747)** read the summary loader of their own page in `lib/ops/`, so a card and
  its page cannot disagree: `coo-scoreboard` (the six year-one goals, `loadGoalsSummary()`; it is the
  goals card), `coo-money`, `coo-hosts`, `coo-check-in`, `coo-grants`, `coo-budget`. Each card's `need`
  is its page's gate: Money and Budget need finance read, Host health needs community write, and Goals,
  the weekly check-in and Grants are Site Admin and up, which is the gate on Today itself. The built-in
  Operations role reads finance (owner 2026-12-14, LIVE-3840), so a COO on that role sees the Money and
  Budget pages and cards. A number a loader could not read prints
  "Not available", never a zero.
- **A stored set wins whole.** The first save on `/admin/dashboards` stores every dashboard. After that,
  a card added to a built-in default in code does not appear by itself; it is in the card picker.

## How it composes (one resolver)

```
access = union of
   each Community stewardship edge (scoped to its circle / hub / nexus / outpost)
   the Entitlement tier (free → crew)
   each active Partner persona
   the Admin role × its domains            (Frequency platform only)
   …inside a Hook tenant only:
   the Org's own scoped staff role         (never crosses to Frequency)
```

## Data model

| Layer | Store as |
|---|---|
| Community | **`stewardships`**: `profile_id, role(crew/host/guide/mentor/outpost_lead), scope_type(circle/hub/nexus/outpost), scope_id, state`. Member implicit via `memberships`; cache `community_level` for fast global gates. |
| Entitlement | membership/subscription flag: `tier(free/crew)` + game-claim state. |
| Partners | **`profile_personas`**: `profile_id, persona, state, stripe_account_id?, entity_id?` (multi-row). |
| Admin (platform) | **`team_members`**: `profile_id, staff_role` → domains via matrix; Janitor/Admin the super-tiers. |

**Granting admin (LIVE-3820).** Make someone an admin under **Staff roles** on `/admin/roles` (`setStaffRole` / `addStaffMember`). A staff Admin grant also sets `web_role` `'admin'` (and clearing or downgrading it sets an `'admin'` web_role back to `'none'`; Executive Admin and moderator are never touched there), and both are audit-logged as `staff_role.set`. The community pickers (`GRANTABLE_COMMUNITY_ROLES`) stop at mentor: the retired `'admin'`/`'janitor'` rungs open nothing, and `assignRole` refuses them with a pointer to Staff roles. Admins need two-step codes before `/admin` opens.
| Org (Hook) admin | **tenant-scoped** staff rows on the org's Hook instance, isolated; never read by the Frequency resolver. |
| Overlays | **`outposts`** `(nexus_id, lab_id?, place)` + **`labs`** (for-profit venues); members affiliate via join rows; events can scope to an outpost. |
| All | one **capability resolver** computing the union per request/context (extends ADR-017). |

## The access matrix (source of truth)

Encodes the owner's **Roles & Permissions** sheet (2026-06-08). Legend: **✅ full** ·
**✋ limited** (logged-out preview / free-tier or upgrade-gated / scoped partial) ·
**🚫 none**. Columns are the role & persona hats; access to a surface is the **most-open**
cell across every hat a person holds. *(The **Crew** column = the **paid membership tier**: the
✋→✅ jump is the Entitlement gate. Stewardship is the separate Host/Guide/Mentor ladder.)*

| Surface | Vis | Mbr | Crew | Host | Guide | Mntr | Coll | Prac | Biz | Org | Anl | Adm | Jan |
|---|:--:|:--:|:--:|:--:|:--:|:--:|:--:|:--:|:--:|:--:|:--:|:--:|:--:|
| **Community** |||||||||||||||
| Feed · Around You · Circles · Channels · Events · Marketplace | ✋ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Message Boards · People | 🚫 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **The Quest** |||||||||||||||
| Dashboard · Journeys · Practices · Library | ✋ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| The Vault | ✋ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Studio** |||||||||||||||
| Overview | ✋ | ✋ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Support (submit a request → full console) | ✋ | ✋ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Connections (Personal CRM) | 🚫 | ✋ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| CRM Pipeline (Business CRM) | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✋ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Website (hosted site builder) | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✋ | ✅ | ✅ | 🚫 | ✅ | ✅ |
| Growth Studio | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | ✅ | ✅ | ✅ | ✅ |
| Finances (Earnings & Commissions) | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | ✅ | ✅ | ✅ | 🚫 | ✅ | ✅ |
| QR Studio | 🚫 | ✋ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Platform** |||||||||||||||
| Status (Platform Dashboard) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Insight (Analytics) | 🚫 | 🚫 | 🚫 | ✋ | ✅ | ✅ | ✅ | ✋ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Vera AI | 🚫 | 🚫 | 🚫 | ✋ | ✅ | ✅ | 🚫 | ✋ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Hubs & Nexuses · Memberships · Pages | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | ✅ |
| Finances (Financial Dashboard) | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ |
| Settings (Site Settings) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

**How to read it, the structure that drives the build:**
- **One site for everyone.** All Community + Quest surfaces are ✅ for every member; Visitors get a
  ✋ preview (Message Boards 🚫). Nobody gets a *different* site; see the principle below.
- **✋ = the paid-membership gate.** Studio Overview, Connections (Personal CRM) and QR Studio are ✋
  for free Members and ✅ once paid → this is the **Entitlement** axis (Free → Crew). ⚠️ **The Vault
  is no longer one of them** (ADR-1295, 2026-09-09): every Quest surface, the Vault included, is ✅
  for any signed-in member.
- **Studio business block** (CRM Pipeline · Website · Growth · Finances) is the **Partners**
  surface: Business/Organization ✅, Practitioner ✋, Collaborator gets the Earnings view.
  ⚠️ **The Hook Network row is gone** (ADR-1168, owner ruling 2026-08-26). It was never built, and its
  function is **Website**: a Space's own branded site is the same thing. `website` already grants
  Business and Organization ✅, so nothing was lost. The NAME is also spoken for now: Hook is a
  separate app the owner intends to embed.
- **Platform management** (Hubs & Nexuses · Memberships · Pages) is **Admin/Janitor only**, and
  since ADR-2022 (2026-12-14) the **Financial Dashboard and Manage Spaces are Admin/Janitor too**:
  Admin has every Janitor setting except the top-role keys (granting or changing the Owner role, the
  Owner row of the grid, the staff two-step switch, acting on or as a Janitor's account), which read
  `isJanitorOnly`. ⚠️ *This centralizes structure management to Admin, stricter than
  today, where Host/Guide self-manage structure. Confirm (open decision).*
- **Insight & Vera AI stewardship:** **Host** gets a **limited** view (basic, circle-support); **Guide
  & Mentor get the full** deeper analytics. (Owner correction 2026-06-08: seniors get *more*, not
  less; the sheet's Guide/Mentor 🚫 was an oversight.)
- **Status + Settings** are universal.

> ✅ **Synced to the owner CSV (2026-06-08)** and locked by a full-grid conformance test
> (`lib/core/access-matrix-sheet.test.ts`, all 30 surfaces × 13 roles). The two deliberate
> deviations from the literal sheet are the Insight/Vera seniors-deeper correction above. **Outpost is
> intentionally out of scope** (owner direction): no Outpost column or surface yet.

## Unified-site principle (owner directive)

> "I want the site to be **exactly the same for everyone**, with different **functions and options**
> available for the different roles."

The site is **identical for everyone**: same shell, same pages, same navigation. Roles never get
different *destinations*; they get different **functions and options inside the shared surfaces**. A
Host opens the same circle page a Member does, just with extra controls on it. Therefore permissions
gate **capabilities within a surface**, not whole routes: the matrix above is read as *how much
function* (🚫 none / ✋ limited / ✅ full) each hat gets per surface, and the resolver returns that
**level** to the page so it can reveal the right controls. This supersedes "route gating + a separate
/admin world" with "one set of pages that progressively reveal function by capability."

## Migrations from today

- `community_role` global enum → **derived from `stewardships`** (keep a denormalized cache).
- `janitor`/`admin` → the **Admin system** (super-ladder), out of the community ladder.
- `crew` (entitlement) → the **Member / Crew** axis; **Crew stays** as the
  circle-stewardship role; `isCrew`/`/upgrade`/game-eligibility re-point to the entitlement.
- **Outpost** repurposed: city-container → in-person overlay inside a Nexus; drop the old
  `Outpost → Nexus` containment; add `outposts`/`labs` + `scope_type='outpost'` + Outpost Lead.

## Open decisions

- **Organization**: partner persona that carries tenancy, or its own tenant tier?
- Confirm the **Collaborator vs Practitioner** line.
- Does **Crew** get cross-Circle visibility by default? (today: Circle-anchored unless promoted.)
- Pin exactly which **"special role/partner features"** gate behind the paid Member tier.

---

## Nav visibility: one menu, role-gated (2026-06, owner directive)

The whole site is ONE menu everywhere; what a viewer sees is filtered by their access
level on each item's surface (the access matrix). The nav resolution (app-shell
`itemAccess`) reads the matrix as **authoritative**: it already folds in role · tier ·
staff, and under a **view-as preview** those are the *impersonated* values, so a
janitor-viewing-as-Visitor faithfully loses staff access (no `meetsStaff` union on top of
the matrix; that was the leak).

Three render states per item:

| Matrix level | Community / Quest item | Admin (telescope) section |
|---|---|---|
| `full` | normal link | shown |
| `limited` | **ghost**: muted, clicks through to the gated preview page (e.g. a visitor on Practices/Library) | **hidden** (an operator tool needs full access; no ghost admin rows) |
| `none` | disabled ghost (greyed, non-clickable) | hidden |

Admin sections also **telescope**: the header is skipped entirely when nothing is `full`,
so a visitor/member never sees an "Admin" header.

### Per-role nav (today)
- **Visitor (logged out):** Community previews (Feed/Circles/Channels/Events/Market = limited); Message Boards/Community(Network) = disabled; the Quest (Dashboard/Journeys/Practices/Library) = **ghost preview**; Vault = ghost. **No Admin section.** Settings via the profile card only when signed in.
- **Member / Crew (paid):** Community + Quest full, the Vault included (ADR-1295). **No Admin section.** Personal Settings from the profile card.
- **Host / Guide / Mentor (volunteer leaders):** as Member today. Their network-scoped admin is NOT wired yet (see below); they do **not** see the platform Admin section for now.
- **Admin (web_role):** the Admin section: Home, Programs, Operations, Growth, QR. Not Financials.
- **Janitor (web_role):** all of Admin + Financials.
- **Platform moderator (web_role `moderator`):** granted. Feed, library review, and achievement awards, without the Admin section. Not a side effect of hosting a Circle (OWN-054).

Admin Home + the operator areas are gated to **staff admin/janitor** (`platformManage`
surface). Personal **Settings** is not an admin tool; it lives on the profile card +
`/settings`, never under "Admin".

### Forward notes (not built yet, owner)
- **Volunteer leader network admin.** Crew/Host/Guide/Mentor should get *network-scoped*
  admin within their own circles/downline: a leader posts a **dispatch DOWN** (those under
  them get it; peers beside them see it as shared content), and can **group/direct-message
  as a leader without a friend request**. This needs a dedicated network-scoped surface
  (and per-scope capability resolution), distinct from the staff `platformManage` gate.
- **Menu manager (admin).** A drag-and-drop menu manager with per-item visibility toggles +
  role-permission editing, so the one shared menu is operator-managed (order + visibility +
  access) instead of code-edited. The matrix + the janitor `permissions` override
  (`/admin/roles`) are the data foundation; this is the UI over them.

---

## Admin lockdown + host re-entry (2026-06, owner: "shut all the doors, then let them back in")

A Crew "view as" reached `/admin/qr` with the full admin shell. Root cause: the admin
guards call `getStaffMember()` (the `team_members` axis) directly, and that path was NOT
view-as aware, so a steward's real staff role leaked through `requireAdminFloor` /
`requireAdmin(..., {staff})` even while previewing a downgrade. Secondary: the `/admin`
floor admitted community **host+**, and some operator tools (QR Studio nav, `/print/qr`)
were host/crew-reachable.

### Shut (done)
- **`getStaffMember()` is now view-as aware**: returns null whenever a view-as cookie is
  present (mirrors the `webRole → 'none'` strip in `resolveCaller`). The guards faithfully
  downgrade now, so previewing a role can never retain real staff access.
- **`requireAdminFloor` is STAFF-ONLY**: `isStaff(webRole) || staffSeesAdmin(staffRole)`.
  The community ladder no longer opens `/admin`. A host/guide/mentor is a community leader,
  not a platform operator. (`docs` + `lib/admin/guard.ts`.)
- **QR re-gated to staff**: the `admin-qr` nav maps to `platformManage` (+ `staffDomain: 'qr'`);
  `/print/qr` raised from `host` to staff. No QR operator tool shows to crew/host now.

### Let back in (next, the design)
Hosts need BASIC, **network-scoped** admin, not the platform workspace. The model:
- `/admin/*` stays the **staff platform workspace** (default deny).
- Community leaders (host/guide/mentor) get a small, explicit re-entry to the **Community
  admin domain only**, managing THEIR circles, members, events, and trust/safety, scoped
  to what they lead via the per-scope capability resolver (ADR-017), never the platform-wide
  data. Everything else (Roles, Financials, Platform, AI, Marketing/CRM/Growth, Settings)
  stays staff-only.
- Implementation options to weigh: (a) a per-route allowance in the admin layout floor that
  re-opens the whitelisted Community routes to host+ with scope checks on each page, or
  (b) a separate leader surface (e.g. `/lead`) that composes the same Community modules
  scoped to the leader's circles. Plus the leader dispatch-down + leader DM (no friend
  request) noted above.
