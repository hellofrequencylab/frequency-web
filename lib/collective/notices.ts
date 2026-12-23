// WHO HEARS ABOUT PARTNERS AND SHARED LISTINGS. An invite, a listing request and the answer to either
// used to change a row and tell nobody, so the other owner found it only by opening the right settings
// page. Each notice goes to the owner of the OTHER Space through the notification router, so their own
// switches, a mute on that Space and suppression decide, and it opens the screen where they can act.
//
// authz-delegated: the callers are the gated server actions beside this file, and each one schedules a
// notice only after its own conditional write landed. That is what makes it one notice per real change:
// a replay is refused before it gets here. The work runs after the response and never throws, so a
// failed notice can never fail or slow the action.
import 'server-only'
import { after } from 'next/server'
import { isBlockedBetween } from '@/lib/blocking'
import { log } from '@/lib/log'
import { spaceNoticePath, type SpaceNoticeScreen } from '@/lib/notifications/href'
import { routeNotification } from '@/lib/notifications/router'
import { getProfileSummaries } from '@/lib/connections/matching'
import { listSpaceCollaborationApprovers } from '@/lib/spaces/collaborations'
import { getSpaceById } from '@/lib/spaces/store'
import { crossListingSubject } from './cross-listing-store'
import type { CrossListingKind } from './cross-listing'

export interface SpaceNotice {
  recipients: readonly (string | null | undefined)[]
  actorId: string
  type: string
  /** The Space whose mute applies, and by default the one the screen belongs to. */
  spaceId: string
  screen: SpaceNoticeScreen
  /** What the screen opens on, when that is not the Space itself. */
  referenceId?: string
  title: string
  /** The sentence after the actor's name. */
  body: string
}

/** Tell each person once, never the one who did it and never across a block. */
export async function sendSpaceNotice(notice: SpaceNotice): Promise<void> {
  const people = [...new Set(notice.recipients)].filter((id): id is string => !!id && id !== notice.actorId)
  if (!people.length) return
  const referenceId = notice.referenceId ?? notice.spaceId
  const who = (await getProfileSummaries([notice.actorId])).get(notice.actorId)?.displayName?.trim() || 'A member'
  for (const profileId of people) {
    try {
      if (await isBlockedBetween(notice.actorId, profileId)) continue
      await routeNotification('space.notice', { profileId, subject: { subjectType: 'space', subjectId: notice.spaceId } }, {
        type: notice.type, actorId: notice.actorId, who, title: notice.title, body: notice.body,
        url: spaceNoticePath(notice.screen, referenceId), tag: `${notice.type}:${referenceId}`,
        referenceType: notice.screen, referenceId,
      })
    } catch (error) { failed(notice.type, error) }
  }
}

function failed(type: string, error: unknown): void {
  log.warn('collective.notice_failed', { type, error: error instanceof Error ? error.message : String(error) })
}

/** Run a notice after the response. Never throws, in or out of a request. */
export function scheduleNotice(type: string, work: () => Promise<void>): void {
  try {
    after(() => work().catch((error: unknown) => failed(type, error)))
  } catch (error) { failed(type, error) }
}

type Answer = 'accepted' | 'declined' | 'revoked'
/** Cancelling a request that is still waiting is a no when the side that was asked does it. */
const settled = (answer: Answer, was: string, asked: boolean): Answer => answer === 'revoked' && was === 'pending' && asked ? 'declined' : answer
const spaceName = (space: { name: string; brandName?: string | null } | null) => space?.brandName?.trim() || space?.name || 'a Space'

export function schedulePartnerInviteNotice(input: { hubId: string; partnerId: string; actorId: string }): void {
  scheduleNotice('partner_invite', async () => {
    const [hub, partner] = await Promise.all([getSpaceById(input.hubId), getSpaceById(input.partnerId)])
    await sendSpaceNotice({
      recipients: [partner?.ownerProfileId], actorId: input.actorId, type: 'partner_invite', spaceId: input.partnerId, screen: 'space_listings',
      title: 'New partner invite', body: `invited ${spaceName(partner)} to partner with ${spaceName(hub)}. Accept or decline.`,
    })
  })
}

/** `side` is the side the answering person acted for; the notice goes to the other one. */
export function schedulePartnerAnswerNotice(input: { hubId: string; partnerId: string; actorId: string; side: 'hub' | 'partner'; answer: Answer; was: string }): void {
  const answer = settled(input.answer, input.was, input.side === 'partner')
  scheduleNotice(`partner_${answer}`, async () => {
    const [hub, partner] = await Promise.all([getSpaceById(input.hubId), getSpaceById(input.partnerId)])
    const toHub = input.side === 'partner'
    const body = answer === 'accepted' ? `accepted. ${spaceName(partner)} is now a partner of ${spaceName(hub)}.`
      : answer === 'declined' ? `declined the invite for ${spaceName(partner)} to partner with ${spaceName(hub)}.`
        : input.was === 'pending' ? `withdrew the invite for ${spaceName(partner)} to partner with ${spaceName(hub)}.`
          : `ended the partnership between ${spaceName(partner)} and ${spaceName(hub)}.`
    await sendSpaceNotice({
      recipients: [(toHub ? hub : partner)?.ownerProfileId], actorId: input.actorId, type: `partner_${answer}`,
      spaceId: toHub ? input.hubId : input.partnerId, screen: toHub ? 'space_partners' : 'space_listings', title: 'Partner update', body,
    })
  })
}

