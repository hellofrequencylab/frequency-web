import type { LucideIcon } from 'lucide-react'
import {
  IdCard,
  LayoutTemplate,
  Users,
  UserPlus,
  Share2,
  Star,
  Briefcase,
  Images,
  CalendarClock,
  CalendarDays,
  BadgeCheck,
  HeartHandshake,
  Store,
  QrCode,
  Radio,
  Mail,
  MessagesSquare,
  Megaphone,
  Paintbrush,
  Link2,
  Workflow,
  CreditCard,
  Trash2,
  Sparkles,
  Route,
  UsersRound,
  Handshake,
  HandCoins,
  Library,
  Network,
  TrendingUp,
  Wallet,
  Compass,
  Nfc,
} from 'lucide-react'
import type { SpaceFunctionKey } from '@/lib/spaces/functions'
import { peopleCatalogNote } from '@/lib/spaces/people-catalog-note'
import { programCatalogNote } from '@/lib/spaces/program-wall'

import { reachCatalogNote } from '@/lib/spaces/reach-catalog-note'

import { emailCatalogNote } from '@/lib/spaces/email-catalog-note'
import { NETWORK_PLAN, SPACE_PLAN_LABEL } from '@/lib/pricing/plans'
import type { AdminSlot } from './registry'

// LOCKED CONTRACT (ADR-553, docs/MENU-CONTRACT.md): one of the only three module catalogs the admin menu
// may derive from. Extend it by adding a row here; never hand-roll a parallel menu list or rewrite the
// rail to add an item. `pnpm check:menu` + the drift-guard tests enforce this in CI.
//
// THE UNIVERSAL MODULE CONTRACT for the SPACE menu (ADR-543, docs/MODULAR-MENU.md — P0). Space is the one
// scope that never joined the `AdminModule` registry (lib/admin/modules/registry.ts) because it has NO
// `Capability` values — it gates on a `SpaceFunctionKey` + role via `resolveSpaceManageAccess` /
// `spaceFunctionAccess` / `spaces.entitlements`. This module declares the space menu as a catalog of
// INDEPENDENT, self-contained modules on the same shape the other scopes use, gated by a feature key so the
// Module Manager (P3) can flip each on and off. PURE + framework-free (types + data only), so it is trivially
// testable and safe to import anywhere. This IS the space menu: the rail (P3b) and the /manage console (P1)
// both render from `spaceModuleManifest`, and the duplicate `SPACE_SURFACES` registry was retired in P4 (ADR-547).

/** The menu family a module belongs to (a coarser grouping than the engineering spine `slot`). */
export type SpaceModuleFamily = 'space' | 'audience' | 'offerings' | 'reach' | 'growth' | 'system'

/** How a module is gated into the menu:
 *  - `always`  — a shell area (identity / page / settings / danger): shown for any manager.
 *  - `feature` — a SERVICE gated on a `SpaceFunctionKey`: shown only when that function is enabled
 *                (default ON; only an explicit `false` in `spaces.entitlements` hides it). */
type SpaceModuleGate = { kind: 'always' } | { kind: 'feature'; fn: SpaceFunctionKey }

/** How the module's body renders: `inline` (mounts its editor in the rail), `panel` (opens on-page via
 *  `?panel=`), or `link` (a link-row out to its deep route only). */
type SpaceModuleRender = 'inline' | 'panel' | 'link'

/** A Manage-hub tab id (ADR-785). `dashboard` is the command-center home (ADR-796); `settings` is the
 *  Profile & Settings tab (identity, team, reviews, plan & billing, danger).
 *
 *  DECLARED HERE rather than in `space-hub.ts` (ADR-1313): a catalog row now DECLARES its tab, and
 *  `space-hub.ts` already imports this module, so the type has to live on the side of the dependency that
 *  has no import back. `space-hub.ts` re-exports it under its own name, so every existing importer keeps
 *  the path it had. */
export type SpaceHubSection = 'dashboard' | 'resonance' | 'marketing' | 'offerings' | 'programs' | 'settings'

/** ONE self-contained admin module: a primary area or a service, with a header, a gate, a body, and a wire
 *  into its deep-editing route. */
