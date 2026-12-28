import 'server-only'
// ONE INBOX (EMAIL-159, plan 5.1): the read behind the Messages list. Relay threads come from the same
// Space-scoped reader the full inbox uses (listWorkspaceConversations, pinned to space_id), and bookings from
// the gated owner read (listSpaceBookings, editor gate, fail-safe to []). Nothing here writes or sends. The page
// that renders it is gated on managing the Space and on its inbox being on.
import { listWorkspaceConversations } from '@/lib/comms/workspace'
import { listSpaceBookings } from '@/lib/spaces/booking'
import { buildMessageRows, type MessageRow } from './messages-core'

export async function loadSpaceMessages(spaceId: string, slug: string, viewerProfileId: string, withBookings: boolean, inApp = false): Promise<MessageRow[]> {
  const [threads, bookings] = await Promise.all([
    listWorkspaceConversations({ scope: 'all', viewerProfileId, spaceId, limit: 100 }),
    withBookings ? listSpaceBookings(spaceId) : Promise.resolve([]),
  ])
  return buildMessageRows(
    `/spaces/${slug}/crm/conversations`,
    `/spaces/${slug}/settings/availability`,
    threads,
    bookings.map((b) => ({ id: b.id, memberName: b.memberName, serviceName: b.serviceName, startsAt: b.startsAt, past: b.past })),
    // EMAIL-219: in the Email app a thread opens there (S5a / P9), not in the full inbox.
    inApp ? (id) => `/spaces/${slug}/email/messages/${encodeURIComponent(id)}` : undefined,
  )
}
