'use server'

// /admin/build-access actions (LIVE-3691): revoke a grant, give access by handle, replace an invite link,
// and set what a role covers. Admin only; every input is checked against the library before it is written.

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/admin/guard'
import { logAdminAction } from '@/lib/admin/audit'
import { createClient } from '@/lib/supabase/server'
import { grantAccess, readLibrary, revokeAccess, rotateToken, setRoleScope } from '@/lib/build-access/store'
import { parseInput, z } from '@/lib/validation'

const PATH = '/admin/build-access'
const scope = z.enum(['role', 'category', 'item'])

function known(lib: Awaited<ReturnType<typeof readLibrary>>, s: 'role' | 'category' | 'item', slug: string): boolean {
  const list = s === 'role' ? lib.roles : s === 'category' ? lib.categories : lib.items
  return list.some((x) => x.slug === slug)
}

export async function revokeGrantAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const { id } = parseInput(z.object({ id: z.string().uuid() }), { id: formData.get('id') })
  await revokeAccess(id)
  // A revoke deletes the grant row, so the audit row is the only trace of who did it (onboarding task L8.11).
  await logAdminAction({ actorId: admin.profileId, action: 'build_access.revoke', targetType: 'build_access_grant', targetId: id })
  revalidatePath(PATH)
}

export async function rotateLinkAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const input = parseInput(z.object({ scope, slug: z.string().min(1).max(60) }), { scope: formData.get('scope'), slug: formData.get('slug') })
  if (!known(await readLibrary(), input.scope, input.slug)) return
  await rotateToken(input.scope, input.slug)
  await logAdminAction({ actorId: admin.profileId, action: 'build_access.rotate', targetType: `build_${input.scope}`, detail: { slug: input.slug } })
  revalidatePath(PATH)
}

export async function grantByHandleAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const input = parseInput(
    z.object({ handle: z.string().trim().min(1).max(60), target: z.string().regex(/^(role|category|item):[a-z0-9-]{2,60}$/) }),
    { handle: formData.get('handle'), target: formData.get('target') },
  )
  const [s, slug] = input.target.split(':') as ['role' | 'category' | 'item', string]
  if (!known(await readLibrary(), s, slug)) return
  // Profiles are readable to a signed-in admin through their own session; no service role needed here.
  const supabase = await createClient()
  const { data } = await supabase.from('profiles').select('id').eq('handle', input.handle.replace(/^@/, '').toLowerCase()).maybeSingle()
  if (!data?.id) return
  await grantAccess(data.id, s, slug, 'admin', admin.profileId)
  revalidatePath(PATH)
}

export async function setRoleScopeAction(formData: FormData): Promise<void> {
  await requireAdmin('admin')
  const input = parseInput(
    z.object({ slug: z.string().min(1).max(60), category: z.array(z.string().max(60)).max(100), item: z.array(z.string().max(60)).max(200), all: z.boolean() }),
    { slug: formData.get('slug'), category: formData.getAll('category'), item: formData.getAll('item'), all: formData.get('all') === 'on' },
  )
  const lib = await readLibrary()
  if (!lib.roles.some((r) => r.slug === input.slug)) return
  const cats = input.category.filter((c) => lib.categories.some((x) => x.slug === c))
  const items = input.item.filter((i) => lib.items.some((x) => x.slug === i))
  await setRoleScope(input.slug, cats, items, input.all)
  revalidatePath(PATH)
}