export interface SpaceModule {
  /** Stable id (kept compatible with the legacy space surface ids where one already existed). */
  id: string
  /** Member-facing name (naming/voice canon). */
  label: string
  /** One-line purpose. */
  desc: string
  Icon: LucideIcon
  family: SpaceModuleFamily
  /** THE MANAGE-HUB TAB this row renders under, or `'none'` when it is excluded from the hub entirely
   *  (ADR-1313). DECLARED, never inferred: `sectionForModule()` used to be four hard-coded id lists with a
   *  `return 'offerings'` catch-all, so every row added since it was written silently became a money
   *  feature. Required on purpose — TypeScript refuses to compile a row that has not chosen a tab, which
   *  turns the old catch-all into a compile error.
   *
   *  ⚠️ `'dashboard'` is typeable (the union is the hub's own tab list, verbatim per ADR-1313) but is NOT a
   *  valid choice: the Home tab renders its dashboard embed and never the card grid, so a row declaring it
   *  would render nowhere. `space-hub.test.ts` asserts no row does.
   *
   *  ⚠️ A CHILD row (one with a `parent`) must declare the same tab as its box, or the tool is orphaned
   *  from it on the hub. `space-hub.test.ts` guards that, reading an excluded box through to the tab it
   *  stands for (the Content box IS the Content & Programs tab; the Offerings box IS the money tab). */
  hub: SpaceHubSection | 'none'
  /** The engineering spine slot (reused for grouping + ordering parity with the other scopes). */
  slot: AdminSlot
  gate: SpaceModuleGate
  /** The feature toggle the Module Manager flips (a `SpaceFunctionKey`), or null for a shell area that
   *  cannot be turned off. */
  featureKey: SpaceFunctionKey | null
  render: SpaceModuleRender
  /** Build the deep-editing route for this module, given the space slug. */
  deepLink?: (slug: string) => string
  /** Sort order within the menu. */
  order: number
  /** The three-tier rail band (identity/profile · most-used · under "More"). */
  tier: 'standard' | 'primary' | 'extra'
  /** RAIL within-band order (P3b, ADR-546b): lower renders higher WITHIN the module's tier + slot band on
   *  the standardized admin rail. Distinct from `order` (the catalog/console order): it mirrors the rail
   *  priority the legacy space surface rows carried, so rendering the rail from the manifest keeps the
   *  shipped band order byte-identical (e.g. Settings stays a late footer). Defaults to `order` when
   *  omitted. Ignored by the console + Module Manager (which order by `order`). */
  priority?: number
  /** RAIL placement (P3b, ADR-546b / ADR-515): `bank` promotes this module into the bottom bank button
   *  grid on the rail (a back-office destination: QR · Email · Insights · Plan and usage); `inline` /
   *  omitted renders it in the rail body via `render`/`tier`. Ignored by the console + Module Manager. */
  placement?: 'inline' | 'bank'
  /** The freemium/premium marking shown in the console (ADR-782): `included` = free for every Space,
   *  `freemium` = free with a cap a paid plan lifts, `premium` = paid plan or add-on only. Purely a BADGE
   *  (it does NOT gate — gating stays in lib/pricing/gates.ts + the function registry); it makes the plan
   *  story legible on the /manage console. Defaults to `included` when omitted. */
  access?: 'included' | 'freemium' | 'premium'
  /** BOX CONSOLIDATION (ADR-782, widened by ADR-846, folded to five by ADR-1432 / LIVE-246): the id of
   *  the PARENT box this module folds UNDER, so the menu reads as ONE box per area with its tools nested
   *  (Page / Reviews / Plan and billing / Danger under Your page; Team + CRM cluster under Your people;
   *  Calendar / libraries under Gather; Shop + the commerce services under Money; Your reach + the Email
   *  trio under Reach, ADR-1746). The module stays a first-class catalog row (still gated, still deep-linkable,
   *  still reachable); it is simply owned by its box rather than standing as its own top-level card. A
   *  TOP-LEVEL BOX omits this field, and there are exactly FIVE of them (CORE-MODEL §5.4). Nesting is ONE
   *  level deep: a parent may never itself carry a `parent`. */
  parent?: string
  /** The free-tier LEVER shown as a sublabel on the console card (ADR-784): the cap a free Space hits or
   *  the take-rate story, e.g. "200 contacts free" / "0% on your own people, always".
   *  This makes the upgrade motivation legible instead of a bare Freemium/Premium badge. The numbers mirror
   *  lib/pricing/feature-meters.ts (RAW_METERS) + lib/pricing/settings.ts (take_rate); it is presentation
   *  only and never gates. Omit for a plain Included shell with no cap. */
  freeNote?: string
  /** PROGRESSIVE DISCLOSURE (ADR-796): an ADVANCED tool — collapsed OUT of the primary menu until the owner
   *  turns it ON from the per-area control board (the Module Manager). Presentation only: the function stays
   *  available (default-ON in the pure resolver); this governs only whether it shows UP FRONT. The manifest
   *  drops an advanced module unless its id is in `ModuleManifestOptions.activated`. Defaults to false (a
   *  primary, always-up-front module). Never set on a shell / Danger module (they must always show). */
  advanced?: boolean
}

const base = (slug: string) => `/spaces/${slug}`

/**
 * THE SPACE MODULE CATALOG (ADR-543, consolidated into TWELVE BOXES by ADR-846, amended to THIRTEEN by
 * ADR-1313, folded to FIVE by ADR-1432 / LIVE-246).
 *
 * A Space menu is FIVE top-level boxes, and every other row is a TOOL owned by one of them (`parent`):
 *   1 Your page · 2 Your people · 3 Gather · 4 Money · 5 Reach
 *
 * Hub TABS stay a second axis (Resonance / Marketing / Offerings / Programs / Settings). A tool may
 * nest under a box that lives on a different tab; those divergences are named in space-hub.test.ts.
 * Nothing was dropped in the fold — every absorbed row is still a first-class, gated, deep-linkable
 * catalog row; it just belongs to a box. Ordered by `order`.
 */
