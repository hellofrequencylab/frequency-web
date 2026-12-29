// THE SPACE MANAGE HUB sections (ADR-785). The /manage console is a category-navigated control hub: four
// member-facing CATEGORIES an operator browses (like the Classifieds category menu), plus a header-level
// Profile & Settings surface. This is a PURE grouping over the ONE module catalog (SPACE_MODULES) — NOT a
// parallel module list (MENU-CONTRACT/ADR-553 stays intact; `check:menu` only bans a `*_MODULES` catalog,
// and this declares none). Framework-free (data only), so it is trivially unit-testable.
//
// The four categories, in order (Resonance leads — the hub opens on it). Each row DECLARES which one it is
// on, in `SpaceModule.hub` (ADR-1313); this list describes the shape, it does not decide it:
//   • Resonance — the space's people + communication: CRM (pipeline/contacts/cockpit), Conversations,
//     lead capture, connections, and the automation/drip that runs over those contacts.
//   • Marketing — outbound reach + growth: Email (compose/design/style), QR codes + scans, and Your reach
//     (the ranking receipt, beside Reach since ADR-1746).
//   • Offerings & Money — everything the space sells: booking, memberships, donations, Get paid, and the
//     Shop.
//   • Content & Programs — what the space teaches + hosts: Practices, Journeys, Circles, the Program,
//     Airwaves, Loom Studio, and the Calendar.
//
// Profile & Settings trails them as a real tab (ADR-788 reversed ADR-785's header placement), and since
// ADR-1336 it is the ONE door to a Space's settings: Team + Reviews + Plan & usage cards, the identity
// editor (brand, story, location, FAQ, visibility) beneath them, and Danger last. The "Page" layout module
// is removed from the hub entirely (page editing lives on the admin rail now).

import { SPACE_MODULES, type SpaceModule, type SpaceHubSection } from './space-modules'
import { panelHrefForModule } from '@/lib/spaces/surface-hrefs'

/** A hub tab id. `dashboard` is the command-center home (ADR-796); `settings` is the Profile & Settings tab
 *  (identity, team, reviews, plan & billing, danger).
 *
 *  The union itself now lives in `space-modules.ts` (ADR-1313), because a catalog row DECLARES its tab and
 *  this module already imports that one, so the type has to sit on the side without the import back. It is
 *  re-exported here so every importer keeps the path it had. */
export type { SpaceHubSection }

/** The hub tabs, in display order. Resonance leads (the default landing); Profile & Settings trails — it is
 *  a real tab now (ADR-788), NOT a header button, so Plan & Billing + Team + Reviews are one tap away. */
// ONE NAME PER AREA (SCAN-1442, owner 2026-12-01, settings audit "Changes 1 to 10"): the money tab is
// "Money" and the content tab is "Content" on the rail, the tab, the page title and the back link. They
// were "Offerings & Money" / "Offerings and Money" / "Money" / "Offerings" and "Content & Programs" /
// "Gather", four names and two names for one place each.
export const SPACE_HUB_SECTIONS: readonly { key: SpaceHubSection; label: string; blurb: string }[] = [
  { key: 'dashboard', label: 'Home', blurb: 'Your command center: revenue, members, what needs attention, and the latest activity.' },
  // The CRM tab's name is NAMING.md's "People & Messages" (ADR-1999, was Community Resonance under ADR-827), never the bare
  // "Resonance", which is also the feed sort and the match header inside the tab (ADR-1745).
  // Each blurb names what the tab's catalog rows actually hold (ADR-1745 audit): lead capture and
  // automation sit on this tab, not Marketing, and no Space tool sells tickets (events do).
  // CONTACTS and EMAIL (owner 2026-12-29, card "A. Your people block under Home": "People & Messages is not the
  // right name"). The tab holds the people; the inbox is the Messages row and email is the Email app. The
  // marketing tab opens the Email app, so it wears that name.
  { key: 'resonance', label: 'Contacts', blurb: 'Your people: contacts, the pipeline, lead capture, capture links, and cards shared with the team.' },
  { key: 'marketing', label: 'Email', blurb: 'Write, send and automate email to your people, and see how it does.' },
  { key: 'offerings', label: 'Money', blurb: 'Getting paid, and everything your space sells: bookings, memberships, donations, and the shop.' },
  { key: 'programs', label: 'Content', blurb: 'What your space teaches and hosts: the calendar, practices, journeys, circles, recordings, and images.' },
  { key: 'settings', label: 'Profile & Settings', blurb: 'Your identity and brand, team and collaborators, reviews, plan and billing, and the danger zone.' },
]

/** The default landing tab: the command-center Home (ADR-796). */
const DEFAULT_HUB_SECTION: SpaceHubSection = 'dashboard'

