import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  after: vi.fn(), route: vi.fn(), blocked: vi.fn(), operates: vi.fn(),
  spaces: {} as Record<string, { id: string; slug: string; name: string; ownerProfileId: string }>,
  jobs: [] as Promise<unknown>[],
  invites: {} as Record<string, unknown>,
}))
vi.mock('server-only', () => ({}))
vi.mock('next/server', () => ({ after: m.after }))
vi.mock('@/lib/blocking', () => ({ isBlockedBetween: m.blocked }))
vi.mock('@/lib/notifications/router', () => ({ routeNotification: m.route }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => m.spaces[id] ?? null }))
vi.mock('@/lib/spaces/operated', () => ({ operatesSpace: m.operates }))
vi.mock('./cross-listing-store', () => ({ crossListingSubject: async () => ({ space_id: 'source', label: 'Morning walk' }) }))
vi.mock('@/lib/connections/matching', () => ({ getProfileSummaries: async (ids: string[]) => new Map(ids.map(id => [id, { displayName: 'Dana' }])) }))
vi.mock('@/lib/spaces/collaborations', () => ({ listSpaceCollaborationApprovers: async () => ['lake-owner', 'lake-admin'] }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => m.invites }) }))
const { scheduleTeamInviteNotice, scheduleCollaboratorNotice, schedulePartnerInviteNotice, schedulePartnerAnswerNotice, scheduleListingRequestNotice, scheduleListingAnswerNotice } = await import('./notices')
const { spaceNoticeHrefForViewer } = await import('@/lib/spaces/notice-href')
const { notificationHref, spaceNoticePath } = await import('@/lib/notifications/href')
const { resolveNotificationType } = await import('@/lib/notifications/registry')

const HUB = '11111111-1111-4111-8111-111111111111', PARTNER = '22222222-2222-4222-8222-222222222222'
const settle = async () => { await Promise.all(m.jobs) }
const sent = () => m.route.mock.calls.map(([event, to, ctx]) => ({ event, to: to.profileId, type: ctx.type, screen: ctx.referenceType, ref: ctx.referenceId, body: ctx.body, url: ctx.url }))
beforeEach(() => {
  vi.clearAllMocks()
  m.jobs = []
  m.after.mockImplementation((work: () => Promise<unknown>) => { m.jobs.push(work()) })
  m.route.mockResolvedValue({ enqueuedCount: 1 })
  m.blocked.mockResolvedValue(false)
  m.operates.mockResolvedValue(true)
  m.spaces = {
    [HUB]: { id: HUB, slug: 'hub', name: 'Hub', ownerProfileId: 'hub-owner' },
    [PARTNER]: { id: PARTNER, slug: 'lake', name: 'Lake', ownerProfileId: 'lake-owner' },
  }
})

describe('partner notices', () => {
  it('tells the invited owner, opening the screen with Accept and Decline', async () => {
    schedulePartnerInviteNotice({ hubId: HUB, partnerId: PARTNER, actorId: 'hub-owner' })
    await settle()
    expect(sent()).toEqual([{ event: 'space.notice', to: 'lake-owner', type: 'partner_invite', screen: 'space_listings', ref: PARTNER,
      body: 'invited Lake to partner with Hub. Accept or decline.', url: `/spaces/operating?notice=space_listings&ref=${PARTNER}` }])
  })
  it('tells the side that did not answer', async () => {
    schedulePartnerAnswerNotice({ hubId: HUB, partnerId: PARTNER, actorId: 'lake-owner', side: 'partner', answer: 'accepted', was: 'pending' })
    schedulePartnerAnswerNotice({ hubId: HUB, partnerId: PARTNER, actorId: 'hub-owner', side: 'hub', answer: 'revoked', was: 'accepted' })
    await settle()
    expect(sent()).toMatchObject([
      { to: 'hub-owner', type: 'partner_accepted', screen: 'space_partners', ref: HUB },
      { to: 'lake-owner', type: 'partner_revoked', screen: 'space_listings', ref: PARTNER, body: 'ended the partnership between Lake and Hub.' },
    ])
  })
})

describe('listing notices', () => {
  const facts = { kind: 'circle' as const, subjectId: 's', sourceId: HUB, targetId: PARTNER }
  it('asks the target owner and answers the asker', async () => {
    scheduleListingRequestNotice({ ...facts, actorId: 'hub-owner' })
    scheduleListingAnswerNotice({ ...facts, actorId: 'lake-owner', side: 'target', answer: 'declined', was: 'pending' })
    await settle()
    expect(sent()).toMatchObject([
      { to: 'lake-owner', type: 'listing_request', ref: PARTNER, body: 'asked to list Morning walk with Lake. Approve or decline.' },
      { to: 'hub-owner', type: 'listing_declined', ref: HUB, body: 'declined your request to list Morning walk with Lake.' },
    ])
  })
  it('reads a cancel by the side that was asked as a no', async () => {
    scheduleListingAnswerNotice({ ...facts, actorId: 'lake-owner', side: 'target', answer: 'revoked', was: 'pending' })
    scheduleListingAnswerNotice({ ...facts, actorId: 'hub-owner', side: 'source', answer: 'revoked', was: 'pending' })
    await settle()
    expect(sent()).toMatchObject([{ to: 'hub-owner', type: 'listing_declined' }, { to: 'lake-owner', type: 'listing_revoked' }])
  })
  it('says nothing to a person about their own two Spaces, or across a block', async () => {
    m.spaces[PARTNER].ownerProfileId = 'hub-owner'
    scheduleListingRequestNotice({ ...facts, actorId: 'hub-owner' })
    await settle()
    m.spaces[PARTNER].ownerProfileId = 'lake-owner'
    m.blocked.mockResolvedValue(true)
    scheduleListingRequestNotice({ ...facts, actorId: 'hub-owner' })
    await settle()
    expect(m.route).not.toHaveBeenCalled()
  })
})

