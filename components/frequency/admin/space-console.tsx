import 'server-only'
import type { ReactNode } from 'react'
import { getCachedViewerProfile, getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceCapabilities, resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { workSeat } from '@/lib/spaces/work-seat'
import { isConsoleSpaceType } from '@/lib/spaces/types'
import { SPACE_MODULES } from '@/lib/admin/modules/space-modules'
import { SPACE_HUB_SECTIONS, sectionForModule, type SpaceHubSection } from '@/lib/admin/modules/space-hub'
import { siteAdminHandoffPath } from '@/lib/sites/site-admin-pass'
import { resolveOperatorContext } from '@/lib/context/resolve-context'
import { getUnreadCount } from '@/app/(main)/notifications/actions'
import { loadLaunchBox } from '@/lib/launch/box'
import { launchSystemEnabled } from '@/lib/launch/enabled'
import type { FqIconName } from '@/components/frequency/icon'
import { AdminShell } from './admin-shell'
import { FrequencyAdminConsole } from './admin-console'
import { isStaff } from '@/lib/core/roles'
import { getStaffMember } from '@/lib/staff'
import type { AdminNavItem } from './nav-model'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { FREQUENCY_FACE_SLUG, frequencyWorkRedirect, isFrequencyFace } from '@/lib/spaces/frequency-face'
import { getRootSpaceSlug } from '@/lib/spaces/root-slug'

// THE SPACE CONSOLE IN THE FREQUENCY SHELL (/spaces/<slug>/manage, /crm and /settings under
// SITE_DESIGN === 'frequency'). The sidebar is the console's own hub tabs, SPACE_HUB_SECTIONS (the
// route-local grouping over SPACE_MODULES the DAWN HubNav renders), in their order; each tab also claims
// the pages its catalog rows deep-link to, so /spaces/<slug>/settings/offerings lights Offerings & Money.
// One door is added after Home: the Space website editor ("Page editor" in the design), through the
// existing handoff the Leadership page uses (siteAdminHandoffPath), and only for a real manager, because a
// staff preview pass cannot open the editor.
//
// The gate here is framing only. A viewer who cannot manage this Space gets the page bare, and the page's
// own gate (notFound) decides; nothing is revealed by the chrome.

const SECTION_ICON: Record<SpaceHubSection, FqIconName> = {
  dashboard: 'space',
  resonance: 'contacts',
  marketing: 'nudge',
  offerings: 'membership',
  programs: 'program',
  settings: 'settings',
}

/** The phone bar's five slots (the fifth is More): the short labels, in the owner's order. The page title
 *  keeps the full tab name. Today takes slot 0 (its own row below). Marketing, Content & Programs and Profile &
 *  Settings fall into the More sheet.
 *  WHY PROGRAMS LEFT THE BAR (owner 2026-11-29, decision card "Yes, Today replaces one slot": the least used of
 *  the four moves into More): Programs was the slot the 2026-10-20 phone proposal already named as the one to
 *  give up (its alternative put Marketing in the bar and Programs in More), and its one daily phone door, the
 *  Calendar (lib/spaces/console-thumb.ts, LIVE-704), now has its own row outside the tab. Community (people,
 *  CRM) and Money (Shop orders, Check in) still hold daily phone doors. */
// EMAIL ON THE BAR (owner 2026-12-29, card "A. Your people block under Home"): the bar is Today, Home, Email,
// Contacts, More. Money moves into the More sheet with the rest.
const PHONE_SLOT: Partial<Record<SpaceHubSection, { label: string; slot: number }>> = {
  dashboard: { label: 'Home', slot: 1 },
  resonance: { label: 'Contacts', slot: 3 },
}

/** The sidebar's headings, top to bottom. Today and Home sit above them, alone. Then the people you talk to
 *  (Email, Messages, Contacts), the work you run, what you show people, how the money and the reach work, and
 *  the Space itself (owner 2026-12-29, card "A. Your people block under Home": "We have this extensive email
 *  system, and we need to have that up front"). */
const NAV_GROUP = {
  people: 'Your people',
  work: 'Your work',
  public: 'Your public pages',
  grow: 'Money and reach',
  space: 'Your Space',
} as const

/** The pages that belong to a tab but are not a catalog deep link: the page-layout, mode and menu pages and
 *  the guided setup are settings of the Space itself, so they light Profile & Settings. */
const SETTINGS_PAGES = ['manage/layout', 'manage/mode', 'manage/modules', 'setup']

/** The hub tabs as sidebar rows, each claiming its catalog rows' pages, in groups. PURE. */
/** A Collaborator's whole menu: their To-dos. The projects they are on open from there. */
function collaboratorNavItems(slug: string): AdminNavItem[] {
  return [{ key: 'todos', label: 'To-dos', href: `/spaces/${slug}/settings/todos`, icon: 'projects', match: [`/spaces/${slug}/settings/plans`], phone: { label: 'To-dos', slot: 0 } }]
}

export function spaceNavItems(slug: string, editor: boolean): AdminNavItem[] {
  const base = `/spaces/${slug}`
  const tab = new Map<string, AdminNavItem>(SPACE_HUB_SECTIONS.map((section) => [section.key, {
    key: section.key,
    label: section.label,
    href: section.key === 'dashboard' ? `${base}/manage` : `${base}/manage?section=${section.key}`,
    icon: SECTION_ICON[section.key],
    phone: PHONE_SLOT[section.key],
    match: [
      ...SPACE_MODULES.flatMap((module) => {
        // Check in and Calendar have their own rows below, so their tabs do not also claim their pages.
        // Deals (the CRM board) has its own row too, since owner 2026-11-30 ("Add deals links to console").
        if (module.id === 'space.scanners' || module.id === 'space.calendar' || module.id === 'space.crm' || sectionForModule(module) !== section.key || !module.deepLink) return []
        const path = module.deepLink(slug).split('#')[0]
        return path === `${base}/manage` ? [] : [path]
      }),
      ...(section.key === 'settings' ? SETTINGS_PAGES.map((page) => `${base}/${page}`) : []),
    ],
  }]))
  const row = (key: string, group: string): AdminNavItem => ({ ...tab.get(key)!, group })
  // SPOTLIGHT (LIVE-851): the link page you share. It is one of the two pages the public sees, so it sits
  // beside the page editor near the top instead of inside a tab. Open to a staff preview too (read only).
  const spotlight: AdminNavItem = { key: 'spotlight', label: 'Spotlight', href: `${base}/manage/spotlight`, icon: 'link', group: NAV_GROUP.public }
  // CHECK IN (LIVE-1177): the door and card programming have their own row, under Your Space right above
  // Profile & Settings, so it is never a search. No phone slot, so under 960px it sits in the More sheet.
  const checkin: AdminNavItem = { key: 'checkin', label: 'Check in', href: `${base}/settings/offerings?tab=checkin`, icon: 'checkin', group: NAV_GROUP.space }
  // CALENDAR (owner 2026-11-29: "We need to make the Calendar for spaces more prevalent. It's a major feature,
  // let's drop it right under Home on the left menu."): the Space calendar desk (the space.calendar catalog row's
  // own page), alone under Home above the group headings. The page gates itself on the events feature.
  const calendar: AdminNavItem = { key: 'calendar', label: 'Calendar', href: `${base}/settings/calendar`, icon: 'event' }
  // TODAY (SCAN-1399, the "four places" plan, ADR-1994): the one to-do list of what needs you, first in the
  // menu above Home and first in the phone bar. Its page reads lib/work/needs-you.ts and gates itself like the
  // calendar does.
  const today: AdminNavItem = { key: 'today', label: 'Today', href: `${base}/settings/today`, icon: 'sun', phone: { label: 'Today', slot: 0 } }
  // PROJECTS (SCAN-1403, ADR-2001): every project the Space is running, under Calendar. Deals are not a place
  // of their own (owner 2026-12-01: "roll everything into Projects. Deals are just a thing you can do with
  // Projects"): a deal is a project's deal details, worked from the same list and drawer.
  const plans: AdminNavItem = { key: 'plans', label: 'Projects', href: `${base}/settings/plans`, icon: 'projects', match: [`${base}/settings/todos`] }
  const editorDoor: AdminNavItem[] = editor
    ? [{ key: 'editor', label: 'Page editor', href: siteAdminHandoffPath(slug, 'editor'), icon: 'page', external: true, group: NAV_GROUP.public }]
    : []
  // EMAIL (owner 2026-12-29): the Email app has its own row, first under Home. It was hidden behind a Marketing
  // row that redirected into the app. A Space whose plan has no email still gets the row: the old Email pages
  // show the plan lock. The Marketing tab's own address stays lit here, since it opens the same app.
  const email: AdminNavItem = {
    key: 'email',
    label: 'Email',
    href: `${base}/email`,
    icon: 'send',
    group: NAV_GROUP.people,
    phone: { label: 'Email', slot: 2 },
    match: [`${base}/manage?section=marketing`, `${base}/marketing`, `${base}/settings/email`, `${base}/settings/email-style`],
  }
  // MESSAGES: every reply, site chat, contact form and booking in one inbox. It opens through the Conversations
  // door, which forwards into the Email app's Messages screen when the app is open and keeps its lock otherwise.
  // Messages is its own row, so the Email row's /email prefix must not claim it (a longer match wins).
  const messages: AdminNavItem = {
    key: 'messages',
    label: 'Messages',
    href: `${base}/crm/conversations`,
    icon: 'message',
    group: NAV_GROUP.people,
    match: [`${base}/email/messages`],
  }
  // CONTACTS (was People & Messages): the people, lead capture, capture links and Automation rules. The inbox moved
  // to Messages.
  const contacts: AdminNavItem = { ...row('resonance', NAV_GROUP.people), match: (tab.get('resonance')!.match ?? []).filter((m) => m !== `${base}/crm/conversations`) }
  // REACH: QR codes, Your reach and Collective listings. They were cards on the Marketing tab, which now opens
  // Email, so they get a row of their own again.
  const reach: AdminNavItem = {
    key: 'reach',
    label: 'Reach',
    href: `${base}/settings/qr`,
    icon: 'qr',
    group: NAV_GROUP.grow,
    match: [`${base}/settings/reach`, `${base}/settings/cross-listing`],
  }
  return [
    today,
    tab.get('dashboard')!,
    email,
    messages,
    contacts,
    { ...calendar, group: NAV_GROUP.work },
    { ...plans, group: NAV_GROUP.work },
    row('programs', NAV_GROUP.work),
    ...editorDoor,
    spotlight,
    row('offerings', NAV_GROUP.grow),
    reach,
    checkin,
    row('settings', NAV_GROUP.space),
  ]
}

export async function FrequencySpaceConsole({ slug, children }: { slug: string; children: ReactNode }) {
  const caller = await getCallerProfile()
  if (!caller) return children
  const space = await getVisibleSpaceBySlug(slug, caller.id)
  if (!space) return children
  // THE FREQUENCY ROOT SPACE IS RUN FROM THE ADMIN CONSOLE (owner 2026-11-30: "Console pages must stay inside
  // the console"). Its Calendar and Plans are the Admin console's Calendar and Plans rows (/admin/calendar and
  // /admin/plans open them), so platform staff see those pages in the Admin console's frame, with the row lit.
  // Without this the root Space, which has no Space console of its own, drew them bare.
  if (space.type === 'root') {
    if (!isStaff(caller.webRole)) return children
    const staff = await getStaffMember().catch(() => null)
    return (
      <FrequencyAdminConsole
        profileId={caller.id}
        role={caller.community_role}
        webRole={caller.webRole}
        staffRole={staff?.role ?? null}
        rootSlug={space.slug}
        // The Frequency Space row stays in the rail on the back office's own pages too (Projects, To-dos,
        // Calendar), the same rows the admin layout passes (ADR-2027: "also shown on every admin page").
        face={{ slug: FREQUENCY_FACE_SLUG, items: spaceNavItems(FREQUENCY_FACE_SLUG, false) }}
      >
        {children}
      </FrequencyAdminConsole>
    )
  }
  if (!isConsoleSpaceType(space.type)) return children
  const { canManage, staffViewing } = await resolveSpaceManageAccess(space, caller.id, caller.webRole)
  // A COLLABORATOR (build brief 2026-12-15, step 6) gets the console frame with the one place they can
  // use, their To-dos. Everything else is left out of the menu, never greyed; each page still gates itself.
  const collaborator = !canManage && !staffViewing && workSeat(await getSpaceCapabilities(space, caller.id)) === 'collaborator'
  if (!canManage && !staffViewing && !collaborator) return children
  // THE FREQUENCY SPACE IS THE ADMIN CONSOLE SEEN FROM OUTSIDE (owner 2026-12-15, card "One console, linked";
  // lib/spaces/frequency-face.ts). For platform staff its pages draw in the admin frame under the "Frequency
  // Space" row, and its Today, Projects and To-dos open the platform's own, so there is one list of each.
  // Anyone else on its team keeps the ordinary Space console below.
  if (isFrequencyFace(space.slug) && isStaff(caller.webRole)) {
    const h = await headers()
    const to = frequencyWorkRedirect(h.get('x-pathname') ?? '', h.get('x-search') ?? '', await getRootSpaceSlug())
    if (to) redirect(to)
    const staff = await getStaffMember().catch(() => null)
    return (
      <FrequencyAdminConsole
        profileId={caller.id}
        role={caller.community_role}
        webRole={caller.webRole}
        staffRole={staff?.role ?? null}
        face={{ slug: FREQUENCY_FACE_SLUG, items: spaceNavItems(FREQUENCY_FACE_SLUG, canManage) }}
      >
        {children}
      </FrequencyAdminConsole>
    )
  }

  const [me, contexts, unread] = await Promise.all([
    getCachedViewerProfile(),
    resolveOperatorContext({ id: caller.id, webRole: caller.webRole }),
    getUnreadCount().catch(() => 0),
  ])
  const name = space.brandName?.trim() || space.name
  const role = space.ownerProfileId === caller.id ? 'Owner' : canManage ? 'Team' : collaborator ? 'Collaborator' : 'Staff preview'
  const items = collaborator ? collaboratorNavItems(space.slug) : spaceNavItems(space.slug, canManage)

  return (
    <AdminShell
      withinMain
      homeHref={collaborator ? `/spaces/${space.slug}/settings/todos` : `/spaces/${space.slug}/manage`}
      crumbRoot={name}
      navLabel={`${name} console`}
      space={{
        name,
        role: `Space · ${role}`,
        avatarUrl: space.brandLogoUrl ?? space.coverImageUrl ?? null,
        switchTo: contexts.available.flatMap((option) => {
          if (option.kind === 'operator' && option.spaceId !== space.id) return [{ key: option.spaceId, label: option.label, href: option.href, avatarUrl: option.logoUrl }]
          if (option.kind === 'admin') return [{ key: 'admin', label: option.label, href: option.href, avatarUrl: null }]
          return []
        }),
      }}
      items={items}
      links={[
        { key: 'public', label: 'View public page', href: `/spaces/${space.slug}` },
        ...(space.domain ? [{ key: 'website', label: 'Your website', href: `https://${space.domain}`, external: true }] : []),
        { key: 'feed', label: 'Feed', href: '/feed' },
        // LIVE-2337: the Space team's own events (what they host, what they are going to, and this
        // Space's upcoming events beside every other Space they run), not the community-wide list.
        { key: 'events', label: 'My events', href: '/events/mine' },
        { key: 'help', label: 'Help', href: '/help' },
        { key: 'support', label: 'Contact support', href: '/support' },
      ]}
      search={{ href: collaborator ? '/search' : `/spaces/${space.slug}/manage?section=resonance`, label: 'Search people, events' }}
      alerts={{ href: '/inbox', unread }}
      me={{ name: me?.display_name ?? 'You', avatarUrl: me?.avatar_url ?? null, href: '/profile' }}
      // The same Finish setup pill the members header shows, from the same loader (LIVE-2320). It reads the
      // signed-in member's own launch, so a staff preview of someone else's Space sees their own or none.
      launch={launchSystemEnabled() ? loadLaunchBox() : undefined}
    >
      {children}
    </AdminShell>
  )
}