/** Narrow an arbitrary `?section=` value to a known hub tab, defaulting to the command-center Home
 *  (`DEFAULT_HUB_SECTION`, ADR-796). PURE. */
export function asHubSection(raw: string | null | undefined): SpaceHubSection {
  return SPACE_HUB_SECTIONS.some((s) => s.key === raw) ? (raw as SpaceHubSection) : DEFAULT_HUB_SECTION
}

/**
 * The hub category a module belongs to, or null when it is excluded from the hub. PURE. Drives which browse
 * category a card renders under, and whether it is a header Profile & Settings row instead of a browse card.
 *
 * 🔴 THE TAB IS READ, NEVER GUESSED (ADR-1313). This function was four hard-coded id lists followed by a
 * bare `return 'offerings'`, so every catalog row added after it was written became a money feature unless
 * somebody remembered to edit a list — and three had, while `space.automation` sat in the marketing list
 * with its parent box in Resonance. The tab is a REQUIRED field on the catalog row now (`SpaceModule.hub`),
 * which makes an undeclared row a compile error instead of a silent default. Adding a module means adding
 * one field to its row; it never means editing this function.
 *
 * `'none'` is the declared EXCLUSION: Page (page editing lives on the admin rail, not the hub), the Content
 * box, and the Offerings and money box. The two boxes are excluded for the same reason — the hub's Content &
 * Programs and Offerings & Money TABS *are* those boxes, so a card linking back to the tab you are standing
 * on is a circular row. Their tools still render as cards there, so nothing inside either is lost.
 */
export function sectionForModule(module: SpaceModule): SpaceHubSection | null {
  return module.hub === 'none' ? null : module.hub
}

/** Whether a module renders on the header-level Profile & Settings surface (vs a browse category). PURE. */
export function isSettingsModule(module: SpaceModule): boolean {
  return sectionForModule(module) === 'settings'
}

/** The display name for each section (including the header-level Profile & Settings surface). */
export const SPACE_HUB_SECTION_LABEL: Record<SpaceHubSection, string> = {
  dashboard: 'Home',
  resonance: 'Contacts',
  marketing: 'Email',
  offerings: 'Money',
  programs: 'Content',
  settings: 'Profile & Settings',
}

/** Every tool + setting in the hub as a flat search item (label · where it opens · its category), for the
 *  header finder. Built from the ONE catalog; excludes the removed Page module + Danger (not a destination).
 *  PURE. Gating is not applied here — each target self-gates — so the finder can surface anything by name. */
export function hubSearchItems(slug: string): { label: string; href: string; section: string }[] {
  const out: { label: string; href: string; section: string }[] = []
  for (const m of SPACE_MODULES) {
    if (m.id === 'space.danger') continue
    const sec = sectionForModule(m)
    if (!sec) continue
    const href = panelHrefForModule(m, slug)
    if (!href) continue
    out.push({ label: m.label, href, section: SPACE_HUB_SECTION_LABEL[sec] })
  }
  return out
}

// ── GROUP HEADERS WITHIN A TAB (LIVE-294) ───────────────────────────────────────────────────────
//
// A THIRD axis, independent of the other two: `hub` says which TAB a module renders on, `parent` says
// which BOX owns it, and this says which labelled RUN of cards it sits in on that tab.
//
// 🔴 IT IS NOT A SUB-MENU, and the distinction is the owner directive console.tsx carries: "every
// feature is a top-level card WITHIN the category". Every module in a group stays a top-level card in
// a flat <ul>; this only puts a heading above a run of them. Grouping by `parent` instead would nest
// Booking/Memberships/Donations/Get paid UNDER an "Offerings and money" card, which is a sub-menu
// wearing another name.
//
// Declared as an ID LIST rather than derived, because nothing in the catalog separates these: every
// Offerings row shares `family: 'offerings'` and `slot: 'engage'`. An id list is also the shape this
// file already uses twice (the settings ids, the excluded ids) — one house pattern, one place to read.
interface SpaceHubGroup {
  key: string
  section: SpaceHubSection
  label: string
  ids: readonly string[]
}

export const SPACE_HUB_GROUPS: readonly SpaceHubGroup[] = [
  // Order is intent: set up getting paid, then what you sell, then what you pay us.
  { key: 'offerings.getpaid', section: 'offerings', label: 'Get paid', ids: ['space.payments'] },
  {
    key: 'offerings.sell',
    section: 'offerings',
    label: 'What you sell',
    ids: ['space.booking', 'space.memberships', 'space.donations', 'space.services'],
  },
]

/** The group key a module renders under on its tab, or null when it has none. A module in no group
 *  falls into the TAIL, which is why adding a catalog row can never make a card disappear. PURE. */
export function groupForCard(module: SpaceModule, section: SpaceHubSection): string | null {
  return SPACE_HUB_GROUPS.find((g) => g.section === section && g.ids.includes(module.id))?.key ?? null
}
