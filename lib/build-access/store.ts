import 'server-only'
import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCallerProfile, getMyProfileId, isPlatformStaff } from '@/lib/auth'
import { isJanitor } from '@/lib/core/roles'
import { getStaffMember } from '@/lib/staff'
import { canInvite, isReviewRole, isStandardItem, openableItems, type BuildGrant, type BuildLibrary, type BuildScope } from './access'

// The /build library store (LIVE-3691). Service-role reads behind two gates: the page gate (gate.tsx) asks
// what the signed-in viewer may open, and /admin/build-access (requireAdmin) manages shelves, roles and
// grants. The tables are service role only (migration 20270349300000), and are not in database.types.ts
// yet, so the client is narrowed to an untyped table reader here, as lib/site-watch/run.ts does.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Untyped = { from: (t: string) => any }
const db = (): Untyped => createAdminClient() as unknown as Untyped

export const readLibrary = cache(async (): Promise<BuildLibrary> => {
  const c = db()
  const [cats, items, roles] = await Promise.all([
    c.from('build_categories').select('slug, title, summary, sort, invite_token').order('sort'),
    c.from('build_items').select('slug, category_slug, kind, title, kicker, summary, href, image, image_alt, sort, invite_token').order('sort'),
    c.from('build_roles').select('slug, title, summary, all_access, category_slugs, item_slugs, invite_token').order('slug'),
  ])
  return { categories: cats.data ?? [], items: items.data ?? [], roles: roles.data ?? [] }
})

async function grantsFor(profileId: string): Promise<BuildGrant[]> {
  const { data } = await db().from('build_access_grants').select('scope, target, granted_via').eq('profile_id', profileId)
  return (data ?? []) as BuildGrant[]
}

interface BuildViewer { profileId: string | null; isStaff: boolean; canManage?: boolean; openable: Set<string>; library: BuildLibrary }

/** Who is looking at /build and what they may open. Request-cached. */
export const getBuildViewer = cache(async (): Promise<BuildViewer> => {
  const library = await readLibrary()
  const profileId = await getMyProfileId()
  if (!profileId) return { profileId: null, isStaff: false, openable: new Set(), library }
  const [canManage, grants, caller] = await Promise.all([isPlatformStaff(), grantsFor(profileId), getCallerProfile()])
  const staff = canManage || !!(await getStaffMember())
  // Admin and Janitor (isJanitor admits both) open every /build page without a named approval.
  const openable = openableItems(library, grants, staff, isJanitor(caller?.webRole))
  // Older chapter navigation uses isStaff to mean the entire library. Never let partial
  // access authorize sibling chapters. The index uses canManage only for its admin link.
  const isStaff = staff && library.items.length > 0 && library.items.every((i) => openable.has(i.slug))
  return { profileId, isStaff, canManage, openable, library }
})

/** A named approval replaces any earlier invite. A link must never overwrite an approval. */
export async function grantAccess(profileId: string, scope: BuildScope, target: string, via: 'link' | 'admin', by: string | null = null): Promise<void> {
  if (via === 'link' && !canInvite(await readLibrary(), scope, target)) throw new Error('Invite unavailable')
  if (via === 'admin' && !by) throw new Error('Missing approver')
  const { error } = await db().from('build_access_grants').upsert(
    { profile_id: profileId, scope, target, granted_via: via, granted_by: by, granted_at: new Date().toISOString() },
    { onConflict: 'profile_id,scope,target', ignoreDuplicates: via === 'link' },
  )
  if (error) throw new Error('Could not save library access')
}

export async function revokeAccess(grantId: string): Promise<{ profile_id: string; scope: BuildScope; target: string }> {
  const { data, error } = await db().from('build_access_grants').delete().eq('id', grantId).select('profile_id, scope, target').single()
  if (error || !data) throw new Error('Could not revoke library access')
  return data
}

/** A fresh invite token for a role, shelf or item; the old link stops working. */
export async function rotateToken(scope: BuildScope, slug: string): Promise<void> {
  if (!canInvite(await readLibrary(), scope, slug)) throw new Error('Invite unavailable')
  const table = scope === 'role' ? 'build_roles' : scope === 'category' ? 'build_categories' : 'build_items'
  const { error } = await db().from(table).update({ invite_token: crypto.randomUUID().replaceAll('-', '') }).eq('slug', slug)
  if (error) throw new Error('Could not update the library')
}

export async function setRoleScope(slug: string, categorySlugs: string[], itemSlugs: string[], allAccess: boolean): Promise<void> {
  const lib = await readLibrary()
  if (isReviewRole(slug) || itemSlugs.some((i) => !lib.items.some((x) => x.slug === i && isStandardItem(x)))) {
    throw new Error('A restricted page cannot be added to an invite')
  }
  const { error } = await db().from('build_roles').update({ category_slugs: categorySlugs, item_slugs: itemSlugs, all_access: allAccess }).eq('slug', slug)
  if (error) throw new Error('Could not update the library')
}

interface BuildGrantRow { id: string; scope: BuildScope; target: string; granted_via: string; granted_at: string; profile_id: string; name: string; handle: string | null }

/** Recent grants or one account's grants, newest first. */
export async function readGrants(profileId?: string): Promise<BuildGrantRow[]> {
  const c = db()
  const query = c.from('build_access_grants').select('id, scope, target, granted_via, granted_at, profile_id')
  const { data, error } = await (profileId ? query.eq('profile_id', profileId) : query)
    .order('granted_at', { ascending: false }).limit(500)
  if (error) throw new Error('Could not load library grants')
  const rows = (data ?? []) as Array<Omit<BuildGrantRow, 'name' | 'handle'>>
  const ids = [...new Set(rows.map((r) => r.profile_id))]
  const people = new Map<string, { name: string; handle: string | null }>()
  for (let start = 0; start < ids.length; start += 100) {
    const { data: profs } = await c.from('profiles').select('id, display_name, handle').in('id', ids.slice(start, start + 100))
    for (const p of (profs ?? []) as Array<{ id: string; display_name: string | null; handle: string | null }>) {
      people.set(p.id, { name: p.display_name || p.handle || 'Member', handle: p.handle })
    }
  }
  return rows.map((r) => ({ ...r, ...(people.get(r.profile_id) ?? { name: 'Member', handle: null }) }))
}