interface ListingFacts { kind: CrossListingKind; subjectId: string; sourceId: string; targetId: string; actorId: string }

export function scheduleListingRequestNotice(input: ListingFacts): void {
  scheduleNotice('listing_request', async () => {
    const [target, subject] = await Promise.all([getSpaceById(input.targetId), crossListingSubject(input.kind, input.subjectId)])
    await sendSpaceNotice({
      recipients: [target?.ownerProfileId], actorId: input.actorId, type: 'listing_request', spaceId: input.targetId, screen: 'space_listings',
      title: 'New listing request', body: `asked to list ${subject?.label ?? `a ${input.kind}`} with ${spaceName(target)}. Approve or decline.`,
    })
  })
}

export function scheduleListingAnswerNotice(input: ListingFacts & { side: 'source' | 'target'; answer: Answer; was: string }): void {
  const answer = settled(input.answer, input.was, input.side === 'target')
  scheduleNotice(`listing_${answer}`, async () => {
    const otherId = input.side === 'target' ? input.sourceId : input.targetId
    const [other, target, subject] = await Promise.all([getSpaceById(otherId), getSpaceById(input.targetId), crossListingSubject(input.kind, input.subjectId)])
    const what = subject?.label ?? `a ${input.kind}`
    const body = answer === 'accepted' ? `approved your listing. ${what} now shows with ${spaceName(target)}.`
      : answer === 'declined' ? `declined your request to list ${what} with ${spaceName(target)}.`
        : input.was === 'pending' ? `withdrew the request to list ${what} with ${spaceName(target)}.`
          : `removed the listing of ${what} with ${spaceName(target)}.`
    await sendSpaceNotice({
      recipients: [other?.ownerProfileId], actorId: input.actorId, type: `listing_${answer}`, spaceId: otherId, screen: 'space_listings', title: 'Listing update', body,
    })
  })
}

/** A Network let go of a website somebody else now owns. They keep the Space and lose what the Network paid for. */
export function scheduleClientSiteRemovedNotice(input: { networkId: string; siteId: string; actorId: string }): void {
  scheduleNotice('client_site_removed', async () => {
    const [network, site] = await Promise.all([getSpaceById(input.networkId), getSpaceById(input.siteId)])
    await sendSpaceNotice({
      recipients: [site?.ownerProfileId], actorId: input.actorId, type: 'client_site_removed', spaceId: input.siteId, screen: 'space_console',
      title: 'Your website changed plans', body: `stopped paying for ${spaceName(site)} through ${spaceName(network)}. It is a free Space now, so a custom domain stops working until you choose a plan.`,
    })
  })
}

/** Someone picked by name to join a team. Opening the notice opens their invite, which is what seats them. */
export function scheduleTeamInviteNotice(input: { spaceId: string; inviteId: string; profileId: string; actorId: string }): void {
  scheduleNotice('team_invite', async () => {
    const space = await getSpaceById(input.spaceId)
    await sendSpaceNotice({
      recipients: [input.profileId], actorId: input.actorId, type: 'team_invite', spaceId: input.spaceId, screen: 'team_invite', referenceId: input.inviteId,
      title: 'New team invite', body: `invited you to the ${spaceName(space)} team. Open this to join.`,
    })
  })
}

/** A collaboration between two Spaces moved. `toId` is the side that did not act; its owner and admins hear. */
export function scheduleCollaboratorNotice(input: { toId: string; fromId: string; actorId: string; answer: 'request' | Answer; was: string; asked: boolean }): void {
  const answer = input.answer === 'request' ? 'request' : settled(input.answer, input.was, input.asked)
  scheduleNotice(`collaborator_${answer}`, async () => {
    const [recipients, to, from] = await Promise.all([listSpaceCollaborationApprovers(input.toId), getSpaceById(input.toId), getSpaceById(input.fromId)])
    const pair = `${spaceName(from)} and ${spaceName(to)}`
    const body = answer === 'request' ? `asked for ${pair} to collaborate. Approve or decline.`
      : answer === 'accepted' ? `approved. ${pair} now collaborate.`
        : answer === 'declined' ? `declined the request for ${pair} to collaborate.`
          : input.was === 'pending' ? `withdrew the request for ${pair} to collaborate.`
            : `ended the collaboration between ${pair}.`
    await sendSpaceNotice({
      recipients, actorId: input.actorId, type: `collaborator_${answer}`, spaceId: input.toId, screen: 'space_collaborators',
      title: answer === 'request' ? 'New collaborator request' : 'Collaborator update', body,
    })
  })
}
