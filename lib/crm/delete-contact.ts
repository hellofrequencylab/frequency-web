import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { getMyProfileId } from '@/lib/auth'
import { getSpaceById, loadRootSpaceId } from '@/lib/spaces/store'
import { spaceFunctionAccessLive } from '@/lib/spaces/function-access'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { type ActionResult, ok, fail } from '@/lib/action-result'

/**
 * Delete one contact and keep the messages they sent, with nobody's name on them (LIVE-4684, owner ruling
 * 2026-12-22). The same people who may edit this contact may delete it, checked against the seat they hold now.
 * One database transaction does all of it (delete_space_contact, 20270404150000), matched on this Space, so
 * another Space's contact is simply not found. An opt-out stays behind and still stops email.
 */
export async function deleteSpaceContact(spaceId: string, contactId: string): Promise<ActionResult> {
  const viewerId = await getMyProfileId()
  if (!viewerId) return fail('Sign in to continue.')
  const space = await getSpaceById(spaceId)
  if (!space || space.status !== 'active') return fail('We could not find that Space.')
  const caps = await getSpaceCapabilities(space, viewerId, { freshMembership: true })
  if (!caps.canEditProfile || !(await spaceFunctionAccessLive(space, 'crm', caps.role, space.plan))) {
    return fail('You need contact access in this Space to delete a contact.')
  }
  // The platform's own people list is not a Space's contact book.
  if (space.id === (await loadRootSpaceId())) return fail('Contacts of Frequency itself are managed in the admin area.')
  try {
    const { data, error } = await createAdminClient().rpc('delete_space_contact', { p_space_id: space.id, p_contact_id: contactId })
    if (!error && data === 'deleted') return ok()
    if (!error && data === 'not_found') return fail('That contact is no longer in this Space. Go back to your contacts.')
    if (!error && data === 'busy') return fail('A question from this person is still arriving. Wait a few minutes, then delete them again.')
    if (!error && data === 'in_use') return fail('This contact has a message outside this Space, so they cannot be deleted here. Contact support for help.')
    if (error) console.error('[crm] contact delete failed', error.code)
  } catch {
    // Falls through to the same answer: the transaction either finished or changed nothing.
  }
  return fail('We could not delete this contact. Nothing was changed. Try again in a moment.')
}