export const SPACE_MODULES: readonly SpaceModule[] = [
  // ── The space itself (shell — always on) ─────────────────────────────────────────────────────────────
  // BOX 1 "Your page" (ADR-1432): identity, the public page, reviews, the plan the operator pays, and
  // Danger. Deep link is the Manage hub's Profile & Settings tab (ADR-1336 / LIVE-238).
  { id: 'space.basics', label: 'Your page', desc: 'Your name, tagline and story, brand and accent, page theme, contact and hours, links, and who can see your space.', Icon: IdCard, family: 'space', hub: 'settings', slot: 'basics', gate: { kind: 'always' }, featureKey: null, render: 'inline', deepLink: (s) => `${base(s)}/manage?section=settings`, order: 15, tier: 'standard', priority: 15, access: 'included' },
  { id: 'space.layout', label: 'Page', desc: 'Arrange the sections of your page into rows and columns.', Icon: LayoutTemplate, family: 'space', hub: 'none', slot: 'layout', gate: { kind: 'always' }, featureKey: null, render: 'inline', deepLink: (s) => `${base(s)}/manage/layout`, order: 20, tier: 'standard', priority: 20, access: 'included', parent: 'space.basics' },

  // ── Audience & relationships ─────────────────────────────────────────────────────────────────────────
  // BOX 2 "Your people" (ADR-1432): the team roster AND the CRM cluster. Collaborators stays a tool
  // here (ADR-1313). CRM itself is a tool, not a sixth box: nesting is one level, so Conversations /
  // Automation / Leads / Doors / Shared nest directly under this box too. Hub tabs stay split
  // (Team on Settings, CRM on Resonance); that divergence is named in space-hub.test.ts.
  { id: 'space.people', label: 'Your people', desc: 'The people on your team and the role each one holds.', Icon: Users, family: 'audience', hub: 'settings', slot: 'people', gate: { kind: 'feature', fn: 'members' }, featureKey: 'members', render: 'panel', deepLink: (s) => `${base(s)}/settings/members`, order: 30, tier: 'primary', priority: 10, access: 'freemium', freeNote: peopleCatalogNote() },
  { id: 'space.crm', label: 'CRM', desc: 'Your pipeline, contacts, private notes, and Vera autonomy.', Icon: Briefcase, family: 'audience', hub: 'resonance', slot: 'people', gate: { kind: 'feature', fn: 'crm' }, featureKey: 'crm', render: 'panel', deepLink: (s) => `${base(s)}/crm`, order: 35, tier: 'primary', priority: 15, access: 'freemium', freeNote: '200 contacts free, then unlimited', parent: 'space.people' },
  // The flat Inbox (ADR-786) is RETIRED (ADR-820): folded into Conversations; /crm/inbox redirects.
  // Conversations (ADR-812): the ticketed workspace over the comms_* spine, scoped to THIS space. Support,
  // outreach, and replies as one assignable, status-tracked thread with a per-thread reply address, so a
  // reply comes straight back to it. Same `crm` gate; sits beside Inbox under Resonance.
  { id: 'space.conversations', label: 'Conversations', desc: 'One ticketed inbox for your space: assign a thread, reply as your space, and their reply comes back to the same place.', Icon: MessagesSquare, family: 'audience', hub: 'resonance', slot: 'people', gate: { kind: 'feature', fn: 'crm' }, featureKey: 'crm', render: 'link', deepLink: (s) => `${base(s)}/crm/conversations`, order: 35.6, tier: 'primary', priority: 15.6, access: 'included', parent: 'space.people' },
  // Message center (ADR-858) is RETIRED (LIVE-293, owner directive 2026-09-10: "Remove the Message
  // center all together. That is an old idea."). Its DM and Dispatch broadcast lanes were dropped on
  // purpose; its AUDIENCE PICKER moved to Email (space.comms, /settings/email), because targeting all
  // members, one membership tier, one circle, or one event's RSVPs is the part Email could not do.
  // Space Dispatch publishing moved to the post box (LIVE-295), so composeSpaceDispatch keeps a writer.
  // Automation rides the `crm` feature gate; the surface self-gates on the automation ENTITLEMENT (a paid
  // amplifier) and shows an upgrade notice when the plan lacks it. Nested under CRM on the console.
  { id: 'space.coach', label: 'Coach preferences', desc: 'Help Vera ask better questions about your Space.', Icon: Compass, family: 'space', hub: 'settings', slot: 'basics', gate: { kind: 'always' }, featureKey: null, render: 'link', deepLink: (s) => `${base(s)}/settings/coach`, order: 35.8, tier: 'extra', priority: 58, access: 'included', parent: 'space.basics' },
  { id: 'space.automation', label: 'Automation', desc: 'Rules and drip sequences over your own contacts.', Icon: Workflow, family: 'audience', hub: 'resonance', slot: 'people', gate: { kind: 'feature', fn: 'crm' }, featureKey: 'crm', render: 'link', deepLink: (s) => `${base(s)}/settings/automation`, order: 36, tier: 'primary', priority: 16, access: 'premium', parent: 'space.people', freeNote: 'On Business, 1,000 runs/mo included' },
  // Reviews is a gateable feature keyed on the `reviews` function: the member rating and review wall on the
  // public profile. Default ON (only an explicit `false` hides it); we recommend keeping it on to build trust.
  // A TOOL inside Profile and Settings (ADR-846): the wall is part of how the space presents itself, and its
  // own /reviews page keeps it reachable.
  { id: 'space.reviews', label: 'Reviews', desc: 'The member rating and review wall on your profile.', Icon: Star, family: 'audience', hub: 'settings', slot: 'people', gate: { kind: 'feature', fn: 'reviews' }, featureKey: 'reviews', render: 'link', deepLink: (s) => `${base(s)}/reviews`, order: 37, tier: 'primary', priority: 17, access: 'included', parent: 'space.basics' },
  // Lead capture (CRM Phase 3): contacts captured from Space QR scans, events, and referrals, with the
  // immutable entry point each arrived through. Same `crm` feature gate as the CRM board; nested under CRM.
  { id: 'space.leads', label: 'Lead capture', desc: 'Contacts captured from QR scans, events, and referrals, and how each one arrived.', Icon: UserPlus, family: 'audience', hub: 'resonance', slot: 'people', gate: { kind: 'feature', fn: 'crm' }, featureKey: 'crm', render: 'link', deepLink: (s) => `${base(s)}/crm/leads`, order: 38, tier: 'primary', priority: 18, access: 'freemium', parent: 'space.people' },
  // Capture links (CRM Phase 3): make a shareable link for each of the other front doors, a warm intro,
  // an event check-in, a lead magnet, or a card swap. Same `crm` feature gate as the CRM board; nested under CRM.
  { id: 'space.doors', label: 'Capture links', desc: 'Make a link for a warm intro, an event, a lead magnet, or a card swap.', Icon: Link2, family: 'audience', hub: 'resonance', slot: 'people', gate: { kind: 'feature', fn: 'crm' }, featureKey: 'crm', render: 'link', deepLink: (s) => `${base(s)}/crm/doors`, order: 39, tier: 'primary', priority: 19, access: 'freemium', parent: 'space.people' },
  // Shared with team (ADR-778): the contact CARDS members chose to share with this Space's team (network
  // 'shared' tier). Nested under CRM on the console; the PAGE itself gates on team membership (broader than
  // the CRM role), and the reader returns card fields only (never notes/tags).
  { id: 'space.shared', label: 'Shared with team', desc: 'Contact cards your members shared with the team.', Icon: Share2, family: 'audience', hub: 'resonance', slot: 'people', gate: { kind: 'feature', fn: 'crm' }, featureKey: 'crm', render: 'link', deepLink: (s) => `${base(s)}/crm/shared`, order: 39.5, tier: 'primary', priority: 19.5, access: 'freemium', parent: 'space.people' },
  // Collaborator spaces (ADR-799 B): host separate businesses that operate inside your space, and approve
  // requests to collaborate. Free to host; a link-row out to the /settings/collaborators surface.
  { id: 'space.collaborators', label: 'Collaborators', desc: 'The businesses that operate inside your space, and requests to collaborate.', Icon: Handshake, family: 'audience', hub: 'settings', slot: 'people', gate: { kind: 'feature', fn: 'collaborators' }, featureKey: 'collaborators', render: 'link', deepLink: (s) => `${base(s)}/settings/collaborators`, order: 39.7, tier: 'primary', priority: 19.7, access: 'included', parent: 'space.people' },

  // ── Offerings & money (independent modules) ──────────────────────────────────────────────────────────
  // Calendar (Events EC2/EC3): the space's own events on a month grid + a subscribe link to share. The
  // ONE place an owner reaches "create an event", the calendar view, and the public subscribe feed — so a
  // new business space has calendar options from day one, not only after it already has events.
  { id: 'space.calendar', label: 'Calendar', desc: 'Your events, Plans and to-dos on one calendar, and a subscribe link to share.', Icon: CalendarDays, family: 'offerings', hub: 'programs', slot: 'engage', gate: { kind: 'feature', fn: 'events' }, featureKey: 'events', render: 'link', deepLink: (s) => `${base(s)}/settings/calendar`, order: 39.8, tier: 'primary', priority: 29, access: 'included', parent: 'space.content' },
  // BOX 6 "Offerings and money" (ADR-846, reversing the ADR-544b split). ONE box for everything the space
  // charges for, opening the adaptive /settings/offerings surface that already stacks whichever services
  // apply. The commerce services stay first-class rows nested inside it, each still opening its own
  // anchored section or `?panel=` workspace. A shell box (gate `always`): the box is the AREA, and the
  // per-service function gates live on the tools inside it.
  { id: 'space.offerings', label: 'Money', desc: 'Everything your space charges for: booking, memberships, and donations.', Icon: HandCoins, family: 'offerings', hub: 'none', slot: 'engage', gate: { kind: 'always' }, featureKey: null, render: 'panel', deepLink: (s) => `${base(s)}/settings/offerings`, order: 39.9, tier: 'primary', priority: 29.5, access: 'included' },
  { id: 'space.booking', label: 'Booking', desc: 'Set the weekly times members can book, and see the calendar.', Icon: CalendarClock, family: 'offerings', hub: 'offerings', slot: 'engage', gate: { kind: 'feature', fn: 'availability' }, featureKey: 'availability', render: 'panel', deepLink: (s) => `${base(s)}/settings/offerings#availability`, order: 40, tier: 'primary', priority: 30, access: 'freemium', freeNote: '15 bookings/mo free, then unlimited', parent: 'space.offerings' },
  { id: 'space.memberships', label: 'Memberships', desc: 'The tiers members can join, and who has joined.', Icon: BadgeCheck, family: 'offerings', hub: 'offerings', slot: 'engage', gate: { kind: 'feature', fn: 'memberships' }, featureKey: 'memberships', render: 'panel', deepLink: (s) => `${base(s)}/settings/offerings#memberships`, order: 45, tier: 'primary', priority: 31, access: 'freemium', freeNote: '1 membership tier on a free Space · 0% on your own people, always', parent: 'space.offerings' },
  { id: 'space.donations', label: 'Donations', desc: 'The fund, a short description, and the amounts members can pick.', Icon: HeartHandshake, family: 'offerings', hub: 'offerings', slot: 'engage', gate: { kind: 'feature', fn: 'donations' }, featureKey: 'donations', render: 'panel', deepLink: (s) => `${base(s)}/settings/offerings#donations`, order: 50, tier: 'primary', priority: 32, access: 'included', freeNote: '0% on your own people, always', parent: 'space.offerings' },
  // Get paid (ADR-1313): the payout surface. `/settings/billing` is money the operator PAYS Frequency and
  // this is money Frequency PAYS the operator, which is the pair of near-identical names that made the
  // missing Connect link unsearchable. A TOOL inside the Offerings and money box (`parent` is load-bearing:
  // without it this is a fourteenth top-level box). UNGATED on purpose — the page exists to repair a payout
  // dead end, so a switch that could hide it would recreate exactly what it fixes, the same reasoning
  // `space.reachreceipt` carries.
  { id: 'space.payments', label: 'Get paid', desc: 'Where your money lands, which of your money paths are live, and the rate the network takes.', Icon: Wallet, family: 'offerings', hub: 'offerings', slot: 'engage', gate: { kind: 'always' }, featureKey: null, render: 'link', deepLink: (s) => `${base(s)}/settings/payments`, order: 50.5, tier: 'primary', priority: 32.5, access: 'included', freeNote: '0% on your own people, always', parent: 'space.offerings' },
  // Enrollment, Tickets and Check in used to be three more rows in this box. All three were retired
  // (LIVE-226): each named a second door onto a tool the space already had, so the box listed six products
  // where there were three. Enrollment is a Journey plus the Memberships roster; tickets are the EVENT
  // ticket flow; checking someone in at the door is an event mechanic. Their function keys are retired in
  // lib/spaces/functions.ts, and the tools that absorbed them (Journeys, Calendar) keep their own rows.
  // BOX 8 "Content" (ADR-846): ONE box for everything the space teaches, hosts, and stores. It opens the
  // Manage hub's Content & Programs area, where all five libraries already render as cards. Practices,
  // Journeys, Circles, Airwaves, and Loom Studio are its tools, each still opening its own manager.
  // A shell box (gate `always`): the per-library function gates live on the tools inside it.
  { id: 'space.content', label: 'Gather', desc: 'Everything your space teaches and hosts: practices, journeys, circles, recordings, and images.', Icon: Library, family: 'offerings', hub: 'none', slot: 'engage', gate: { kind: 'always' }, featureKey: null, render: 'link', deepLink: (s) => `${base(s)}/manage?section=programs`, order: 55.5, tier: 'primary', priority: 33.4, access: 'included' },
  // Practices + Journeys (the practitioner's content). Practices are the daily-log atom (each with its
  // own timer); Journeys compose them into multi week programs (the e-learning upsell: free spaces publish
  // one). Both are `link` rows out to their own space-scoped manager (data-heavy authoring, like Airwaves).
  { id: 'space.practices', label: 'Practices', desc: 'Build the practices members do, each with its own timer.', Icon: Sparkles, family: 'offerings', hub: 'programs', slot: 'engage', gate: { kind: 'feature', fn: 'practices' }, featureKey: 'practices', render: 'link', deepLink: (s) => `${base(s)}/practices`, order: 56, tier: 'primary', priority: 33.5, access: 'included', parent: 'space.content' },
  { id: 'space.journeys', label: 'Journeys', desc: 'Build multi week programs from your practices.', Icon: Route, family: 'offerings', hub: 'programs', slot: 'engage', gate: { kind: 'feature', fn: 'journeys' }, featureKey: 'journeys', render: 'link', deepLink: (s) => `${base(s)}/journeys`, order: 57, tier: 'primary', priority: 33.6, access: 'freemium', freeNote: '1 published free, then unlimited', parent: 'space.content' },
  // Circles moved from under Journeys to under Content (ADR-846): nesting is one level deep, and Journeys
  // is itself a tool inside the Content box now, so Circles takes its place as a sibling there.
  // Gated on its OWN function since 2026-08-12. It rode `journeys`, from when a Space Circle only
  // existed to run a Journey, so a Space with Journeys switched off lost its Circles menu row
  // entirely. A Space that runs no program still gathers people: one switch each.
  { id: 'space.circles', label: 'Circles', desc: 'The circles your space runs, and who is in each one.', Icon: UsersRound, family: 'offerings', hub: 'programs', slot: 'engage', gate: { kind: 'feature', fn: 'circles' }, featureKey: 'circles', render: 'link', deepLink: (s) => `${base(s)}/manage/circles`, order: 57.5, tier: 'primary', priority: 33.7, access: 'included', parent: 'space.content' },
  // COMMUNITY WALL (LIVE-2606): the wall's settings (who reads, who posts, followers) and its moderation
  // (ADR-1938, LIVE-2077, LIVE-2095) had no console door: an owner reached it only from the public
  // Community tab or a sentence on the Circles page. Beside Circles in Gather, because the wall is the
  // Space's own gathering place. Always shown; the page gates on canEditProfile and moderation on its own.
  { id: 'space.wall', label: 'Community wall', desc: 'Who can read and post on your wall, and the posts and reports to look after.', Icon: MessagesSquare, family: 'offerings', hub: 'programs', slot: 'engage', gate: { kind: 'always' }, featureKey: null, render: 'link', deepLink: (s) => `${base(s)}/manage/community`, order: 57.6, tier: 'primary', priority: 33.75, access: 'included', parent: 'space.content' },
  // Program (Programs on Channels): run the space's model as a Program — the flagship circle becomes the
  // Chapter blueprint (topical_channels.template_id) and members anywhere start Chapters from it. A TOOL
  // inside the Content box (parent keeps it off the top-level box count, ADR-846), ordered right after Circles:
  // a Program is what a circle grows into. Family `growth` so the Module Manager files it under Growth with
  // Plan and billing — it is the growth play, not another content library. Business-plan feature: the
  // premium badge + freeNote mark the plan story (presentation only; the surface gates server-side).
  { id: 'space.program', label: 'Program', desc: 'Run your model as a Program: your flagship circle becomes the blueprint, and members start Chapters anywhere.', Icon: Network, family: 'growth', hub: 'programs', slot: 'engage', gate: { kind: 'feature', fn: 'program' }, featureKey: 'program', render: 'link', deepLink: (s) => `${base(s)}/settings/program`, order: 57.7, tier: 'primary', priority: 33.8, access: 'premium', freeNote: programCatalogNote(), parent: 'space.content' },
  // Leadership (LIVE-862): the yearly calendar over the program's seasons and signs, and the executive
  // overview the Space's leaders work from (space_private_state, never public). A TOOL inside the
  // Gather box beside Program. Ungated by a function: it is a page of the console, so the console's own
  // manager gate is its gate, and the Space website's Admin link opens it.
  { id: 'space.leadership', label: 'Leadership', desc: 'Your yearly calendar and the executive overview, for the people who run your space.', Icon: Compass, family: 'offerings', hub: 'programs', slot: 'engage', gate: { kind: 'always' }, featureKey: null, render: 'link', deepLink: (s) => `${base(s)}/manage/leadership`, order: 57.8, tier: 'primary', priority: 33.85, access: 'included', parent: 'space.content' },
  // Shop is now a first-class GATEABLE feature keyed on the `shop` function (SpaceFunctionKey), so it can
  // be turned off, role-gated, and entitlement-gated (the `storefront` tier key) like every sibling
  // offering — it is no longer the always-on outlier. Free Spaces can sell; a paid plan lowers fees.
  { id: 'space.services', label: 'Shop', desc: 'Your catalog, orders, and storefront.', Icon: Store, family: 'offerings', hub: 'offerings', slot: 'engage', gate: { kind: 'feature', fn: 'shop' }, featureKey: 'shop', render: 'link', deepLink: (s) => `${base(s)}/settings/shop`, order: 70, tier: 'primary', priority: 40, access: 'freemium', freeNote: 'Full store · 0% on your own people, always', parent: 'space.offerings' },
  // Check-in & scanners (LIVE-1125): the door code, the check-in roster, Regulars and the counter scanners all live in
  // the `?panel=checkin` workspace, which lost its only menu door when space.checkin was retired (LIVE-226). This
  // is that door again under a new id, as a TOOL inside the Money box (Regulars is what a check-in earns). Gated on
  // `events`, the key the retired `checkin` resolves to, so it shows exactly when the panel would open.
  { id: 'space.scanners', label: 'Check in', desc: 'Your door code, who checked in, Regulars, and the card readers at your counter.', Icon: Nfc, family: 'offerings', hub: 'offerings', slot: 'engage', gate: { kind: 'feature', fn: 'events' }, featureKey: 'events', render: 'panel', deepLink: (s) => `${base(s)}/settings/offerings?tab=checkin`, order: 71, tier: 'primary', priority: 32.5, access: 'included', parent: 'space.offerings' },
  // Airwaves (ADR-608, P1): the Space's audio/video Recordings library. Upload a Recording into the Loom,
  // manage the catalog, and attach a Recording to any offering, journey, event, or the Space itself.
  { id: 'space.airwaves', label: 'Airwaves', desc: 'Your recordings, and where each one plays.', Icon: Radio, family: 'offerings', hub: 'programs', slot: 'engage', gate: { kind: 'feature', fn: 'airwaves' }, featureKey: 'airwaves', render: 'link', deepLink: (s) => `${base(s)}/settings/airwaves`, order: 72, tier: 'primary', priority: 41, access: 'included', parent: 'space.content' },
  // Loom Studio (per-space image library): the full-page manager for a space's own images — browse, upload,
  // organize, and delete. The image counterpart to Airwaves (audio/video); both are media libraries and
  // cluster into the "Content" group. Reuses the space-scoped Loom actions (loomImages / uploadLoomImage),
  // gated owner/admin/editor via the Manage console, so regular members only ever get the popup picker.
  { id: 'space.loom', label: 'Loom Studio', desc: 'Browse, upload, and organize your space images.', Icon: Images, family: 'offerings', hub: 'programs', slot: 'engage', gate: { kind: 'feature', fn: 'loom' }, featureKey: 'loom', render: 'link', deepLink: (s) => `${base(s)}/loom`, order: 73, tier: 'primary', priority: 41.5, access: 'included', parent: 'space.content' },

  // ── Reach & comms ────────────────────────────────────────────────────────────────────────────────────
  // BOX 10 "QR codes and insights" (ADR-846). The former `space.insights` row was REMOVED outright rather
  // than nested: its destination was the SAME /settings/qr page, differing only by the `#scans` anchor, so
  // it was a second row onto one surface. The scans and growth readout is the lower half of this box's own
  // page, and the rail bank keeps its own fixed Insights quick-link straight to that anchor.
  { id: 'space.reach', label: 'Reach', desc: 'Create codes for this space, and see the scans, growth, and how your space is doing.', Icon: QrCode, family: 'reach', hub: 'marketing', slot: 'reach', gate: { kind: 'feature', fn: 'qr' }, featureKey: 'qr', render: 'panel', deepLink: (s) => `${base(s)}/settings/qr`, order: 75, tier: 'primary', priority: 50, placement: 'bank', access: 'freemium', freeNote: reachCatalogNote() },
  // Email is the ONE comms card (ADR-782): Email design (the canvas editor, `space.marketing`) and Email
  // style (the palette, `space.emailstyle`) fold UNDER it on the console — Compose / Design / Style read as
  // one Email surface. Each stays a first-class module (own deepLink + rail row).
  // The email trio sits on the `reach` slot, not the engineering `comms` slot. A Space's menu groups into the
  // SEVEN member-facing groups (ADR-520: Identity · Page · Audience · Offerings & money · Reach · Growth ·
  // Danger), and the /manage console already folds comms into Reach (console.tsx groupForModule). The rail
  // groups by raw slot, so a `comms` row drew an eighth, engineering-named "Comms" header there. Same slot as
  // QR codes ⇒ one Reach group on both surfaces. (`comms` stays live for the core-entity CRM modules in
  // ADMIN_MODULES; only the Space rows move.)
  // The operator RECEIPT (LIVE-265, docs/CORE-MODEL.md Phase 10 §8.4): what the network sent you, and what
  // would send more. ADR-1313 moved it to Content & Programs; the owner ruling of 2026-10-14 (ADR-1746,
  // amending ADR-1313) moves it BACK to Marketing, next to Reach: it is a read on outbound reach, the same
  // job as the QR scans and email stats beside it. It files under the Reach box again (`parent:
  // 'space.reach'`), so the tool and its box share one tab and the orphan guard holds. No gate and no feature key: every Space is ranked in the directory whether or not it
  // pays for anything, so every Space can see why. That is the point of the page, and gating it would
  // contradict it.
  { id: 'space.reachreceipt', label: 'Your reach', desc: 'See what the network sent you, and the next thing that would send more.', Icon: TrendingUp, family: 'reach', hub: 'marketing', slot: 'engage', gate: { kind: 'always' }, featureKey: null, render: 'link', deepLink: (s) => `${base(s)}/settings/reach`, order: 76, tier: 'primary', priority: 51, access: 'included', parent: 'space.reach' },
  // Collective listings (SCAN-982): the door to settings/cross-listing, where a Space answers a Collective's
  // partner invite and lists its Circles and Journeys with it. No gate: the invited partner is owned by
  // someone else and may be on any plan, so every owner needs the door to say yes.
  { id: 'space.listings', label: 'Collective listings', desc: 'Answer a Collective partner invite, and list your Circles and Journeys with another Space.', Icon: HeartHandshake, family: 'reach', hub: 'marketing', slot: 'engage', gate: { kind: 'always' }, featureKey: null, render: 'link', deepLink: (s) => `${base(s)}/settings/cross-listing`, order: 76.5, tier: 'primary', priority: 51.5, access: 'included', parent: 'space.reach' },

  { id: 'space.comms', label: 'Email', desc: 'Write a campaign, pick who gets it, and send or schedule it.', Icon: Mail, family: 'reach', hub: 'marketing', slot: 'reach', gate: { kind: 'feature', fn: 'email' }, featureKey: 'email', render: 'panel', deepLink: (s) => `${base(s)}/settings/email`, order: 80, tier: 'primary', priority: 55, placement: 'bank', access: 'freemium', freeNote: emailCatalogNote(), parent: 'space.reach' },
  // Email design (Email in the Business CRM, P1): the FULL on-canvas email editor. Reuses the one Email Studio
  // engine (EmailCanvasEditor) pointed at this Space's own drafts, seeded from the Space brand. Gated on the
  // `email` function; nested under Email on the console. Distinct destination from `space.comms` (the composer).
  { id: 'space.marketing', label: 'Email design', desc: 'Design a branded email on the canvas, block by block.', Icon: Megaphone, family: 'reach', hub: 'marketing', slot: 'reach', gate: { kind: 'feature', fn: 'email' }, featureKey: 'email', render: 'link', deepLink: (s) => `${base(s)}/marketing`, order: 81, tier: 'primary', priority: 56, access: 'freemium', parent: 'space.reach' },
  // Email style (Email in the Business CRM, P1): tune the brand-derived palette a Space's emails default to
  // (spaces.preferences.emailStyle, seeded from the brand accent). Gated on `email`; nested under Email.
  { id: 'space.emailstyle', label: 'Email style', desc: 'Set the brand colors your emails use by default.', Icon: Paintbrush, family: 'reach', hub: 'marketing', slot: 'reach', gate: { kind: 'feature', fn: 'email' }, featureKey: 'email', render: 'link', deepLink: (s) => `${base(s)}/settings/email-style`, order: 82, tier: 'extra', priority: 57, access: 'freemium', parent: 'space.reach' },

  // ── Growth & billing ─────────────────────────────────────────────────────────────────────────────────
  { id: 'space.billing', label: 'Plan and billing', desc: 'Your plan and pricing, what it unlocks, usage, and billing.', Icon: CreditCard, family: 'growth', hub: 'settings', slot: 'billing', gate: { kind: 'feature', fn: 'billing' }, featureKey: 'billing', render: 'panel', deepLink: (s) => `${base(s)}/settings/billing`, order: 90, tier: 'extra', priority: 30, placement: 'bank', access: 'included', parent: 'space.basics' },
  // Chapters (LIVE-939, handoff A6): the Network parent's Chapters area, until now reachable only from the
  // network home's Manage chapters button. The catalog gates by function key, not plan, so the row is a
  // Premium-badged link on every Space and the page itself answers by plan: a Network's owner and central
  // admins run it, a Collective owner is sent to its member Spaces, and every other owner reads what the
  // Network plan adds. A non-manager still gets a 404 there, as before.
  { id: 'space.chapters', label: 'Chapters', desc: 'Your chapters and their leaders, the central admins who help run them, and chapter events waiting for a yes.', Icon: Network, family: 'growth', hub: 'settings', slot: 'billing', gate: { kind: 'always' }, featureKey: null, render: 'link', deepLink: (s) => `${base(s)}/settings/chapters`, order: 91, tier: 'extra', priority: 31, access: 'premium', freeNote: `Comes with ${SPACE_PLAN_LABEL.network}, ${NETWORK_PLAN.includedChapters} chapters to start`, parent: 'space.basics' },

  // ── System ───────────────────────────────────────────────────────────────────────────────────────────
  // The "Page Tools" (Module Manager) rail entry was REMOVED (item 7): the bottom More menu no longer
  // lists it. The /manage/modules page still exists for direct access; it is just no longer a menu item.
  // Danger renders as a rail LINK-row (its inline delete lives in the /manage console + Module Manager, which
  // special-case `space.danger` by id — the `render` value drives only the rail, ADR-546b). It has no
  // deepLink, so the rail row falls back to the /manage console (its delete control home). Never banked.
  { id: 'space.danger', label: 'Danger zone', desc: 'Delete this space. This cannot be undone.', Icon: Trash2, family: 'system', hub: 'settings', slot: 'danger', gate: { kind: 'always' }, featureKey: null, render: 'link', order: 99, tier: 'extra', priority: 99, access: 'included', parent: 'space.basics' },
]

