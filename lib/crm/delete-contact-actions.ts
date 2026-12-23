'use server'

// The client-callable seam for deleting a Space contact (LIVE-4684), the sibling of
// lib/crm/segment-fields-actions.ts. Who may do it is decided in lib/crm/delete-contact.ts.
//
// authz-delegated: deleteSpaceContact checks the caller's current seat in the Space before anything is deleted.

import { revalidatePath } from 'next/cache'
import { deleteSpaceContact as deleteSpaceContactImpl } from '@/lib/crm/delete-contact'
import { z } from 'zod'
import { parseInput, uuid } from '@/lib/validation'
import { type ActionResult, fail } from '@/lib/action-result'

const target = z.object({ spaceId: uuid, contactId: uuid, slug: z.string().trim().min(1).max(120).regex(/^[a-z0-9-]+$/i) })

export async function deleteSpaceContact(spaceId: string, slug: string, contactId: string): Promise<ActionResult> {
  let input: z.infer<typeof target>
  try {
    input = parseInput(target, { spaceId, slug, contactId })
  } catch {
    return fail('We could not find that contact. Go back to your contacts.')
  }
  const res = await deleteSpaceContactImpl(input.spaceId, input.contactId)
  if (!('error' in res)) {
    revalidatePath(`/spaces/${input.slug}/crm`)
    revalidatePath(`/spaces/${input.slug}/crm/conversations`)
  }
  return res
}
