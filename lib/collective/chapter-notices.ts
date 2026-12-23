// WHO HEARS ABOUT A NETWORK'S CHAPTERS (SCAN-983). A chapter event waiting for a yes rings the people
// who can give it (the owner and the central admins); the answer rings whoever hosts the event; a new
// chapter leader is told they are one. Same contract as ./notices.ts: after the response, best-effort,
// and scheduled only for a change that really happened.
//
// authz-delegated: reachable only from the gated actions that made the change.
import 'server-only'
import { getSpaceMembership } from '@/lib/spaces/membership'
import { isNetworkChapter, type NetworkEventDecision } from './network-tools'
import { centralAdminIds, eventHasDecision, networkEventFacts, readToolsSpace } from './network-tools-store'
import { scheduleNotice, sendSpaceNotice } from './notices'

/** The event just became visible on its chapter, or lost the decision it had. Rings nobody when the event
 *  is not on a chapter, is the Network's own, is not public, has begun, or already has a decision. */
export function scheduleNetworkEventWaitingNotice(eventId: string, actorId: string): void {
  scheduleNotice('network_event_waiting', async () => {
    const event = await networkEventFacts(eventId)
    if (!event || event.status !== 'published' || event.removed_at || !['public', 'unlisted'].includes(event.visibility ?? '')
      || !event.starts_at || Date.parse(event.starts_at) < Date.now()) return
    const homes = [...new Set([event.host_space_id, event.space_id])].filter((id): id is string => !!id)
    for (const chapterId of homes) {
      const chapter = await readToolsSpace(chapterId)
      const parent = chapter?.parent_id ? await readToolsSpace(chapter.parent_id) : null
      if (!chapter || !parent || !isNetworkChapter(chapter, parent) || homes.includes(parent.id)) continue
      if (await eventHasDecision(parent.id, eventId)) return
      const admins: string[] = []
      for (const id of await centralAdminIds(parent.id)) {
        const seat = await getSpaceMembership(parent.id, id)
        if (seat?.status === 'active' && seat.role === 'admin') admins.push(id)
      }
      await sendSpaceNotice({
        recipients: [parent.owner_profile_id, ...admins], actorId, type: 'network_event_waiting', spaceId: parent.id, screen: 'space_chapters',
        title: 'A chapter event is waiting', body: `added ${event.title} in ${chapter.name}. Approve or decline it for ${parent.name}.`,
      })
      return
    }
  })
}

export function scheduleNetworkDecisionNotice(input: { eventId: string; chapterId: string; networkName: string; decision: NetworkEventDecision; actorId: string }): void {
  scheduleNotice(`network_event_${input.decision}`, async () => {
    const event = await networkEventFacts(input.eventId)
    if (!event) return
    await sendSpaceNotice({
      recipients: [event.host_id ?? event.posted_by_profile_id], actorId: input.actorId, type: `network_event_${input.decision}`,
      spaceId: input.chapterId, screen: 'network_event', referenceId: input.eventId, title: 'Your chapter event',
      body: input.decision === 'approved' ? `approved ${event.title}. It now shows on the ${input.networkName} calendar.`
        : `declined ${event.title} for the ${input.networkName} calendar. It stays on your chapter page.`,
    })
  })
}

export function scheduleChapterLeaderNotice(input: { chapterId: string; chapterName: string; profileId: string; actorId: string }): void {
  scheduleNotice('chapter_leader', () => sendSpaceNotice({
    recipients: [input.profileId], actorId: input.actorId, type: 'chapter_leader', spaceId: input.chapterId, screen: 'space_console',
    title: 'You lead a chapter', body: `made you a leader of ${input.chapterName}. Open it to start.`,
  }))
}
