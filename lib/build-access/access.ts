// An invite can grant only the reviewed, ordinary catalog. Restricted decisions are per profile.
// Keep role membership independent of who is on staff or can edit an invitation.
type BuildItemKind = 'page' | 'pdf' | 'doc' | 'link'
export type BuildScope = 'role' | 'category' | 'item'

interface BuildCategory { slug: string; title: string; summary: string | null; sort: number; invite_token: string }
interface BuildItem {
  slug: string; category_slug: string; kind: BuildItemKind; title: string; kicker: string | null; summary: string | null
  href: string; image: string | null; image_alt: string | null; sort: number; invite_token: string
}
interface BuildRole { slug: string; title: string; summary: string | null; all_access: boolean; category_slugs: string[]; item_slugs: string[]; invite_token: string }
export interface BuildGrant { scope: BuildScope; target: string; granted_via: 'link' | 'admin' }
export interface BuildLibrary { categories: BuildCategory[]; items: BuildItem[]; roles: BuildRole[] }

const standard = new Map([
  ['lab', '/build/lab'],
  ['facilities', '/build/facilities'],
  ['system-map', '/build/system-map'],
])

export function isStandardItem(item: BuildItem) {
  return item.kind === 'page' && standard.get(item.slug) === item.href
}

// Deliberately separate from editable, link-bearing build_roles. Neither bundle includes personnel files.
// Extend a review role only after reviewing every page. New pages default to individual approval.
export const REVIEW_ROLES: ReadonlyArray<{ slug: string; title: string; items: readonly string[] }> = [
  { slug: 'review-finance', title: 'Finance', items: ['how', 'vision'] },
  { slug: 'review-ownership', title: 'Ownership', items: [
    'governance', 'ownership', 'ownership-founders', 'ownership-coop', 'ownership-governance', 'founding',
  ] },
]

export const isReviewRole = (slug: string) => REVIEW_ROLES.some((role) => role.slug === slug)

export function canInvite(lib: BuildLibrary, scope: BuildScope, target: string) {
  if (scope === 'item') return lib.items.some((item) => item.slug === target && isStandardItem(item))
  if (scope === 'category') return lib.categories.some((cat) => cat.slug === target)
    && lib.items.some((item) => item.category_slug === target && isStandardItem(item))
  return !isReviewRole(target) && lib.roles.some((role) => role.slug === target)
}

function standardAccess(lib: BuildLibrary, grants: BuildGrant[], isStaff: boolean) {
  const ordinary = lib.items.filter(isStandardItem)
  if (isStaff) return new Set(ordinary.map((item) => item.slug))
  const cats = new Set<string>()
  const items = new Set<string>()
  let all = false
  for (const g of grants) {
    if (g.scope === 'category') cats.add(g.target)
    else if (g.scope === 'item') items.add(g.target)
    else if (g.scope === 'role' && !isReviewRole(g.target)) {
      const role = lib.roles.find((r) => r.slug === g.target)
      if (!role) continue
      if (role.all_access) all = true
      for (const c of role.category_slugs) cats.add(c)
      for (const i of role.item_slugs) items.add(i)
    }
  }
  return new Set(ordinary.filter((i) => all || cats.has(i.category_slug) || items.has(i.slug)).map((i) => i.slug))
}

/** Ordinary staff still need a named approval for restricted pages. Admin and Janitor (web_role, `fullAccess`)
 *  open every page on the shelf (owner, 2026-12-22, LIVE-4608). Only return items still on the shelf. */
export function openableItems(lib: BuildLibrary, grants: BuildGrant[], isStaff: boolean, fullAccess = false): Set<string> {
  if (fullAccess) return new Set(lib.items.map((item) => item.slug))
  const open = standardAccess(lib, grants, isStaff)
  const approved = new Set<string>()
  for (const grant of grants) {
    if (grant.granted_via !== 'admin') continue
    if (grant.scope === 'item') approved.add(grant.target)
    if (grant.scope === 'role') {
      const role = REVIEW_ROLES.find((r) => r.slug === grant.target)
      for (const slug of role?.items ?? []) approved.add(slug)
    }
  }
  for (const item of lib.items) if (approved.has(item.slug)) open.add(item.slug)
  return open
}

/** Constant-time token compare, so response time does not leak how much of a guess matched (SEC-055). */
function sameToken(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** What an invite token names, and where opening it should land. */
export function resolveToken(lib: BuildLibrary, token: string): { scope: BuildScope; target: string; landing: string } | null {
  if (!/^[a-f0-9]{16,64}$/.test(token)) return null
  const role = lib.roles.find((r) => sameToken(r.invite_token, token))
  if (role && canInvite(lib, 'role', role.slug)) return { scope: 'role', target: role.slug, landing: '/build' }
  const cat = lib.categories.find((c) => sameToken(c.invite_token, token))
  if (cat && canInvite(lib, 'category', cat.slug)) return { scope: 'category', target: cat.slug, landing: `/build#${cat.slug}` }
  const item = lib.items.find((i) => sameToken(i.invite_token, token))
  if (item && canInvite(lib, 'item', item.slug)) return { scope: 'item', target: item.slug, landing: item.href }
  return null
}

/** The invite link for a token, as a path. */
export const inviteHref = (token: string): string => `/build/i/${token}`