/** Module ids that may NEVER be hidden from the menu or turned off: the shell config surfaces (Profile
 *  and Settings, Page) and Danger. Hiding any of these would strand the owner (they could not get back to
 *  edit their space). The Module Manager UI hard-disables the hide + feature controls for these, and
 *  `readModuleMenuPrefs` drops them from any stored hidden list. (Identity / Settings collapsed INTO
 *  `space.basics` "Profile and Settings" in ADR-782.) */
export const UNHIDEABLE_MODULE_IDS: readonly string[] = [
  'space.basics',
  'space.layout',
  'space.danger',
]

/** Whether a module may be hidden from the menu (everything but the shell + Danger + the Module Manager). */
export function isModuleHideable(id: string): boolean {
  return !UNHIDEABLE_MODULE_IDS.includes(id)
}

/** ADVANCED modules (ADR-796 progressive disclosure): deeper tools that stay OFF the primary menu until the
 *  owner activates them from the per-area control board. Chosen so every area keeps a sensible PRIMARY set
 *  up front and only its deeper/nested tools fold away: the four nested CRM workspaces (Automation · Lead
 *  capture · Capture links · Shared), the nested Email design + style, the nested Scans & insights, the
 *  niche offerings (Enrollment · Check in), and the deeper media libraries (Airwaves · Loom). Presentation
 *  only — never gates. A shell / Danger module is NEVER advanced (it must always show). Scans and insights
 *  left this list with its row (ADR-846): it is part of the QR codes and insights box now. */
