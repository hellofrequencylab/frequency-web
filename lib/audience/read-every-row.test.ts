import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const m = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, fail: null as { table: string; read: number } | null, reads: {} as Record<string, number>, inserts: [] as string[], push: vi.fn(), sendDm: vi.fn(), campaign: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'host' }))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: async () => true }))
vi.mock('@/lib/core/load-capabilities', () => ({ getEventCapabilities: async () => new Set(['event.editSettings']) }))
vi.mock('@/lib/events/crm-access', () => ({ loadEventCrmAccess: async () => ({ canMessage: true, canReinvite: true }), resolveReinviteTarget: vi.fn(), eventCrmLockedError: () => 'locked' }))
vi.mock('@/lib/events/host-space', () => ({ resolveHostingSpaceIdFromRow: async () => null }))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: async () => ({ allowed: true }) }))
vi.mock('@/lib/email', () => ({ sendEventUpdateEmail: m.campaign, sendGuestEventUpdateEmail: m.campaign }))
vi.mock('@/lib/spaces/email', () => ({ sendSpaceCampaignSystem: m.campaign }))
vi.mock('@/lib/crm/interactions', () => ({ recordContactInteraction: vi.fn() }))
vi.mock('@/lib/events/dispatch', () => ({ composeEventDispatch: vi.fn(), describeDispatchOutcome: vi.fn() }))
vi.mock('@/lib/people/roster-from-ids', () => ({ rosterFromProfileIds: async (ids: string[]) => ids }))
vi.mock('@/lib/spaces/store', () => ({ loadRootSpaceId: async () => 'root' }))
vi.mock('@/lib/notifications/router', () => ({ routeNotification: m.push }))
// PostgREST in miniature: it applies the filters and the order, and never hands back more than 1,000 rows.
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (table: string) => {
  let rows = m.tables[table] ?? []
  let limit = 1000, sorted = false
  const keep = (f: (r: Row) => boolean) => { rows = rows.filter(f); return q }
  const out = () => {
    m.reads[table] = (m.reads[table] ?? 0) + 1
    if (m.fail?.table === table && m.reads[table] >= m.fail.read) return { data: null, error: { message: 'timeout' } }
    return { data: (sorted ? [...rows].sort((a, b) => String(a.id) < String(b.id) ? -1 : 1) : rows).slice(0, limit), error: null }
  }
  const q = {
    select: () => q, neq: () => q, gte: () => q, or: () => q, is: () => q, like: () => q,
    eq: (k: string, v: unknown) => keep(r => !(k in r) || r[k] === v),
    in: (k: string, vs: unknown[]) => { if (vs.length > 200) throw new Error('URL too long'); return keep(r => vs.includes(r[k])) },
    gt: (k: string, v: string) => keep(r => String(r[k]) > v),
    order: () => { sorted = true; return q },
    limit: (n: number) => { limit = Math.min(n, 1000); return q },
    range: async (from: number, to: number) => { const r = out(); return { ...r, data: r.data?.slice(from, to + 1) ?? null } },
    insert: () => { m.inserts.push(table); return { select: () => ({ maybeSingle: async () => ({ data: { id: 'd' }, error: null }) }) } },
    maybeSingle: async () => { const r = out(); return { data: r.data?.[0] ?? null, error: r.error } },
    then: (resolve: (v: unknown) => unknown) => Promise.resolve(out()).then(resolve),
  }
  return q
}, auth: { admin: { getUserById: async (id: string) => ({ data: { user: { email: `${id}@x.test` } } }) } } }) }))
import { AudienceReadError } from './read-every-row'
import { listActiveSpaceMemberIds } from '@/lib/spaces/resonance-roster'
import { listActiveCircleMemberIds } from '@/lib/circles/crm-roster'
import { loadSpaceBroadcastSegments, resolveSpaceBroadcastAudience } from '@/lib/spaces/broadcast-audience'
import { resolveEventBroadcastReach, loadEventBroadcastSegments } from '@/lib/events/broadcast-audience'
import { contactIdsInMemberSegment } from '@/lib/spaces/member-segment-audience'
import { resolveAudiencePlan } from '@/lib/spaces/audiences'
import { composeSpaceDispatch } from '@/lib/spaces/dispatch'
import { sendEventBroadcast } from '@/app/(main)/events/[slug]/manage/broadcast-actions'

