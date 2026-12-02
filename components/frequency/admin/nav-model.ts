// THE FREQUENCY ADMIN SHELL'S NAV MODEL (design_handoff/frequency/templates/admin/shell.js). Pure data and
// one pure resolver, shared by the server builders (which turn the registered menu catalogs into these rows)
// and the client nav (which marks the active row from the URL). No row is typed here: every item a shell
// renders is projected from a registered catalog or a route-local hub registry by its builder
// (docs/MENU-CONTRACT.md), so this file only describes the shape.

import type { FqEditorIconName, FqIconName } from '@/components/frequency/icon'

/** One link in the sidebar. `badge` is a live count (the Moderation queue); omitted or 0 shows nothing. */
export interface AdminNavLeaf {
  key: string
  label: string
  href: string
  badge?: number
  /** A door that leaves the app router (a route handler that redirects to another host): a plain anchor. */
  external?: boolean
  /** The job group a child link sits in (a section's sub-heading, ADR-1745); the sidebar draws a heading
   *  wherever it changes. Omitted on top-level rows. */
  group?: string
  /** Extra paths that also belong to this link (the other tabs of its tab family, SCAN-1446). */
  match?: string[]
}

/** A top-level sidebar row. `children` render beneath it while it is active (an admin world's pages);
 *  `match` lists extra paths that also belong to it (a Space settings page under its hub tab). */
export interface AdminNavItem extends AdminNavLeaf {
  icon: FqIconName | FqEditorIconName
  children?: AdminNavLeaf[]
  match?: string[]
  /** A slot in the phone's bottom bar (under 960px): its short label and its place from the left. With no
   *  row carrying one, the first four in-app rows fill the bar. Rows without a slot sit in the More sheet. */
  phone?: { label: string; slot: number }
}

/** The rows that fill the phone bar, left to right, and the rows that fall into More. PURE. */
export function phoneSlots(items: AdminNavItem[], max = 4): { tabs: (AdminNavItem & { phoneLabel: string })[]; more: AdminNavItem[] } {
  const marked = items.filter((item) => item.phone && !item.external)
  const picked = marked.length > 0
    ? [...marked].sort((a, b) => a.phone!.slot - b.phone!.slot).slice(0, max)
    : items.filter((item) => !item.external).slice(0, max)
  return {
    tabs: picked.map((item) => ({ ...item, phoneLabel: item.phone?.label ?? item.label })),
    more: items.filter((item) => !picked.includes(item)),
  }
}

/** How well one href describes the current location: -1 for no match, else longer paths and more
 *  matching query keys score higher. A query in the href must match the URL exactly; a path matches
 *  itself and anything beneath it. PURE. */
export function hrefScore(href: string, pathname: string, search: URLSearchParams): number {
  const [rawPath, query = ''] = href.split('#')[0].split('?')
  const path = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') : rawPath
  if (!(pathname === path || pathname.startsWith(`${path}/`))) return -1
  const wanted = new URLSearchParams(query)
  let keys = 0
  for (const [key, value] of wanted) {
    if (search.get(key) !== value) return -1
    keys++
  }
  return path.length * 10 + keys
}

function bestScore(hrefs: string[], pathname: string, search: URLSearchParams): number {
  return hrefs.reduce((best, href) => Math.max(best, hrefScore(href, pathname, search)), -1)
}

/** The active top-level row and the active child inside it, by the best-scoring href. PURE. */
export function activeNav(
  items: AdminNavItem[],
  pathname: string,
  search: URLSearchParams,
): { item: AdminNavItem | null; leaf: AdminNavLeaf | null } {
  let item: AdminNavItem | null = null
  let top = -1
  for (const candidate of items) {
    const score = bestScore([candidate.href, ...(candidate.children ?? []).flatMap((c) => [c.href, ...(c.match ?? [])]), ...(candidate.match ?? [])], pathname, search)
    if (score > top) { top = score; item = candidate }
  }
  if (!item) return { item: null, leaf: null }
  let leaf: AdminNavLeaf | null = null
  let leafTop = -1
  for (const child of item.children ?? []) {
    const score = bestScore([child.href, ...(child.match ?? [])], pathname, search)
    if (score > leafTop) { leafTop = score; leaf = child }
  }
  return { item, leaf }
}

/** A top-level row's badge: its own, else the sum of its children's (so a folded world still shows the
 *  Moderation count). PURE. */
export function itemBadge(item: AdminNavItem): number {
  if (item.badge) return item.badge
  return (item.children ?? []).reduce((sum, child) => sum + (child.badge ?? 0), 0)
}

/** One job group of a section's pages on the top menu: its heading and the pages under it. */
interface AdminMenuGroup {
  label: string
  leaves: AdminNavLeaf[]
}

/** A section's pages grouped by the job heading each already carries (ADR-1745), in menu order. A section
 *  whose pages carry no heading comes back as one unlabelled group. Every child lands in exactly one group,
 *  so nothing the sidebar listed is lost. PURE. */
export function menuGroups(item: AdminNavItem): AdminMenuGroup[] {
  const out: AdminMenuGroup[] = []
  for (const leaf of item.children ?? []) {
    const label = leaf.group ?? ''
    const last = out[out.length - 1]
    if (last && last.label === label) last.leaves.push(leaf)
    else out.push({ label, leaves: [leaf] })
  }
  return out
}

/** The transition type a menu link carries so the page slides the way the menu reads: to a later entry slides
 *  forward (the old page leaves left), to an earlier one slides back. No type when either end is unknown or
 *  they are the same entry, so a link that does not move you across the menu does not animate. PURE. */
export function slideTypes(order: readonly string[], from: string | null | undefined, to: string): string[] | undefined {
  if (!from || from === to) return undefined
  const a = order.indexOf(from)
  const b = order.indexOf(to)
  if (a < 0 || b < 0) return undefined
  return [b > a ? 'nav-forward' : 'nav-back']
}

/** Whether the top menu should be folded away after a scroll from `prevY` to `y`: it tucks up once you are
 *  past the top of the page and scrolling down, and comes back on any scroll up or at the top. Small
 *  movements (under `slack` px) keep the state, so a trackpad's jitter does not flicker it. PURE. */
export function foldAfterScroll(folded: boolean, y: number, prevY: number, slack = 6, top = 80): boolean {
  if (y < top) return false
  const delta = y - prevY
  if (delta > slack) return true
  if (delta < -slack) return false
  return folded
}