const ADVANCED_MODULE_IDS: ReadonlySet<string> = new Set([
  'space.automation',
  'space.leads',
  'space.doors',
  'space.shared',
  'space.marketing',
  'space.emailstyle',
  'space.enroll',
  'space.checkin',
  'space.airwaves',
  'space.loom',
])

/** Whether a module is ADVANCED (collapsed until activated). An explicit `advanced` flag on the catalog row
 *  wins; otherwise the curated set above. A shell / Danger / Module Manager module is never advanced. */
export function isModuleAdvanced(module: SpaceModule): boolean {
  if (UNHIDEABLE_MODULE_IDS.includes(module.id) || module.id === 'space.danger') return false
  return module.advanced ?? ADVANCED_MODULE_IDS.has(module.id)
}

/** Whether a module id is ADVANCED — the id-keyed variant the rail uses (it holds App ids, not modules).
 *  An unknown id is not advanced (fail-open: never hide a surface we can't resolve). */
export function isAdvancedModuleId(id: string): boolean {
  const m = spaceModuleById(id)
  return m ? isModuleAdvanced(m) : false
}

/** The menu families in their canonical display order (the Module Manager groups its rows by these). */
export const SPACE_MODULE_FAMILY_ORDER: readonly SpaceModuleFamily[] = [
  'space',
  'audience',
  'offerings',
  'reach',
  'growth',
  'system',
]

