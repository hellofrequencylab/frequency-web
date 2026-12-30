import 'server-only'

import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceCapabilities, resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { spaceFunctionAccessLive } from '@/lib/spaces/function-access'
import { isConsoleSpaceType } from '@/lib/spaces/types'
import { createAdminClient } from '@/lib/supabase/admin'
import { inquiryDealId } from './relay-sales-key'
import { conversationPath } from './follow-up-source'

// A guest question may reach Relay without a contact when the owner's allowance
// is full. Do not create contacts, infer them by email, or enroll anyone in mail.
// Read only the thread reference. Never copy a visitor's address or message into CRM.
export async function guestInquiries(spaceId: string, slug: string, threadId?: string) {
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
    return rows.sort((a,b) => b.ref - a.ref).map(({ id, ref }) => ({
      threadId: id, dealId: inquiryDealId(spaceId, null, id),
      title: 'Inquiry #' + ref, href: conversationPath(space.slug, id),
    }))
  } catch {
    return null
  }
}
