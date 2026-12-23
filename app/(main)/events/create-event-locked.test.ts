// createEvent and the locked allowance write (round 5). The harness is the one
// create-event-client.test.ts uses. The lock itself is proven on a real PostgreSQL in
// test/local-db/events_locked_allowance.py; this proves WHEN the action uses it, what it sends, and
// that today's insert still runs whenever no limit applies or the function is not installed.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const locked = vi.hoisted(() => ({
  limit: null as number | null,
  hosting: null as string | null,
  create: vi.fn(),
  spaceMeter: { ok: true } as { ok: true } | { ok: false; error: string },
  firstEvent: null as { slug: string } | null,
  creationToken: vi.fn(async () => undefined),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/events/locked-allowance', () => ({
  eventCreateLimit: async () => locked.limit,
  eventCreateRequestKey: (raw: unknown, host: string) => (typeof raw === 'string' && raw ? `event:${host}:${raw}` : null),
  createEventWithinAllowance: (...a: unknown[]) => locked.create(...a),
  eventGuestLimit: async () => null,
  sayYesWithinGuestAllowance: async () => ({ status: 'unavailable' }),
}))
vi.mock('@/lib/spaces/counted-meters', () => ({
  checkSpaceEventMeter: async () => locked.spaceMeter,
  checkEventGuestMeter: async () => ({ ok: true }),
}))

const HOST = 'profile-host-1'
const ROOT = 'space-root'
const REGION = 'scope-region-1'

const {
  adminFrom,
  adminInserts,
  sessionFrom,
  getMyProfileId,
} = vi.hoisted(() => {
  const adminInserts: Array<{ table: string; payload: Record<string, unknown> }> = []
  // A chainable fake: every filter returns the same builder; terminals resolve per table.
  function adminBuilder(table: string) {
    const b: Record<string, unknown> = {}
    const chain = () => b
    for (const m of ['select', 'eq', 'neq', 'is', 'gte', 'in', 'order', 'limit']) b[m] = chain
    b.maybeSingle = async () => {
      if (table === 'profiles') return { data: { membership_tier: 'free' }, error: null }
      if (table === 'events') return { data: locked.firstEvent, error: null }
      return { data: null, error: null }
    }
    b.single = async () => ({ data: { id: 'event-new-1' }, error: null })
    b.insert = (payload: Record<string, unknown>) => {
      adminInserts.push({ table, payload })
      return b
    }
    // The allowance count (`select('id', { count: 'exact', head: true })` then filters) awaits the
    // builder itself, so make it thenable with a zero count.
    b.then = (resolve: (v: unknown) => unknown) => resolve({ count: 0, data: null, error: null })
    return b
  }
  const adminFrom = vi.fn((table: string) => adminBuilder(table))
  // The SESSION client answers like production RLS does for a `host` on a root-stamped row: the
  // restrictive policy denies the insert. If the action ever writes through this client again the
  // behavioural test below fails with the member-facing error.
  function sessionBuilder() {
    const b: Record<string, unknown> = {}
    const chain = () => b
    for (const m of ['select', 'eq', 'neq', 'is', 'gte', 'in', 'order', 'limit', 'insert']) b[m] = chain
    b.maybeSingle = async () => ({ data: null, error: null })
    b.single = async () => ({
      data: null,
      error: { code: '42501', message: 'new row violates row-level security policy for table "events"' },
    })
    return b
  }
  const sessionFrom = vi.fn(() => sessionBuilder())
  return { adminFrom, adminInserts, sessionFrom, getMyProfileId: vi.fn() }
})

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ from: sessionFrom, auth: { getUser: async () => ({ data: { user: null } }) } }),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: adminFrom }),
}))
vi.mock('@/lib/auth', () => ({
  getMyProfileId,
  isPlatformStaff: async () => false,
  resolveCaller: async () => null,
}))

