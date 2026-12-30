import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceCapabilities, resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { spaceFunctionAccessLive } from '@/lib/spaces/function-access'
import { isConsoleSpaceType } from '@/lib/spaces/types'
import type { ConversationThread } from '@/lib/comms/workspace'

export type RelatedThread = { id: string; subject: string; channel: string; at: string }

// Same service-role read as the full workspace. The caller verifies both inbox and CRM
// permissions. Do not infer identity from an address, return the message body or expose notes.
export async function relatedThreads(spaceId: string, contactId: string, currentId: string): Promise<RelatedThread[] | null> {
  if (!spaceId || !contactId || !currentId) return null
  try {
    const { data, error } = await createAdminClient().from('comms_conversations')
      .select('id, space_id, contact_id, subject, channel, last_activity_at')
      .eq('space_id', spaceId).eq('contact_id', contactId).neq('id', currentId)
      .order('last_activity_at', { ascending: false }).limit(5)
    if (error || !data) return null
    return data.flatMap(row => row.space_id === spaceId && row.contact_id === contactId &&
      row.id !== currentId && row.last_activity_at
      ? [{ id: row.id, subject: row.subject || 'Conversation', channel: row.channel, at: row.last_activity_at }]
      : [])
  } catch { return null }
}

// A deal made from a question or a lead has no follow-up task yet, so its task links are empty. The
// person's own threads in this Space are the source. Same rules as relatedThreads: the caller verifies
// Inbox access, identity is the contact id alone, and nothing from inside a thread is returned.
export async function personThreads(spaceId: string, contactId: string): Promise<{ id: string; ref: number }[]> {
  if (!spaceId || !contactId) return []
  try {
    const { data, error } = await createAdminClient().from('comms_conversations')
      .select('id, ref, space_id, contact_id')
      .eq('space_id', spaceId).eq('contact_id', contactId)
      .order('last_activity_at', { ascending: false }).limit(5)
    if (error || !data) return []
    return data.flatMap(row => row.space_id === spaceId && row.contact_id === contactId ? [{ id: row.id, ref: row.ref }] : [])
  } catch { return [] }
}

// Keep recommendations deterministic, free and private. They never send or assign.
export function relayNextStep(thread: Pick<ConversationThread, 'status' | 'assignedTo' | 'messages'>, active: boolean | null): string {
  if (thread.messages.length >= 500) return 'Review the full history before replying.'
  const last = [...thread.messages].reverse().find(m => !m.isInternal && m.direction !== 'internal')
  if (last?.direction === 'outbound' && ['failed', 'bounced', 'complained', 'suppressed'].includes(last.deliveryStatus)) {
    return 'Check the delivery issue before contacting this person again.'
  }
  if (active === null) return 'Refresh to check existing tasks before adding another.'
  if (active) return 'Review the active follow-up before adding another.'
  if (['resolved', 'closed'].includes(thread.status)) return 'Resolved. No follow-up is scheduled here.'
  if (!thread.assignedTo) return 'Choose an assignee so one teammate owns the next reply.'
  if (last?.direction === 'inbound') return 'Review the latest question and draft a reply before adding a reminder.'
  return 'Waiting for a reply? Set a reminder for your team.'
}

// A guest question may reach Relay without a contact when the owner's allowance
// is full. Do not create contacts, infer them by email, or enroll anyone in mail.
// Read only the thread reference. Never copy a visitor's address or message into CRM.
export async function guestInquiryRefs(spaceId: string, slug: string, threadId?: string) {
  try {
    const caller = await getCallerProfile()
    if (!caller?.id || !spaceId || !slug) return []
    const space = await getVisibleSpaceBySlug(slug, caller.id)
    if (!space || space.id !== spaceId || space.status !== 'active' || !isConsoleSpaceType(space.type)) return []
    const { canManage } = await resolveSpaceManageAccess(space, caller.id, caller.webRole)
    if (!canManage) return []
    const caps = await getSpaceCapabilities(space, caller.id, { freshMembership: true })
    if (!caps.canEditProfile || !await spaceFunctionAccessLive(space, 'crm', caps.role, space.plan)
      || !await spaceFunctionAccessLive(space, 'inbox', caps.role, space.plan)) return []

    const db = createAdminClient()
    const rows: { id: string; ref: number }[] = []
    for (;;) {
      let q = db.from('comms_conversations').select('id, ref')
        .eq('space_id', spaceId).eq('kind', 'crm').eq('subject_kind', 'contact')
        .is('contact_id', null).is('member_profile_id', null)
        .in('metadata->>relay_source', ['contact_form', 'concierge'])
        .not('metadata->>relay_inquiry', 'is', null).is('metadata->>contact_deleted', null)
        .order('id').limit(500)
      if (threadId !== undefined) q = q.eq('id', threadId)
      const last = rows.at(-1)
      if (last) q = q.gt('id', last.id)
      const { data, error } = await q
      if (error || !data) return null
      rows.push(...data)
      if (data.length < 500 || threadId !== undefined) break
    }
    return rows.map(({ id, ref }) => ({ id, ref, slug: space.slug }))
  } catch {
    return null
  }
}
