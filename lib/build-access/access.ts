// The /build library's access rule, pure (LIVE-3691, owner 2026-12-13). The store (store.ts) reads the rows;
// this decides what a viewer may open. Staff open everything. Anyone else opens an item when they hold it
// directly, hold its shelf, or hold a role that covers either (a role with all_access covers every shelf,
// including shelves added after the grant).

export type BuildItemKind = 'page' | 'pdf' | 'doc' | 'link'
export type BuildScope = 'role' | 'category' | 'item'

export interface BuildCategory { slug: string; title: string; summary: string | null; sort: number; invite_token: string }
export interface BuildItem {
  slug: string; category_slug: string; kind: BuildItemKind; title: string; kicker: string | null; summary: string | null
  href: string; image: string | null; image_alt: string | null; sort: number; invite_token: string
}
export interface BuildRole { slug: string; title: string; summary: string | null; all_access: boolean; category_slugs: string[]; item_slugs: string[]; invite_token: string }
export interface BuildGrant { scope: BuildScope; target: string }
export interface BuildLibrary { categories: BuildCategory[]; items: BuildItem[]; roles: BuildRole[] }

/** The item slugs a viewer may open. */
export function openableItems(lib: BuildLibrary, grants: BuildGrant[], isStaff: boolean): Set<string> {
  if (isStaff) return new Set(lib.items.map((i) => i.slug))
  const cats = new Set<string>()
  const items = new Set<string>()
  let all = false
  for (const g of grants) {
    if (g.scope === 'category') cats.add(g.target)
    else if (g.scope === 'item') items.add(g.target)
    else {
      const role = lib.roles.find((r) => r.slug === g.target)
      if (!role) continue
      if (role.all_access) all = true
      for (const c of role.category_slugs) cats.add(c)
      for (const i of role.item_slugs) items.add(i)
    }
  }
  return new Set(lib.items.filter((i) => all || cats.has(i.category_slug) || items.has(i.slug)).map((i) => i.slug))
}

/** What an invite token names, and where opening it should land. */
export function resolveToken(lib: BuildLibrary, token: string): { scope: BuildScope; target: string; landing: string } | null {
  if (!/^[a-f0-9]{16,64}$/.test(token)) return null
  const role = lib.roles.find((r) => r.invite_token === token)
  if (role) return { scope: 'role', target: role.slug, landing: '/build' }
  const cat = lib.categories.find((c) => c.invite_token === token)
  if (cat) return { scope: 'category', target: cat.slug, landing: `/build#${cat.slug}` }
  const item = lib.items.find((i) => i.invite_token === token)
  if (item) return { scope: 'item', target: item.slug, landing: item.href }
  return null
}

/** The invite link for a token, as a path. */
export const inviteHref = (token: string): string => `/build/i/${token}`
