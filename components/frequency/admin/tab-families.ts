import { adminTabFamily } from '@/lib/nav/studio'
import type { AdminNavLeaf } from './nav-model'

// Server-side only by use (the console builder imports it): it reads the operator catalog, which the
// client nav never needs, so it stays out of nav-model.ts.

/** Pages a family owns that carry no tab of their own: the compose steps and the flyer campaigns. Without
 *  them the menu lit Overview and the page head lost its row of tabs. */
const FAMILY_SUBPAGES: Record<string, readonly string[]> = {
  'crm-marketing': ['/admin/marketing/messaging', '/admin/marketing/funnels'],
}

/** A tab family is ONE sidebar link (SCAN-1446): the first member the viewer can reach carries the family's
 *  name, the rest fold into its `match` so the link stays lit on every tab, and their badges add up. Each
 *  member was already filtered by its own gate, so a viewer who reaches only one tab still gets the link.
 *  PURE. */
export function foldTabFamilies(leaves: AdminNavLeaf[]): AdminNavLeaf[] {
  const out: AdminNavLeaf[] = []
  const rowOf = new Map<string, AdminNavLeaf>()
  for (const leaf of leaves) {
    const family = adminTabFamily(leaf.href)
    if (!family) { out.push(leaf); continue }
    const row = rowOf.get(family.lead)
    if (!row) {
      const own = FAMILY_SUBPAGES[family.lead]
      const first: AdminNavLeaf = { ...leaf, label: family.label, ...(own ? { match: [...(leaf.match ?? []), ...own] } : {}) }
      rowOf.set(family.lead, first)
      out.push(first)
      continue
    }
    row.match = [...(row.match ?? []), leaf.href]
    if (leaf.badge) row.badge = (row.badge ?? 0) + leaf.badge
  }
  return out
}