/** Member-facing family headers for the Module Manager (NAMING.md + CONTENT-VOICE.md; no em dashes). */
export const SPACE_MODULE_FAMILY_LABEL: Record<SpaceModuleFamily, string> = {
  space: 'Your space',
  audience: 'Audience',
  offerings: 'Offerings & money',
  reach: 'Reach',
  growth: 'Growth',
  system: 'System',
}

/** THE FIVE BOXES (ADR-1432 / LIVE-246, folding ADR-846's twelve and ADR-1313's thirteen): the
 *  top-level module ids, in catalog order. DERIVED — a row is a box iff it owns no `parent`, so there
 *  is no hand-kept second list to drift. Everything else is a tool inside a box. */
export const SPACE_MODULE_BOX_IDS: readonly string[] = SPACE_MODULES.filter((m) => !m.parent).map((m) => m.id)

/** The tools a box owns (its `parent` children), in catalog order. Empty for a box with none. PURE. */
export function spaceModuleChildren(boxId: string): SpaceModule[] {
  return SPACE_MODULES.filter((m) => m.parent === boxId)
}

/** A space module by id, or null. */
export function spaceModuleById(id: string): SpaceModule | null {
  return SPACE_MODULES.find((m) => m.id === id) ?? null
}

/** Whether a feature is enabled for a space. Default ON: a function is enabled unless `entitlements` maps it
 *  to an explicit `false` (mirrors lib/spaces/functions resolution — universal, default-on, opt-out). */
