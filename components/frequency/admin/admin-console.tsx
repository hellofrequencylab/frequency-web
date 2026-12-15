import 'server-only'
import type { ReactNode } from 'react'
import { getMenu } from '@/lib/menus/read'
import { getCachedViewerProfile } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { resolveOperatorContext } from '@/lib/context/resolve-context'
import { getUnreadCount } from '@/app/(main)/notifications/actions'
import { canSeeMenuItem, flattenCategoryTree, viewerRoleFor, type MenuViewer } from '@/components/layout/menu-role'
import type { ResolvedCategory, ResolvedItem } from '@/lib/menus/types'
import { isStaff, type CommunityRole, type WebRole } from '@/lib/core/roles'
import { staffCan, type StaffRole } from '@/lib/core/staff-roles'
import { canModeratePlatform } from '@/lib/moderation/scope'
import type { FqIconName } from '@/components/frequency/icon'
import { AdminShell } from './admin-shell'
import type { AdminNavItem } from './nav-model'
import { foldTabFamilies } from './tab-families'

// THE OPERATOR CONSOLE IN THE FREQUENCY SHELL (/admin, SITE_DESIGN === 'frequency'). The sidebar is the
// admin_header menu (lib/menus/read, the DB override over its code default, which derives from STUDIO_LEAVES,
// a registered catalog): one row per Studio world, landing on the world's own page, and the active world's
// pages beneath it. Every row passes the same two-axis gate the DAWN sub-nav uses (canSeeMenuItem), so a
// link shows only when the viewer can reach it; the pages still re-gate server-side (requireAdmin).
//
// THE MODERATION BADGE is real: the count of pending community reports (the same head-count the DAWN info
// rail reads), shown on whichever visible row lands on /admin/moderation and summed onto its world row.

const MODERATION_HREF = '/admin/moderation'

/** A Studio world's sprite icon, by its label; the menu stores lucide names, the sprite has its own set. */
const WORLD_ICON: Record<string, FqIconName> = {
  overview: 'space',
  community: 'contacts',
  growth: 'chart',
  content: 'lesson',
  'resonance crm': 'standing',
  'vera ai': 'vera',
  platform: 'settings',
}

/** The pending report queue, fail-quiet: a read error shows no badge rather than a wrong one. The count is
 *  platform-wide, so it is read only for a viewer whose queue IS platform-wide (a platform moderator or
 *  community-write staff, scopeReportsToViewer); a Circle host's queue is narrowed to their own Circles, so
 *  they get no badge rather than a number that counts reports they cannot open. */
async function pendingReports(webRole: WebRole, staffRole: StaffRole | null): Promise<number> {
  if (!canModeratePlatform(webRole) && !staffCan(staffRole, 'community', 'write')) return 0
  try {
    const { count } = await createAdminClient().from('reports').select('id', { count: 'exact', head: true }).eq('status', 'pending')
    return count ?? 0
  } catch {
    return 0
  }
}

/** THE FOUR PLACES, AT THE TOP OF THE ADMIN MENU (owner 2026-11-30: "The main Frequency console should have a
 *  full calendar + project management"; ADR-1994). The platform's own Today, Calendar and Projects, in the order
 *  every Space console lists them, above the Studio worlds. Calendar and Projects draw the Frequency root
 *  Space's pages; deals live inside Projects (owner 2026-12-01: "Deals are just a thing you can do with Projects"). Staff only: each page re-gates (requireAdmin('admin')). */
export const PLATFORM_PLACES: readonly AdminNavItem[] = [
  { key: 'today', label: 'Today', href: '/admin/today', icon: 'sun' },
  { key: 'calendar', label: 'Calendar', href: '/admin/calendar', icon: 'event' },
  { key: 'plans', label: 'Projects', href: '/admin/plans', icon: 'projects' },
  // Team is its own place, after Projects and before the worlds (owner 2026-12-14: "Move Team to the main menu,
  // under Projects, before Community"; it was a child of Projects since 2026-12-13). Onboarding stays under it.
  { key: 'team', label: 'Team', href: '/admin/team', icon: 'crew', children: [{ key: 'team-onboarding', label: 'Onboarding', href: '/admin/team/onboarding' }] },
]

/** The places with the root Space's own pages claimed, so the row stays lit on the page /admin/calendar and
 *  /admin/plans open (/spaces/<root>/settings/calendar and /plans), which this console now frames. PURE. */
export function platformPlaces(rootSlug: string | null): AdminNavItem[] {
  if (!rootSlug) return [...PLATFORM_PLACES]
  // To-dos is a screen of Projects, so the Projects row stays lit on it too.
  const own: Record<string, string[]> = { calendar: ['calendar'], plans: ['plans', 'todos'] }
  return PLATFORM_PLACES.map((p) => (own[p.key] ? { ...p, match: [...(p.match ?? []), ...own[p.key].map((seg) => `/spaces/${rootSlug}/settings/${seg}`)] } : p))
}

/** THE FREQUENCY SPACE, AS A PLACE IN THE ADMIN RAIL (owner 2026-12-15, card "One console, linked";
 *  lib/spaces/frequency-face.ts). The branded public Space (`hq`) is the admin console seen from the outside, so
 *  its console rows sit here, under one row after Team, instead of in a second console. Its Today and Projects
 *  are left out: they are the platform's own (Today, Projects above), which the face's pages redirect to.
 *  Home becomes the row itself. PURE over the Space console's own rows (spaceNavItems). */
