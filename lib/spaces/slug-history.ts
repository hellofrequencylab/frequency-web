// OLD SPACE HANDLES (LIVE-3145, table space_slug_history). When an owner changes a Space's handle, the old one is
// remembered here so its links keep working: the routes that resolve a Space by handle ask this module only when
// the handle finds no Space, and send the visitor to the same page under the new handle. So a normal page view
// never pays for it. Server-only reads through the admin client (the table is service-role only).

import { createAdminClient } from '@/lib/supabase/admin'

type Result<T> = { data: T | null; error: unknown }
type Query<T> = {
  select: (cols: string) => Query<T>
  eq: (col: string, val: string) => Query<T>
  maybeSingle: () => Promise<Result<T>>
}
type Db = {
  from: <T>(table: string) => Query<T>
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string } | null }>
}

const db = () => createAdminClient() as unknown as Db

/** The handle a Space has now, if `oldSlug` is one it used to have; null when it is not an old handle, the Space
 *  is gone, or the read failed (a failed read is a 404, never a guess). */
export async function currentSlugForOldSlug(oldSlug: string): Promise<string | null> {
  const norm = oldSlug.trim().toLowerCase()
  if (!norm) return null
  try {
    const moved = await db().from<{ space_id: string }>('space_slug_history').select('space_id').eq('old_slug', norm).maybeSingle()
    if (moved.error || !moved.data?.space_id) return null
    const space = await db().from<{ slug: string }>('spaces').select('slug').eq('id', moved.data.space_id).maybeSingle()
    const slug = space.data?.slug
    return !space.error && slug && slug !== norm ? slug : null
  } catch {
    return null
  }
}

/** Which Space, if any, keeps `slug` as an old handle. Null when none does. Throws nothing: a failed read is null,
 *  and the rename itself re-checks inside its transaction (rename_space_slug). */
export async function spaceHoldingOldSlug(slug: string): Promise<string | null> {
  const norm = slug.trim().toLowerCase()
  if (!norm) return null
  try {
    const { data, error } = await db().from<{ space_id: string }>('space_slug_history').select('space_id').eq('old_slug', norm).maybeSingle()
    return error ? null : (data?.space_id ?? null)
  } catch {
    return null
  }
}

/** The same path under a Space's new handle: `/spaces/<old>/spotlight` with rest `/spotlight` becomes
 *  `/spaces/<new>/spotlight`. Pure. */
export function movedSpacePath(newSlug: string, rest = ''): string {
  const tail = rest && rest !== '/' ? (rest.startsWith('/') ? rest : `/${rest}`) : ''
  return `/spaces/${encodeURIComponent(newSlug)}${tail}`
}

/** The part of `pathname` after `/spaces/<slug>`, or '' when the path is not under it. Pure. */
export function restAfterSpaceSlug(pathname: string, slug: string): string {
  const head = `/spaces/${slug}`
  if (pathname === head) return ''
  return pathname.startsWith(`${head}/`) ? pathname.slice(head.length) : ''
}

/** Change a Space's handle in one transaction (rename_space_slug): the old handle is remembered, a handle the Space
 *  takes back leaves its history. Returns the Postgres error code on failure (23505 taken, 22023 bad shape), else null.
 *  The caller has already gated and validated (lib/spaces/handle-actions.ts). */
export async function renameSpaceSlug(spaceId: string, nextSlug: string, actorProfileId: string): Promise<{ code: string | null } | null> {
  try {
    const { error } = await db().rpc('rename_space_slug', { p_space_id: spaceId, p_new_slug: nextSlug, p_actor: actorProfileId })
    return error ? { code: error.code ?? null } : null
  } catch {
    return { code: null }
  }
}
