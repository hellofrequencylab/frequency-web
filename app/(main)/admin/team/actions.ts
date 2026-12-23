'use server'

// /admin/team actions (owner 2026-12-13): put someone on the Team board, change their group or position, or
// take them off. Admin only. The person stays one CRM record; only their `team` tag changes.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/guard'
import { z } from 'zod'
import { parseInput } from '@/lib/validation'
import { PENDING_PREFIX, TEAM_GROUPS } from '@/lib/team/team-core'
import type { TeamWhoOption } from '@/lib/team/who-search'
import { isJanitor } from '@/lib/core/roles'
import { addTeamNote, deleteTeamNote, noteRank } from '@/lib/team/notes'
import { findPerson, removeTeamMember, searchTeamPeople, saveTeamPhoto, saveTeamResume, setPendingTeammate, setTeamMember, updatePendingTeammate } from '@/lib/team/team'

const PATH = '/admin/team'
const group = z.enum(TEAM_GROUPS.map((g) => g.key) as ['operations', 'crew', 'collaborator'])
const position = z.string().trim().max(60)
// A card id: a member's profile id, or a teammate with no account yet (their CRM contact id behind the prefix).
const cardId = z.string().regex(/^(contact:)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
const pendingId = (id: string) => (id.startsWith(PENDING_PREFIX) ? id.slice(PENDING_PREFIX.length) : null)

/** The Who box's type-ahead: people matching a name, @handle or email. Admin only; reads, never writes. */
export async function searchTeamPeopleAction(query: string): Promise<TeamWhoOption[]> {
  await requireAdmin('admin')
  const input = parseInput(z.object({ q: z.string().max(200) }), { q: query })
  return searchTeamPeople(input.q)
}

export async function addTeamMemberAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const input = parseInput(
    z.object({ who: z.string().trim().min(1).max(200), group, position }),
    { who: formData.get('who'), group: formData.get('group'), position: formData.get('position') ?? '' },
  )
  const id = await findPerson(input.who)
  if (!id) {
    // No account with that email yet: they join the Team as their CRM contact, and nobody emails them.
    const email = z.string().email().safeParse(input.who)
    if (!email.success || !(await setPendingTeammate(email.data, input.group, input.position))) {
      redirect(`${PATH}?missing=${encodeURIComponent(input.who)}`)
    }
    revalidatePath(PATH)
    return
  }
  await setTeamMember(id, input.group, input.position, admin.profileId)
  revalidatePath(PATH)
}

export async function updateTeamMemberAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const input = parseInput(
    z.object({ id: cardId, group, position }),
    { id: formData.get('id'), group: formData.get('group'), position: formData.get('position') ?? '' },
  )
  const contactId = pendingId(input.id)
  if (contactId) await updatePendingTeammate(contactId, { group: input.group, position: input.position })
  else await setTeamMember(input.id, input.group, input.position, admin.profileId)
  revalidatePath(PATH)
}

export async function removeTeamMemberAction(formData: FormData): Promise<void> {
  await requireAdmin('admin')
  // The tick is required on the server too, so no stray submit can take someone off (owner 2026-12-14).
  const { id } = parseInput(z.object({ id: cardId, confirm: z.literal('yes') }), { id: formData.get('id'), confirm: formData.get('confirm') })
  const contactId = pendingId(id)
  if (contactId) await updatePendingTeammate(contactId, null)
  else await removeTeamMember(id)
  revalidatePath(PATH)
}

// A teammate's private files (owner 2026-12-14: "Put Emily's Resume in her file. Harvest the profile image").
// The resume goes to a private bucket and shows only on /admin/team; the photo is for someone with no account yet.
const MAX_RESUME_BYTES = 10 * 1024 * 1024
const MAX_PHOTO_BYTES = 5 * 1024 * 1024
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export async function uploadTeamFileAction(formData: FormData): Promise<void> {
  await requireAdmin('admin')
  const id = parseInput(cardId, formData.get('id'))
  const back = `/admin/team/person/${encodeURIComponent(id)}`
  const file = formData.get('file')
  const kind = formData.get('kind')
  if (!(file instanceof File) || file.size === 0) redirect(`${back}?file=empty`)
  let ok = false
  if (kind === 'resume') {
    if (file.type !== 'application/pdf' || file.size > MAX_RESUME_BYTES) redirect(`${back}?file=bad`)
    ok = await saveTeamResume(id, file)
  } else if (kind === 'photo') {
    if (!PHOTO_TYPES.includes(file.type) || file.size > MAX_PHOTO_BYTES) redirect(`${back}?file=bad`)
    ok = await saveTeamPhoto(id, file)
  }
  revalidatePath(PATH)
  redirect(`${back}?file=${ok ? 'saved' : 'failed'}`)
}

// Notes on a teammate (LIVE-3724, owner 2026-12-14: visible to the writer's role and above).
// The author and their rank come from the session, never the form.
export async function addTeamNoteAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const input = parseInput(z.object({ id: cardId, body: z.string().trim().min(1).max(4000) }), { id: formData.get('id'), body: formData.get('body') })
  await addTeamNote(input.id, admin.profileId, noteRank(admin.webRole), input.body)
  revalidatePath(`${PATH}/person/${encodeURIComponent(input.id)}`)
}

export async function deleteTeamNoteAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  const input = parseInput(z.object({ id: cardId, note: z.string().uuid() }), { id: formData.get('id'), note: formData.get('note') })
  await deleteTeamNote(input.note, admin.profileId, isJanitor(admin.webRole))
  revalidatePath(`${PATH}/person/${encodeURIComponent(input.id)}`)
}
