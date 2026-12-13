'use server'

// /admin/team actions (owner 2026-12-13): put someone on the Team board, change their group or position, or
// take them off. Admin only. The person stays one CRM record; only their `team` tag changes.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/guard'
import { parseInput, z } from '@/lib/validation'
import { TEAM_GROUPS } from '@/lib/team/team-core'
import { findPerson, removeTeamMember, setTeamMember } from '@/lib/team/team'

const PATH = '/admin/team'
const group = z.enum(TEAM_GROUPS.map((g) => g.key) as ['staff', 'volunteer', 'collaborator'])
const position = z.string().trim().max(60)

export async function addTeamMemberAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const input = parseInput(
    z.object({ who: z.string().trim().min(1).max(200), group, position }),
    { who: formData.get('who'), group: formData.get('group'), position: formData.get('position') ?? '' },
  )
  const id = await findPerson(input.who)
  if (!id) redirect(`${PATH}?missing=${encodeURIComponent(input.who)}`)
  await setTeamMember(id, input.group, input.position, admin.profileId)
  revalidatePath(PATH)
}

export async function updateTeamMemberAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const input = parseInput(
    z.object({ id: z.string().uuid(), group, position }),
    { id: formData.get('id'), group: formData.get('group'), position: formData.get('position') ?? '' },
  )
  await setTeamMember(input.id, input.group, input.position, admin.profileId)
  revalidatePath(PATH)
}

export async function removeTeamMemberAction(formData: FormData): Promise<void> {
  await requireAdmin('admin')
  const { id } = parseInput(z.object({ id: z.string().uuid() }), { id: formData.get('id') })
  await removeTeamMember(id)
  revalidatePath(PATH)
}
