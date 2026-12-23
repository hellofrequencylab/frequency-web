'use server'

// /admin/build-access actions (LIVE-3691): revoke a grant, give access by handle, replace an invite link,
// and set what a role covers. Admin only; every input is checked against the library before it is written.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/guard'
import { logAdminAction } from '@/lib/admin/audit'
import { createClient } from '@/lib/supabase/server'
import { grantAccess, readLibrary, revokeAccess, rotateToken, setRoleScope } from '@/lib/build-access/store'
import { canInvite, REVIEW_ROLES } from '@/lib/build-access/access'
import { z } from 'zod'
import { parseInput } from '@/lib/validation'

const PATH = '/admin/build-access'
const scope = z.enum(['role', 'category', 'item'])

function finish(result: string): never {
  revalidatePath(PATH)
  redirect(`${PATH}?result=${result}`)
}

export async function revokeGrantAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const { id } = parseInput(z.object({ id: z.string().uuid() }), { id: formData.get('id') })
  const removed = await revokeAccess(id)
  // A revoke deletes the grant row, so the audit row is the only trace of who did it (onboarding task L8.11).
  await logAdminAction({ actorId: admin.profileId, action: 'build_access.revoke', targetType: 'build_access_grant', targetId: id, detail: { ...removed } })
  finish('revoked')
}

export async function rotateLinkAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const input = parseInput(z.object({ scope, slug: z.string().min(1).max(60) }), { scope: formData.get('scope'), slug: formData.get('slug') })
  if (!canInvite(await readLibrary(), input.scope, input.slug)) finish('invalid')
  await rotateToken(input.scope, input.slug)
  await logAdminAction({ actorId: admin.profileId, action: 'build_access.rotate', targetType: `build_${input.scope}`, detail: { slug: input.slug } })
  finish('rotated')
}

export async function grantByHandleAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const input = parseInput(
    z.object({ handle: z.string().trim().min(1).max(60), profileId: z.string().uuid(), target: z.string().regex(/^(role|category|item):[a-z0-9-]{2,60}$/) }),
    { handle: formData.get('handle'), profileId: formData.get('profileId'), target: formData.get('target') },
  )
  const [s, slug] = input.target.split(':') as ['role' | 'category' | 'item', string]
  const lib = await readLibrary()
  const reviewRole = s === 'role' && REVIEW_ROLES.some((r) => r.slug === slug)
  const page = s === 'item' && lib.items.some((i) => i.slug === slug)
  if (!reviewRole && !page && !canInvite(lib, s, slug)) finish('invalid')
  // Recheck the exact account shown on the confirmation form in case the handle changed.
  const supabase = await createClient()
  const { data, error } = await supabase.from('profiles').select('id')
    .eq('id', input.profileId).eq('handle', input.handle.replace(/^@/, '').toLowerCase()).maybeSingle()
  if (error || !data?.id) finish('missing')
  await grantAccess(data.id, s, slug, 'admin', admin.profileId)
  await logAdminAction({ actorId: admin.profileId, action: 'build_access.grant', targetType: 'profile', targetId: data.id, detail: { scope: s, target: slug } })
  finish('granted')
}

export async function setRoleScopeAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const input = parseInput(
    z.object({ slug: z.string().min(1).max(60), category: z.array(z.string().max(60)).max(100), item: z.array(z.string().max(60)).max(200), all: z.boolean() }),
    { slug: formData.get('slug'), category: formData.getAll('category'), item: formData.getAll('item'), all: formData.get('all') === 'on' },
  )
  const lib = await readLibrary()
  if (!canInvite(lib, 'role', input.slug) ||
    input.category.some((c) => !canInvite(lib, 'category', c)) ||
    input.item.some((i) => !canInvite(lib, 'item', i))) finish('invalid')
  await setRoleScope(input.slug, input.category, input.item, input.all)
  await logAdminAction({ actorId: admin.profileId, action: 'build_access.role', targetType: 'build_role', detail: { ...input } })
  finish('saved')
}