it('never throws: not on a failed send, not outside a request', async () => {
  m.route.mockRejectedValue(new Error('outbox down'))
  schedulePartnerInviteNotice({ hubId: HUB, partnerId: PARTNER, actorId: 'hub-owner' })
  await expect(settle()).resolves.toBeUndefined()
  m.after.mockImplementation(() => { throw new Error('no request scope') })
  expect(() => schedulePartnerInviteNotice({ hubId: HUB, partnerId: PARTNER, actorId: 'hub-owner' })).not.toThrow()
})

describe('where the bell opens', () => {
  it('resolves the screen only for someone who runs the Space', async () => {
    expect(await spaceNoticeHrefForViewer('space_listings', PARTNER, 'lake-owner')).toBe('/spaces/lake/settings/cross-listing')
    expect(await spaceNoticeHrefForViewer('space_partners', HUB, 'hub-owner')).toBe('/spaces/hub/partners')
    expect(await spaceNoticeHrefForViewer('space_chapters', HUB, 'hub-owner')).toBe('/spaces/hub/settings/chapters')
    m.operates.mockResolvedValue(false)
    expect(await spaceNoticeHrefForViewer('space_listings', PARTNER, 'stranger')).toBeNull()
    expect(await spaceNoticeHrefForViewer('elsewhere', PARTNER, 'lake-owner')).toBeNull()
    expect(await spaceNoticeHrefForViewer('space_listings', PARTNER, null)).toBeNull()
  })
  it('sends the bell row and the push to the same place, and a bad id to the hub', () => {
    const row = { reference_type: 'space_listings', reference_id: PARTNER, type: 'partner_invite', actor: null } as never
    expect(notificationHref(row)).toBe(spaceNoticePath('space_listings', PARTNER))
    expect(spaceNoticePath('space_partners', 'a-slug')).toBe('/spaces/operating')
    const rendered = resolveNotificationType('space.notice').render({ type: 't', actorId: 'a', who: 'Dana', title: 'T', body: 'said yes.', url: '/x', tag: 'g', referenceType: 'space_listings', referenceId: PARTNER })
    expect(rendered.push?.body).toBe('Dana said yes.')
    expect(rendered.inapp).toMatchObject({ body: 'said yes.', referenceType: 'space_listings' })
  })
})

describe('team invites and collaborators (LIVE-4745)', () => {
  it('tells the invited person, and opens the invite for them alone', async () => {
    scheduleTeamInviteNotice({ spaceId: HUB, inviteId: PARTNER, profileId: 'omar', actorId: 'hub-owner' })
    await settle()
    expect(sent()).toMatchObject([{ to: 'omar', type: 'team_invite', screen: 'team_invite', ref: PARTNER, body: 'invited you to the Hub team. Open this to join.' }])
    const filters: Record<string, unknown> = {}
    const query = { select: () => query, eq: (k: string, v: unknown) => { filters[k] = v; return query }, maybeSingle: async () => ({ data: filters.invited_profile_id === 'omar' ? { token: 'tok' } : null }) }
    m.invites = query
    expect(await spaceNoticeHrefForViewer('team_invite', PARTNER, 'omar')).toBe('/spaces/invite/tok')
    expect(filters).toEqual({ id: PARTNER, invited_profile_id: 'omar', status: 'pending' })
    expect(await spaceNoticeHrefForViewer('team_invite', PARTNER, 'stranger')).toBeNull()
  })
  it('tells everyone who can answer a collaborator request, but not the person who sent it', async () => {
    scheduleCollaboratorNotice({ toId: PARTNER, fromId: HUB, actorId: 'lake-admin', answer: 'request', was: 'none', asked: false })
    scheduleCollaboratorNotice({ toId: PARTNER, fromId: HUB, actorId: 'lake-admin', answer: 'revoked', was: 'pending', asked: true })
    await settle()
    expect(sent()).toMatchObject([
      { to: 'lake-owner', type: 'collaborator_request', screen: 'space_collaborators', body: 'asked for Hub and Lake to collaborate. Approve or decline.' },
      { to: 'lake-owner', type: 'collaborator_declined', body: 'declined the request for Hub and Lake to collaborate.' },
    ])
  })
})