const N = 2300
const pad = (n: number) => String(n).padStart(6, '0')
const many = (make: (n: number) => Row) => Array.from({ length: N }, (_, n) => ({ id: pad(n), ...make(n) })).reverse()
beforeEach(() => {
  vi.clearAllMocks()
  m.push.mockResolvedValue({ enqueuedCount: 1 })
  Object.assign(m, { fail: null, reads: {}, inserts: [] })
  m.tables = {
    spaces: [{ id: 's', owner_profile_id: 'owner', name: 'Lake' }],
    space_members: many(n => ({ profile_id: `p${pad(n)}`, status: 'active' })),
    memberships: many(n => ({ profile_id: `p${pad(n)}`, status: 'active' })),
    circles: [{ id: 'c', host_id: 'host', name: 'Walk' }],
    space_membership_tiers: [{ id: 't', name: 'Gold' }],
    space_memberships: many(n => ({ tier_id: 't', member_profile_id: `p${pad(n)}` })),
    journey_plans: [{ id: 'j' }], journey_enrollments: many(n => ({ profile_id: `p${pad(n)}`, completed_at: null })),
    events: [{ id: 'e', title: 'Picnic', slug: 'picnic' }],
    event_rsvps: many(n => ({ profile_id: `p${pad(n)}`, status: 'going' })),
    event_tickets: many(n => n % 2 ? { buyer_profile_id: `p${pad(n)}` } : { buyer_profile_id: null, guest_email: `g${n}@x.test` }),
    engagement_events: many(n => ({ actor_profile_id: `p${pad(n)}` })),
    profiles: many(n => ({ id: `p${pad(n)}`, display_name: 'P', auth_user_id: `p${pad(n)}` })),
    contacts: many(n => ({ profile_id: `p${pad(n)}`, email: `m${n}@x.test`, space_id: 'root' })),
  }
})

describe('nobody past the first thousand is missed', () => {
  it('Space members, a circle, a paid level and a Journey', async () => {
    expect(await listActiveSpaceMemberIds('s')).toHaveLength(N + 1)
    expect((await listActiveCircleMemberIds('c')).size).toBe(N + 1)
    expect(await resolveSpaceBroadcastAudience('s', ['tier:t'])).toHaveLength(N)
    expect(await resolveSpaceBroadcastAudience('s', ['journey:j'])).toHaveLength(N)
  })
  it('an event\'s guests, ticket holders and check-ins', async () => {
    expect((await resolveEventBroadcastReach('e', [])).profileIds).toHaveLength(N)
    const tickets = await resolveEventBroadcastReach('e', ['tickets'])
    expect([tickets.profileIds.length, tickets.guestEmails.length]).toEqual([N / 2, N / 2])
    expect((await resolveEventBroadcastReach('e', ['checked-in'])).profileIds).toHaveLength(N)
  })
  it('the pairing of members to the Space\'s own contacts', async () => {
    const own = Array.from({ length: N }, (_, n) => ({ id: `own${n}`, email: `m${n}@x.test` }))
    expect((await contactIdsInMemberSegment('s', 'members', own)).size).toBe(N)
  })
})

describe('a page that fails stops the send', () => {
  it('throws for a send, and only empties the picker', async () => {
    m.fail = { table: 'space_memberships', read: 2 }
    await expect(resolveSpaceBroadcastAudience('s', ['tier:t'])).rejects.toBeInstanceOf(AudienceReadError)
    m.reads = {}
    expect((await loadSpaceBroadcastSegments('s')).some(s => s.key === 'tier:t')).toBe(false)
    m.reads = {}
    // A list this send does not use cannot hold it up.
    expect(await resolveSpaceBroadcastAudience('s', ['members'])).toHaveLength(N + 1)
    m.fail = { table: 'event_tickets', read: 3 }; m.reads = {}
    await expect(resolveEventBroadcastReach('e', ['tickets'])).rejects.toBeInstanceOf(AudienceReadError)
    m.reads = {}
    expect((await loadEventBroadcastSegments('e')).some(s => s.key === 'tickets')).toBe(false)
  })
  it('a campaign to members reaches nobody and says it could not look', async () => {
    m.tables.contacts = [{ id: 'own', space_id: 's', email: 'm1@x.test', profile_id: null }]
    Object.assign(m, { fail: { table: 'space_members', read: 2 } })
    expect(await resolveAudiencePlan('s', { memberSegment: 'members' })).toMatchObject({ recipients: [], unreadable: true })
    Object.assign(m, { fail: null, reads: {} })
    m.tables.contacts.push({ id: 'r', space_id: 'root', email: 'm1@x.test', profile_id: `p${pad(1)}` })
    const plan = await resolveAudiencePlan('s', { memberSegment: 'members' })
    expect(plan.recipients).toEqual([{ contactId: 'own', email: 'm1@x.test' }])
    expect(plan).not.toHaveProperty('unreadable')
  })
  it('a Space Dispatch is not published at all, so sending again cannot post it twice', async () => {
    m.fail = { table: 'space_members', read: 3 }
    expect(await composeSpaceDispatch({ spaceId: 's', authorId: 'owner', body: 'Hi' })).toEqual({ dispatchId: null, enqueued: 0 })
    expect(m.inserts).toEqual([]); expect(m.push).not.toHaveBeenCalled()
    m.fail = null
    expect(await composeSpaceDispatch({ spaceId: 's', authorId: 'owner', body: 'Hi' })).toEqual({ dispatchId: 'd', enqueued: N })
  })
  it('an event broadcast sends to no one, whether the guest list or their addresses failed', async () => {
    const input = { segments: ['attendees'], channels: ['email'], subject: 'Hi', body: 'Rain plan' } as never
    for (const fail of [{ table: 'event_rsvps', read: 2 }, { table: 'profiles', read: 5 }]) {
      Object.assign(m, { fail, reads: {} })
      expect(await sendEventBroadcast('picnic', input)).toEqual({ error: expect.stringContaining('nothing was sent') })
    }
    expect(m.campaign).not.toHaveBeenCalled()
  })
})