export function isFeatureEnabled(
  entitlements: Partial<Record<SpaceFunctionKey, boolean>> | null | undefined,
  fn: SpaceFunctionKey,
): boolean {
  return entitlements?.[fn] !== false
}

/** Whether a module is gated INTO the menu for the given entitlements (a shell module always is; a service
 *  module is iff its feature is enabled). Independent of the Module Manager's hide/order overrides. */
export function isModuleEnabled(
  module: SpaceModule,
  entitlements: Partial<Record<SpaceFunctionKey, boolean>> | null | undefined,
): boolean {
  return module.gate.kind === 'always' || isFeatureEnabled(entitlements, module.gate.fn)
}

/** Options that let the Module Manager (P3) override the default menu: hide modules, reorder them, and/or
 *  activate advanced ones (ADR-796 progressive disclosure). */
export interface ModuleManifestOptions {
  /** Module ids the owner has hidden from the menu. */
  hidden?: readonly string[]
  /** Module ids in the owner's preferred order; unlisted modules keep their catalog order, after these. */
  order?: readonly string[]
  /** ADVANCED module ids the owner has ACTIVATED (surfaced) from the control board. An `advanced` module is
   *  collapsed out of the menu unless its id appears here. Omitting the field (undefined) means "no owner
   *  override supplied" and, to keep the console/rail drift-guard comparing the FULL catalog, advanced
   *  modules are NOT collapsed — the collapse applies only once a caller passes an `activated` list (every
   *  production caller reads it from prefs, defaulting to []). */
  activated?: readonly string[]
}