export function frequencySpacePlace(face: { slug: string; items: readonly AdminNavItem[] }): AdminNavItem {
  const base = `/spaces/${face.slug}`
  const skip = new Set(['today', 'plans', 'dashboard'])
  return {
    key: 'frequency-space',
    label: 'Frequency Space',
    href: `${base}/manage`,
    icon: 'space',
    match: [`${base}/settings`, `${base}/crm`, `${base}/marketing`, `${base}/journeys`, `${base}/practices`, `${base}/loom`, `${base}/setup`],
    children: face.items
      .filter((item) => !skip.has(item.key))
      .map((item) => ({ key: `face-${item.key}`, label: item.label, href: item.href, external: item.external, match: item.match })),
  }
}

/** The whole rail, top to bottom: Today, then Overview (the /admin exec read), then Calendar and Projects,
 *  then the other worlds (owner 2026-12-02: "Move Overview under today and before calendar"). A place drawn at
 *  the top is not listed again inside its world. Without an Overview row (a viewer it is hidden from) the
 *  places keep their own order. PURE. */
export function adminRail(places: readonly AdminNavItem[], worlds: readonly AdminNavItem[]): AdminNavItem[] {
  const placed = new Set(places.flatMap((p) => [p.href, ...(p.children ?? []).map((c) => c.href)]))
  const rows = worlds.map((row) => ({ ...row, children: row.children?.filter((c) => !placed.has(c.href)) }))
  const overview = rows.find((row) => row.href === '/admin')
  const rest = rows.filter((row) => row !== overview)
  const [first, ...after] = places
  if (!overview || !first || first.key !== 'today') return [...places, ...rows]
  return [first, overview, ...after, ...rest]
}

/** Project the admin_header categories onto sidebar rows. PURE over its inputs. */
export function adminNavItems(categories: ResolvedCategory[], viewer: MenuViewer, reports: number): AdminNavItem[] {
  const out: AdminNavItem[] = []
  for (const category of categories) {
    // A section shows when any page in it is reachable (ADR-1745). Each item carries its own page's
    // gate, so a section that groups tools by job (Growth holds QR Studio, Platform holds Market) must
    // not hide a tool behind a neighbour's floor.
    const visible = (item: ResolvedItem) => !!item.href && canSeeMenuItem(item, viewer)
    // Each leaf remembers the sub-group it sits in, so the sidebar draws the section's job groups as
    // small headings (ADR-1745: no run of more than seven links without one).
    const groupOf = new Map<string, string>()
    for (const child of category.children) {
      for (const item of flattenCategoryTree(child, visible)) if (child.label) groupOf.set(item.id, child.label)
    }
    const leaves = flattenCategoryTree(category, visible)
    const landing = leaves[0]
    if (!landing) continue
    const label = category.label ?? landing.label
    const badge = (href: string) => (href === MODERATION_HREF && reports > 0 ? reports : undefined)
    out.push({
      key: category.id,
      label,
      href: landing.href,
      icon: WORLD_ICON[label.toLowerCase()] ?? 'compass',
      badge: badge(landing.href),
      children: foldTabFamilies(leaves.slice(1).filter((leaf) => leaf.href !== landing.href).map((leaf) => ({ key: leaf.id, label: leaf.label, href: leaf.href, badge: badge(leaf.href), group: groupOf.get(leaf.id) }))),
    })
  }
  return out
}

export async function FrequencyAdminConsole({ profileId, role, webRole, staffRole, rootSlug = null, face = null, children }: {
  profileId: string
  role: CommunityRole
  webRole: WebRole
  staffRole: StaffRole | null
  /** The Frequency root Space's handle, when this console frames one of its pages (space-console.tsx). */
  rootSlug?: string | null
  /** The Frequency Space's console rows (spaceNavItems over `hq`), drawn as one place after Team. Staff only. */
  face?: { slug: string; items: readonly AdminNavItem[] } | null
  children: ReactNode
}) {
  const viewer: MenuViewer = { viewerRole: viewerRoleFor({ loggedIn: true, communityRole: role, webRole }), staffRole }
  const [menu, reports, me, contexts, unread] = await Promise.all([
    getMenu('admin_header'),
    pendingReports(webRole, staffRole),
    getCachedViewerProfile(),
    resolveOperatorContext({ id: profileId, webRole }),
    getUnreadCount().catch(() => 0),
  ])
  const places = isStaff(webRole) ? [...platformPlaces(rootSlug), ...(face ? [frequencySpacePlace(face)] : [])] : []
  const items = adminRail(places, adminNavItems(menu.categories, viewer, reports))
  const name = me?.display_name ?? 'You'
  return (
    <AdminShell
      withinMain
      homeHref="/admin"
      crumbRoot="Frequency"
      navLabel="Admin"
      space={{
        name: 'Frequency',
        role: 'Platform · Staff',
        avatarUrl: null,
        switchTo: contexts.available.flatMap((option) => option.kind === 'operator' ? [{ key: option.spaceId, label: option.label, href: option.href, avatarUrl: option.logoUrl }] : []),
      }}
      items={items}
      topMenu
      links={[
        { key: 'feed', label: 'Feed', href: '/feed' },
        { key: 'site', label: 'Site home', href: '/?home' },
        ...(face && isStaff(webRole) ? [{ key: 'frequency-space', label: 'Frequency Space page', href: `/spaces/${face.slug}` }] : []),
        { key: 'help', label: 'Help', href: '/help' },
        ...(items.some((i) => i.href === '/admin/support' || i.children?.some((c) => c.href === '/admin/support')) ? [{ key: 'support', label: 'Support inbox', href: '/admin/support' }] : []),
      ]}
      search={{ href: '/search', label: 'Search people, events' }}
      alerts={{ href: '/inbox', unread }}
      me={{ name, avatarUrl: me?.avatar_url ?? null, href: '/profile' }}
    >
      {children}
    </AdminShell>
  )
}
