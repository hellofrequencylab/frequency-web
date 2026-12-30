import 'server-only'

import { guestInquiryRefs } from './relay-history'
import { inquiryDealId } from './relay-sales-key'
import { conversationPath } from './follow-up-source'

export async function guestInquiries(spaceId: string, slug: string, threadId?: string) {
  const rows = await guestInquiryRefs(spaceId, slug, threadId)
  if (!rows) return null
  return rows.sort((a, b) => b.ref - a.ref).map(({ id, ref, slug: canonicalSlug }) => ({
    threadId: id, dealId: inquiryDealId(spaceId, null, id),
    title: 'Inquiry #' + ref, href: conversationPath(canonicalSlug, id),
  }))
}