/**
 * THE SPACE MODULE MANIFEST (ADR-543): the ordered, gated list of modules a space's menu shows. Filters the
 * catalog by feature gate (default ON), drops any the owner hid, and orders by the owner's preference then
 * the catalog `order`. PURE + total — the single entry the rail + console will render from (P1).
 */
export function spaceModuleManifest(
  entitlements: Partial<Record<SpaceFunctionKey, boolean>> | null | undefined,
  opts: ModuleManifestOptions = {},
): SpaceModule[] {
  const hidden = new Set(opts.hidden ?? [])
  // Progressive disclosure (ADR-796): collapse an ADVANCED module unless the owner has ACTIVATED it. A
  // NULL set (opts.activated undefined) means "no override supplied" → do NOT collapse, so the un-overridden
  // catalog the console/rail drift-guard compares stays whole. A supplied list (every production caller
  // passes one from prefs, default []) collapses advanced modules not in it.
  const activated = opts.activated ? new Set(opts.activated) : null
  const enabled = SPACE_MODULES.filter(
    (m) =>
      isModuleEnabled(m, entitlements) &&
      !hidden.has(m.id) &&
      (!isModuleAdvanced(m) || activated === null || activated.has(m.id)),
  )
  if (!opts.order || opts.order.length === 0) {
    return enabled.slice().sort((a, b) => a.order - b.order)
  }
  const rank = new Map(opts.order.map((id, i) => [id, i]))
  return enabled.slice().sort((a, b) => {
    const ra = rank.has(a.id) ? (rank.get(a.id) as number) : Number.MAX_SAFE_INTEGER
    const rb = rank.has(b.id) ? (rank.get(b.id) as number) : Number.MAX_SAFE_INTEGER
    return ra !== rb ? ra - rb : a.order - b.order
  })
}
