'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getMyProfileId } from '@/lib/auth'
import { log } from '@/lib/log'
import { inboxPath, noticeId, parseInboxCursor, parseInboxView, snoozeUntil } from '@/lib/notifications/inbox'

// THE INBOX WRITES (LIVE-2526). Every write runs on the member's own session through "users update own",
// so a stranger's id changes nothing. The reads are lib/notifications/inbox-store.ts.

async function updateOwn(id: unknown, patch: { snoozed_until?: string | null; archived_at?: string | null; read_at?: string | null }): Promise<void> {
  if (!noticeId(id)) return
  if (!(await getMyProfileId())) return
  const { error } = await (await createClient()).from('notifications').update(patch).eq('id', id as string)
  if (error) {
    log.error('notifications.inbox.update_failed', { code: error.code, message: error.message })
    throw new Error('That notice could not be changed.')
  }
  revalidatePath('/inbox')
}

/** Done: the notice leaves every view. Marking it done also marks it read. The page comes back where it
 *  was, with a line that offers Undo; that is an address, so it works before any script loads. */
export async function archiveNotice(formData: FormData): Promise<void> {
  const now = new Date().toISOString()
  const id = noticeId(formData.get('id'))
  if (!id) return
  await updateOwn(id, { archived_at: now, read_at: now })
  redirect(inboxPath({ ...place(formData), done: { id, unread: formData.get('unread') === '1' } }))
}

/** Back from Done, into its view, as unread as it was. */
export async function unarchiveNotice(formData: FormData): Promise<void> {
  await updateOwn(formData.get('id'), { archived_at: null, ...(formData.get('unread') === '1' ? { read_at: null } : {}) })
  redirect(inboxPath(place(formData)))
}

/** The view and page the form was pressed on. */
function place(formData: FormData) {
  return { view: parseInboxView(formData.get('view')), before: parseInboxCursor(formData.get('before')) }
}

/** Hide the notice until a time picked from the fixed choices. */
export async function snoozeNotice(formData: FormData): Promise<void> {
  const until = snoozeUntil(formData.get('for'), new Date())
  if (!until) return
  await updateOwn(formData.get('id'), { snoozed_until: until })
}

/** Bring a snoozed notice back now. */
export async function unsnoozeNotice(formData: FormData): Promise<void> {
  await updateOwn(formData.get('id'), { snoozed_until: null })
}