// ── Pass the governed create layer through (ADR-988, ADR-1249) ─────────────────────────────
// createEvent now runs its insert as the commit of a governed proposal. The layer is exercised in
// lib/ai/vera/create-entity.propose-and-confirm.test.ts; here the commit runs as-is, so these guards
// keep measuring WHICH CLIENT the insert lands on and WHOSE identity it stamps, not governance.
vi.mock('@/lib/ai/vera/create-entity', () => ({
  proposeAndConfirmCreate: async ({ commit }: { commit: (input: unknown) => Promise<unknown> }) => {
    try {
      return { data: await commit({ entity: 'event', draft: {}, actorProfileId: HOST, spaceId: null, proposalId: 'a1' }) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'failed' }
    }
  },
}))
vi.mock('@/lib/core/load-capabilities', () => ({
  getEventCapabilities: async () => new Set<string>(),
  getCircleCapabilities: async () => new Set<string>(),
}))
vi.mock('@/lib/pricing/member-leadership', () => ({
  memberWithinLeadershipAllowance: async () => true,
  EVENT_CREATE_CAP_MESSAGE: 'cap',
}))
vi.mock('@/lib/achievements', () => ({
  processGamificationEvent: async () => undefined,
  recordStreakActivity: async () => undefined,
}))
vi.mock('@/lib/gems', () => ({ awardGems: async () => undefined }))
vi.mock('@/lib/zaps', () => ({ awardZapsForAction: async () => undefined }))
vi.mock('@/lib/engagement/events', () => ({ recordEngagementEvent: async () => undefined }))
vi.mock('@/lib/verification/attendance', () => ({ markVerifiedByAttendance: async () => undefined }))
vi.mock('@/lib/event-recurrence', () => ({
  propagateAnchorEditsToOccurrences: async () => undefined,
  generateOccurrencesForAnchor: async () => undefined,
}))
vi.mock('@/lib/events/event-drafts', () => ({ resolveRegionScopeId: async () => REGION }))
vi.mock('@/lib/events/placement', () => ({
  listSpaceEventCreatorIds: async () => [],
  canCreateSpaceEvent: async () => false,
  journeyLinkPatch: (id: string | null) => ({ journey_id: id }),
}))
vi.mock('@/lib/journeys/authoring', () => ({ canEditJourney: async () => false }))
vi.mock('@/lib/events/event-lifecycle', () => ({ cancelAudit: () => ({}) }))
vi.mock('@/lib/events/cancellation', () => ({ refundAndNotifyForCancelledEvent: async () => undefined }))
vi.mock('@/lib/events/capacity', () => ({
  getCapacityInfo: async () => null,
  promoteFromWaitlist: async () => undefined,
}))
vi.mock('@/lib/events/rsvp-depth', () => ({ eventRequiresApproval: () => false }))
vi.mock('@/lib/events/store', () => ({ stampEventSpaceId: async (id?: string | null) => id ?? ROOT }))
vi.mock('@/lib/circles/store', () => ({ spaceIdForCircle: async () => ROOT }))
// CHECK_IN_LABEL rides along because the Event manifest reads it at module scope (ADR-1281):
// a partial mock of a module the manifest imports breaks every importer of the manifest.
vi.mock('@/lib/events/checkin-enabled', () => ({ readEventCheckInEnabled: () => false, CHECK_IN_LABEL: 'Let guests check in' }))
vi.mock('@/lib/events/checkin-window', () => ({ checkInWindowOpen: () => false }))
vi.mock('@/lib/events/admission', () => ({ isPendingApproval: () => false }))
vi.mock('@/lib/events/rsvp-window', () => ({ rsvpWindowStateFromDetails: () => ({ state: 'open' }) }))
vi.mock('@/lib/events/embeddings', () => ({ embedEvent: async () => undefined }))
vi.mock('@/lib/events/geocode', () => ({ saveEventLocation: async () => undefined }))
vi.mock('@/lib/events/geocode-provider', () => ({ nominatimGeocoder: {} }))
vi.mock('@/lib/email', () => ({ sendEventRsvpConfirmationEmail: async () => undefined }))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: async () => ({ allowed: false }) }))
vi.mock('@/lib/comms/sms', () => ({ sendSms: async () => undefined }))
vi.mock('@/lib/crm/interactions', () => ({ recordContactInteraction: async () => undefined }))
vi.mock('@/lib/crm/lead-capture', () => ({ captureEventLead: async () => undefined }))
vi.mock('@/lib/rewards/connector', () => ({ rewardConnectorAttendanceForCheckin: async () => undefined }))
vi.mock('@/lib/rewards/creation', () => ({ awardCreationToken: locked.creationToken }))
vi.mock('@/components/events/add-to-calendar', () => ({ buildGoogleCalendarUrl: () => '' }))
vi.mock('@/lib/ai/events-ai', () => ({ draftEventSpark: async () => null }))
vi.mock('@/lib/studio/steer-store', () => ({ saveSteer: async () => undefined }))
// `resolveHostingSpaceId` joins the pair (PROG-CAL3): createEvent resolves the HOSTING Space --
// root excluded -- before authorizing the Plan link, so that a personal event, whose space_id is
// stamped to the root tenant, resolves null and carries no Plan link rather than one of the
// platform tenant's. null here is the personal-event answer this suite's caller has.
vi.mock('@/lib/events/host-space', () => ({
  resolveHostingSpaceIdFromRow: () => null,
  resolveHostingSpaceId: () => locked.hosting,
}))
vi.mock('@/lib/pricing/payments-gate', async (original) => ({
  ...(await original<typeof import('@/lib/pricing/payments-gate')>()),
  spacePaymentsVerdict: async () => ({ ok: true }),
}))

import { createEvent } from './actions'
import { isError } from '@/lib/action-result'

