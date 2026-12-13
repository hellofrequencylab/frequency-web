import 'server-only'
import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'
import { getMyProfileId, isPlatformStaff } from '@/lib/auth'
import { getStaffMember } from '@/lib/staff'
import { openableItems, type BuildGrant, type BuildLibrary, type BuildScope } from './access'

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
  const { data } = await db().from('build_access_grants').select('scope, target').eq('profile_id', profileId)
  return (data ?? []) as BuildGrant[]
}

export interface BuildViewer { profileId: string | null; isStaff: boolean; openable: Set<string>; library: BuildLibrary }

/** Who is looking at /build and what they may open. Request-cached. */
export const getBuildViewer = cache(async (): Promise<BuildViewer> => {
  const library = await readLibrary()
  const profileId = await getMyProfileId()
  if (!profileId) return { profileId: null, isStaff: false, openable: new Set(), library }
  const isStaff = (await isPlatformStaff()) || !!(await getStaffMember())
  const grants = isStaff ? [] : await grantsFor(profileId)
  return { profileId, isStaff, openable: openableItems(library, grants, isStaff), library }
})

/** Record a grant. Idempotent: holding it already keeps the first row and its date. */
export async function grantAccess(profileId: string, scope: BuildScope, target: string, via: 'link' | 'admin', by: string | null = null): Promise<void> {
  await db()
    .from('build_access_grants')
    .upsert({ profile_id: profileId, scope, target, granted_via: via, granted_by: by }, { onConflict: 'profile_id,scope,target', ignoreDuplicates: true })
}

export async function revokeAccess(grantId: string): Promise<void> {
  await db().from('build_access_grants').delete().eq('id', grantId)
}

/** A fresh invite token for a role, shelf or item; the old link stops working. */
export async function rotateToken(scope: BuildScope, slug: string): Promise<void> {
  const table = scope === 'role' ? 'build_roles' : scope === 'category' ? 'build_categories' : 'build_items'
  await db().from(table).update({ invite_token: crypto.randomUUID().replaceAll('-', '') }).eq('slug', slug)
}

export async function setRoleScope(slug: string, categorySlugs: string[], itemSlugs: string[], allAccess: boolean): Promise<void> {
  await db().from('build_roles').update({ category_slugs: categorySlugs, item_slugs: itemSlugs, all_access: allAccess }).eq('slug', slug)
}

export interface BuildGrantRow { id: string; scope: BuildScope; target: string; granted_via: string; granted_at: string; profile_id: string; name: string; handle: string | null }

/** Every grant with the person's name, newest first, for /admin/build-access. */
export async function readGrants(): Promise<BuildGrantRow[]> {
  const c = db()
  const { data } = await c.from('build_access_grants').select('id, scope, target, granted_via, granted_at, profile_id').order('granted_at', { ascending: false }).limit(500)
  const rows = (data ?? []) as Array<Omit<BuildGrantRow, 'name' | 'handle'>>
  const ids = [...new Set(rows.map((r) => r.profile_id))]
  const people = new Map<string, { name: string; handle: string | null }>()
  if (ids.length) {
    const { data: profs } = await c.from('profiles').select('id, display_name, handle').in('id', ids)
    for (const p of (profs ?? []) as Array<{ id: string; display_name: string | null; handle: string | null }>) {
      people.set(p.id, { name: p.display_name || p.handle || 'Member', handle: p.handle })
    }
  }
  return rows.map((r) => ({ ...r, ...(people.get(r.profile_id) ?? { name: 'Member', handle: null }) }))
}