function hostForm(key?: string): FormData {
  const fd = new FormData()
  fd.set('title', 'Sample Studio night')
  fd.set('startsAt', '2027-03-01T19:00')
  fd.set('scopeType', 'public')
  if (key) fd.set('requestKey', key)
  return fd
}

const eventInserts = () => adminInserts.filter((i) => i.table === 'events')
async function settle(): Promise<void> {
  for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r))
}

beforeEach(() => {
  adminInserts.length = 0
  adminFrom.mockClear()
  sessionFrom.mockClear()
  getMyProfileId.mockResolvedValue(HOST)
  locked.limit = null
  locked.hosting = null
  locked.create.mockReset()
  locked.spaceMeter = { ok: true }
  locked.firstEvent = null
  locked.creationToken.mockClear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('createEvent and the locked allowance write', () => {
  it('no limit applies (gates not live): the plain insert runs and the function is never called', async () => {
    const res = await createEvent(hostForm('key-0000000000000001'))
    expect(isError(res)).toBe(false)
    expect(locked.create).not.toHaveBeenCalled()
    expect(eventInserts()).toHaveLength(1)
  })

  it('a limit applies: the same row goes through the function, with the host, the limit and the key, and no plain insert', async () => {
    locked.limit = 2
    locked.create.mockResolvedValue({ status: 'created', id: 'event-locked-1' })
    const res = await createEvent(hostForm('key-0000000000000001'))
    await settle()
    expect(isError(res)).toBe(false)
    expect(eventInserts()).toHaveLength(0)
    const sent = locked.create.mock.calls[0]?.[0] as { row: Record<string, unknown> } & Record<string, unknown>
    expect(sent).toMatchObject({ hostProfileId: HOST, hostSpaceId: null, limit: 2, requestKey: `event:${HOST}:key-0000000000000001` })
    expect(sent.row).toMatchObject({ title: 'Sample Studio night', host_id: HOST, scope_id: REGION, space_id: ROOT })
    expect(sent.row).not.toHaveProperty('host_space_id')
    expect(locked.creationToken).toHaveBeenCalledWith(HOST, 'event', 'event-locked-1')
  })

  it('the last place went to someone else between the check and the write: refused in the cap\'s own words, nothing written', async () => {
    locked.limit = 2
    locked.create.mockResolvedValue({ status: 'over_allowance' })
    const res = await createEvent(hostForm())
    await settle()
    expect(res).toEqual({ error: 'cap' })
    expect(eventInserts()).toHaveLength(0)
    expect(locked.creationToken).not.toHaveBeenCalled()
  })

  it('the function is not installed: today\'s insert runs, once', async () => {
    locked.limit = 2
    locked.create.mockResolvedValue({ status: 'unavailable' })
    const res = await createEvent(hostForm())
    expect(isError(res)).toBe(false)
    expect(eventInserts()).toHaveLength(1)
    expect(eventInserts()[0]?.payload).toMatchObject({ title: 'Sample Studio night', host_id: HOST })
  })

  it('the function fails for another reason: the create fails and there is no second, unlocked write', async () => {
    locked.limit = 2
    locked.create.mockResolvedValue({ status: 'failed', error: { code: '23505', message: 'duplicate slug' } })
    const res = await createEvent(hostForm())
    expect(res).toEqual({ error: 'Could not create the event. Please try again.' })
    expect(eventInserts()).toHaveLength(0)
  })

  it('the same request again: answers with the first event\'s address and repeats no reward', async () => {
    locked.limit = 2
    locked.create.mockResolvedValue({ status: 'replayed', id: 'event-first' })
    locked.firstEvent = { slug: 'sample-studio-night-2027-03-01' }
    const res = await createEvent(hostForm('key-0000000000000001'))
    await settle()
    expect(res).toEqual({ data: { slug: 'sample-studio-night-2027-03-01' } })
    expect(eventInserts()).toHaveLength(0)
    expect(locked.creationToken).not.toHaveBeenCalled()
  })

  it('refuses a price under the $3 minimum or a size past the limit, and says which (LIVE-4831, LIVE-4834)', async () => {
    locked.hosting = 'space-1'
    const priced = (cents: string) => {
      const fd = hostForm()
      fd.set('priceCents', cents)
      return createEvent(fd)
    }
    expect(await priced('100')).toEqual({ error: 'A paid ticket starts at $3. Set it to free, or to $3 or more.' })
    expect(await priced('99999999999')).toEqual({ error: 'The highest price is $1,000,000.' })
    const crowd = hostForm()
    crowd.set('capacity', '999999999999')
    expect(await createEvent(crowd)).toEqual({ error: 'The largest group size is 100,000. Leave it blank for unlimited.' })
    expect(eventInserts()).toHaveLength(0)
    expect(isError(await priced('300'))).toBe(false)
  })
})
