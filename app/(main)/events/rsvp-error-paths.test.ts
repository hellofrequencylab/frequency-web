import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'

// ── RSVP writes that the DB refuses must not fire the "you're in" side-effects ─────────────────
//
// THE BUG (scan-2 L5-01, P1). Every `event_rsvps` insert/update in setRsvpStatus / toggleRSVP was
// awaited and its `error` discarded. readRsvpStatus then found no row and returned null, and the
// `stored ?? next` fallback treated the member's INTENT as the seat: gems paid, streak ticked, the
// "You're going" email + SMS sent, a CRM lead captured, while no RSVP row existed and the page still
// showed the member as not going. The concrete refused write today is a suspended member (migration
// 20270344000000 attaches trg_event_rsvps_block_suspended, which RAISEs on insert). Repeatable per
// tap, because each tap re-read "no existing row" and paid the first-RSVP gem again.
//
// Companions in the same file: the promoted waitlist seat is now handed to notifyPromotedSeat
// (L5-02), the approval gate fails CLOSED on a read error (L5-15), and checkInEvent names the
// reason it refused (L5-21).

const EVENT = 'event-1'
const ME = 'profile-me'

type Row = Record<string, unknown>

const state = vi.hoisted(() => ({
  /** The member's current event_rsvps row, as the admin pre-read returns it. */
  existing: null as Row | null,
  /** What readRsvpStatus finds AFTER the write; null = no row. */
  stored: null as string | null,
  /** The error every session-client event_rsvps write resolves with. */
  writeError: null as { code?: string; message: string } | null,
  /** True when another request already changed the row, so a conditional update matches nothing. */
  alreadyMoved: false,
  /** events.rsvp_requires_approval, or an error on that read. */
  requiresApproval: false,
  approvalReadError: null as { message: string } | null,
  /** Whether the check-in window is open. */
  checkInWindowOpen: true,
  /** Whether the member holds a succeeded event_tickets row for the event (LIVE-317). */
  ownsTicket: false,
  /** Extra columns on the events row (a members-only gathering), and the viewer's own Circle row. */
  eventPatch: {} as Row,
  circleMembership: null as Row | null,
}))

const fx = vi.hoisted(() => ({
  sessionWrites: [] as Array<{ op: 'insert' | 'update'; payload: Row }>,
  adminInserts: [] as Array<{ table: string; payload: Row }>,
  awardGems: vi.fn(async () => undefined),
  recordStreakActivity: vi.fn(async () => undefined),
  sendEmail: vi.fn(async () => undefined),
  sendSms: vi.fn(async () => ({ allowed: false })),
  captureEventLead: vi.fn(async () => undefined),
  promoteFromWaitlist: vi.fn(async () => null as null | Row),
  notifyPromotedSeat: vi.fn(async () => undefined),
  getMyProfileId: vi.fn(async () => ME as string | null),
  /** Every track() call the action made, in order (LIVE-189). */
  trackCalls: [] as Array<{ event: string; props: Record<string, unknown>; actor: string | null; key?: string }>,
  /**
   * A stand-in for the engagement_events ledger, keyed exactly the way the real one is: an upsert
   * on `idempotency_key` with `ignoreDuplicates`. This is what makes the exactly-once assertion
   * below a test of the CONSEQUENCE (one ledger row per person per event) rather than of the call
   * count, which is allowed to be higher.
   */
  ledger: new Map<string, { event: string; props: Record<string, unknown>; actor: string | null }>(),
}))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (table: string) => {
      const b: Row = {}
      const chain = () => b
      let updating = false
      for (const m of ['select', 'eq', 'neq', 'is', 'in', 'order', 'limit']) b[m] = chain
      b.insert = (payload: Row) => {
        if (table === 'event_rsvps') fx.sessionWrites.push({ op: 'insert', payload })
        return b
      }
      b.update = (payload: Row) => {
        if (table === 'event_rsvps') fx.sessionWrites.push({ op: 'update', payload })
        updating = true
        return b
      }
      b.maybeSingle = async () => ({
        data: table === 'event_rsvps' && state.alreadyMoved ? { status: 'not_going', approval_status: 'none' } : null,
        error: null,
      })
      b.then = (resolve: (v: unknown) => unknown) => {
        const error = table === 'event_rsvps' ? state.writeError : null
        const landed = updating && !error && !state.alreadyMoved
        return resolve({ data: updating && !error ? (landed ? [{ id: 'rsvp-1' }] : []) : null, error })
      }
      return b
    },
  }),
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    auth: { admin: { getUserById: async () => ({ data: { user: { email: 'me@example.com' } } }) } },
    from: (table: string) => {
      let cols = ''
      const b: Row = {}
      const chain = () => b
      for (const m of ['eq', 'neq', 'is', 'in', 'order', 'limit']) b[m] = chain
      b.select = (c: string) => { cols = c; return b }
      b.insert = (payload: Row) => { fx.adminInserts.push({ table, payload }); return b }
      b.update = () => b
      b.delete = () => b
      b.then = (resolve: (v: unknown) => unknown) => resolve({ data: null, error: null, count: 0 })
      b.maybeSingle = async () => {
        if (table === 'events') {
          if (cols === 'rsvp_requires_approval') {
            if (state.approvalReadError) return { data: null, error: state.approvalReadError }
            return { data: { rsvp_requires_approval: state.requiresApproval }, error: null }
          }
          return {
            data: {
              id: EVENT, is_cancelled: false, starts_at: '2030-06-01T17:00:00Z', ends_at: null,
              time_zone: null, details: null, host_id: 'profile-host', title: 'Sunrise breathwork',
              location: null, slug: 'sunrise', description: null, scope_id: null, scope_type: null,
              host: { display_name: 'Host' }, space_id: null, host_space_id: null, theme: null,
              ...state.eventPatch,
            },
            error: null,
          }
        }
        if (table === 'event_rsvps') {
          if (cols === 'status') return { data: state.stored ? { status: state.stored } : null, error: null }
          if (cols === 'status, approval_status') {
            return { data: state.existing, error: null }
          }
          return { data: state.existing, error: null }
        }
        if (table === 'profiles') {
          return { data: { display_name: 'Mia', auth_user_id: 'auth-1', home_timezone: null }, error: null }
        }
        if (table === 'memberships') return { data: state.circleMembership, error: null }
        if (table === 'event_tickets') {
          return { data: state.ownsTicket ? { id: 'ticket-1' } : null, error: null }
        }
        return { data: null, error: null }
      }
      return b
    },
  }),
}))

vi.mock('@/lib/auth', () => ({
  getMyProfileId: fx.getMyProfileId,
  isPlatformStaff: async () => false,
  resolveCaller: async () => null,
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
  recordStreakActivity: fx.recordStreakActivity,
}))
vi.mock('@/lib/gems', () => ({ awardGems: fx.awardGems }))
vi.mock('@/lib/zaps', () => ({ awardZapsForAction: async () => ({ amount: 0 }) }))
vi.mock('@/lib/engagement/events', () => ({ recordEngagementEvent: async () => ({ recorded: false }) }))
// track() mirrored onto the fake ledger above: a call with a key already present is dropped, which
// is precisely what recordEngagementEvent's ignoreDuplicates upsert does with a stable key.
vi.mock('@/lib/analytics/track', () => ({
  track: async (
    event: string,
    props: Record<string, unknown> = {},
    actor: string | null = null,
    opts: { idempotencyKey?: string } = {},
  ) => {
    fx.trackCalls.push({ event, props, actor, key: opts.idempotencyKey })
    // No key means "one row per call", so the default carries a unique suffix like track()'s does.
    const key = opts.idempotencyKey ?? `${event}:${actor}:${fx.trackCalls.length}`
    if (!fx.ledger.has(key)) fx.ledger.set(key, { event, props, actor })
  },
}))
vi.mock('@/lib/verification/attendance', () => ({ markVerifiedByAttendance: async () => undefined }))
vi.mock('@/lib/event-recurrence', () => ({
  propagateAnchorEditsToOccurrences: async () => undefined,
  generateOccurrencesForAnchor: async () => undefined,
}))
vi.mock('@/lib/events/event-drafts', () => ({ resolveRegionScopeId: async () => null }))
vi.mock('@/lib/events/placement', () => ({
  listSpaceEventCreatorIds: async () => [],
  canCreateSpaceEvent: async () => false,
  journeyLinkPatch: (id: string | null) => ({ journey_id: id }),
}))
vi.mock('@/lib/journeys/authoring', () => ({ canEditJourney: async () => false }))
vi.mock('@/lib/events/event-lifecycle', () => ({ cancelAudit: () => ({}) }))
vi.mock('@/lib/events/cancellation', () => ({ refundAndNotifyForCancelledEvent: async () => undefined }))
vi.mock('@/lib/events/capacity', () => ({
  getCapacityInfo: async () => ({ capacity: null, going: 0, spotsLeft: null, isFull: false }),
  promoteFromWaitlist: fx.promoteFromWaitlist,
}))
// PB-2 ships this module; the action only needs the seam to exist.
vi.mock('@/lib/events/waitlist-notify', () => ({ notifyPromotedSeat: fx.notifyPromotedSeat }))
vi.mock('@/lib/events/store', () => ({ stampEventSpaceId: async (id?: string | null) => id ?? null }))
vi.mock('@/lib/circles/store', () => ({ spaceIdForCircle: async () => null }))
// CHECK_IN_LABEL rides along because the Event manifest reads it at module scope (ADR-1281):
// a partial mock of a module the manifest imports breaks every importer of the manifest.
vi.mock('@/lib/events/checkin-enabled', () => ({ readEventCheckInEnabled: () => true, CHECK_IN_LABEL: 'Let guests check in' }))
vi.mock('@/lib/events/checkin-window', () => ({ checkInWindowOpen: () => state.checkInWindowOpen }))
vi.mock('@/lib/events/admission', () => ({
  isPendingApproval: (r: { approval_status?: string }) => r.approval_status === 'pending',
}))
vi.mock('@/lib/events/rsvp-window', () => ({ rsvpWindowStateFromDetails: () => 'open' }))
vi.mock('@/lib/events/embeddings', () => ({ embedEvent: async () => undefined }))
vi.mock('@/lib/events/geocode', () => ({ saveEventLocation: async () => undefined }))
vi.mock('@/lib/events/geocode-provider', () => ({ nominatimGeocoder: {} }))
vi.mock('@/lib/email', () => ({ sendEventRsvpConfirmationEmail: fx.sendEmail }))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: async () => ({ allowed: true }) }))
vi.mock('@/lib/comms/sms', () => ({ sendSms: fx.sendSms }))
vi.mock('@/lib/crm/interactions', () => ({ recordContactInteraction: async () => undefined }))
vi.mock('@/lib/crm/lead-capture', () => ({ captureEventLead: fx.captureEventLead }))
vi.mock('@/lib/rewards/connector', () => ({ rewardConnectorAttendanceForCheckin: async () => undefined }))
vi.mock('@/lib/rewards/creation', () => ({
  awardCreationToken: async () => undefined,
  awardValidatedCreation: async () => undefined,
}))
vi.mock('@/components/events/add-to-calendar', () => ({ buildGoogleCalendarUrl: () => '' }))
vi.mock('@/lib/ai/events-ai', () => ({ draftEventSpark: async () => null }))
vi.mock('@/lib/studio/steer-store', () => ({ saveSteer: async () => undefined }))
vi.mock('@/lib/events/host-space', () => ({ resolveHostingSpaceIdFromRow: async () => 'space-1' }))
// The guest allowance (round 5). Defaults are today's answers: the meter grants and no limit applies,
// so every test above runs the plain write exactly as before.
const guests = vi.hoisted(() => ({
  meterOk: true,
  limit: null as number | null,
  yes: vi.fn(async (..._a: unknown[]) => ({ status: 'going' }) as { status: string; error?: { code?: string; message: string } }),
}))
vi.mock('@/lib/spaces/counted-meters', () => ({
  checkEventGuestMeter: async () => (guests.meterOk ? { ok: true } : { ok: false, error: 'full' }),
  checkSpaceEventMeter: async () => ({ ok: true }),
}))
vi.mock('@/lib/events/locked-allowance', () => ({
  eventGuestLimit: async () => guests.limit,
  sayYesWithinGuestAllowance: (...a: unknown[]) => guests.yes(...a),
  eventCreateLimit: async () => null,
  eventCreateRequestKey: () => null,
  createEventWithinAllowance: async () => ({ status: 'unavailable' }),
}))

import { setRsvpStatus, setRsvpPlusOnes, toggleRSVP, checkInEvent } from './actions'

// The side-effects are fire-and-forget (`void (async () => …)()` and un-awaited promises), so a
// resolved action does not mean they have run. Drain the microtask queue a few times before
// asserting either way.
async function flush(): Promise<void> {
  for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r))
}

const SUSPENDED = {
  code: 'P0001',
  message: 'Account is suspended and cannot contribute until the suspension is lifted.',
}

beforeEach(() => {
  state.existing = null
  state.stored = null
  state.writeError = null
  state.alreadyMoved = false
  state.requiresApproval = false
  state.approvalReadError = null
  state.checkInWindowOpen = true
  state.ownsTicket = false
  fx.sessionWrites.length = 0
  fx.adminInserts.length = 0
  fx.awardGems.mockClear()
  fx.recordStreakActivity.mockClear()
  fx.sendEmail.mockClear()
  fx.sendSms.mockClear()
  fx.captureEventLead.mockClear()
  fx.promoteFromWaitlist.mockReset()
  fx.promoteFromWaitlist.mockResolvedValue(null)
  fx.notifyPromotedSeat.mockClear()
  fx.getMyProfileId.mockResolvedValue(ME)
  fx.trackCalls.length = 0
  fx.ledger.clear()
  guests.meterOk = true
  guests.limit = null
  guests.yes.mockReset()
  guests.yes.mockResolvedValue({ status: 'going' })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

/** The ledger rows for one analytics event, after duplicate keys have been absorbed. */
function ledgerRows(event: string) {
  return [...fx.ledger.values()].filter((r) => r.event === event)
}

function expectNoSeatSideEffects() {
  expect(fx.awardGems).not.toHaveBeenCalled()
  expect(fx.recordStreakActivity).not.toHaveBeenCalled()
  expect(fx.sendEmail).not.toHaveBeenCalled()
  expect(fx.sendSms).not.toHaveBeenCalled()
  expect(fx.captureEventLead).not.toHaveBeenCalled()
  expect(fx.adminInserts.filter((i) => i.table === 'event_posts')).toHaveLength(0)
}

describe('L5-01: a refused RSVP write fires nothing and tells the caller', () => {
  it('setRsvpStatus(going): the suspended-member insert is refused → { error }, no gems / email / SMS / lead / feed line', async () => {
    state.writeError = SUSPENDED
    const res = await setRsvpStatus(EVENT, 'going', { slug: 'sunrise' })
    await flush()
    expect(res).toEqual({ error: 'Your account is suspended, so you cannot RSVP right now.' })
    expect(fx.sessionWrites.map((w) => w.op)).toEqual(['insert'])
    expectNoSeatSideEffects()
  })

  it('setRsvpStatus(going): any other refusal reads as a plain retry message', async () => {
    state.writeError = { code: '23505', message: 'duplicate key value violates unique constraint' }
    const res = await setRsvpStatus(EVENT, 'going')
    await flush()
    expect(res).toEqual({ error: 'Could not save your RSVP. Please try again.' })
    expectNoSeatSideEffects()
  })

  it('setRsvpStatus(going): the write lands and the row reads back going → side-effects run', async () => {
    state.stored = 'going'
    const res = await setRsvpStatus(EVENT, 'going', { slug: 'sunrise' })
    await flush()
    expect(res).toEqual({ data: undefined })
    expect(fx.awardGems).toHaveBeenCalledWith(ME, 'event_rsvp')
    expect(fx.recordStreakActivity).toHaveBeenCalledWith(ME, 'attendance')
    expect(fx.sendEmail).toHaveBeenCalledTimes(1)
    expect(fx.sendSms).toHaveBeenCalledTimes(1)
    expect(fx.captureEventLead).toHaveBeenCalledTimes(1)
    expect(fx.adminInserts.filter((i) => i.table === 'event_posts')).toHaveLength(1)
  })

  it('setRsvpStatus(going): the write reports success but no row can be read back → failure, no fallback to the intent', async () => {
    // The pre-fix `stored ?? next` fallback is exactly the path the suspended-member trigger
    // reached. With the error now read first this arm only fires on a server fault, and it must
    // still fire NOTHING.
    state.stored = null
    const res = await setRsvpStatus(EVENT, 'going')
    await flush()
    expect(res).toEqual({ error: 'Could not save your RSVP. Please try again.' })
    expectNoSeatSideEffects()
  })

  it('setRsvpStatus(going): the trigger demotes to waitlist → no gems, waitlist confirmation only', async () => {
    state.stored = 'waitlist'
    const res = await setRsvpStatus(EVENT, 'going')
    await flush()
    expect(res).toEqual({ data: undefined })
    expect(fx.awardGems).not.toHaveBeenCalled()
    expect(fx.sendEmail).toHaveBeenCalledTimes(1)
    expect((fx.sendEmail.mock.calls[0] as unknown[])[0]).toMatchObject({ status: 'waitlist' })
  })

  it('setRsvpStatus(not_going): a refused step-back keeps the seat, so nobody is promoted on top of it', async () => {
    state.existing = { id: 'rsvp-1', status: 'going', approval_status: 'none' }
    state.writeError = { message: 'permission denied for table event_rsvps' }
    const res = await setRsvpStatus(EVENT, 'not_going')
    expect(res).toEqual({ error: 'Could not save your RSVP. Please try again.' })
    expect(fx.promoteFromWaitlist).not.toHaveBeenCalled()
    expect(fx.notifyPromotedSeat).not.toHaveBeenCalled()
  })

  it('toggleRSVP: a refused first insert fires nothing (form action, so the refusal is only logged)', async () => {
    state.writeError = SUSPENDED
    await toggleRSVP(EVENT)
    await flush()
    expect(fx.sessionWrites.map((w) => w.op)).toEqual(['insert'])
    expectNoSeatSideEffects()
  })

  it('toggleRSVP: a landed first insert that reads back going pays the first-RSVP gem once', async () => {
    state.stored = 'going'
    await toggleRSVP(EVENT)
    await flush()
    expect(fx.awardGems).toHaveBeenCalledTimes(1)
    expect(fx.sendEmail).toHaveBeenCalledTimes(1)
  })
})

describe('L5-02: the promoted waitlist seat is handed to the notifier', () => {
  it('setRsvpStatus(not_going) frees a seat, promotes, and notifies the seat it moved', async () => {
    state.existing = { id: 'rsvp-1', status: 'going', approval_status: 'none' }
    const seat = { rsvpId: 'rsvp-2', profileId: 'profile-b', guestEmail: null }
    fx.promoteFromWaitlist.mockResolvedValue(seat)
    const res = await setRsvpStatus(EVENT, 'not_going')
    expect(res).toEqual({ data: undefined })
    expect(fx.promoteFromWaitlist).toHaveBeenCalledWith(EVENT)
    expect(fx.notifyPromotedSeat).toHaveBeenCalledWith(seat, EVENT)
  })

  it('a guest seat (no profile) is notified the same way', async () => {
    state.existing = { id: 'rsvp-1', status: 'going', approval_status: 'none' }
    const seat = { rsvpId: 'rsvp-3', profileId: null, guestEmail: 'guest@example.com' }
    fx.promoteFromWaitlist.mockResolvedValue(seat)
    await setRsvpStatus(EVENT, 'maybe')
    expect(fx.notifyPromotedSeat).toHaveBeenCalledWith(seat, EVENT)
  })

  it('a repeated cancellation that changed nothing promotes and notifies nobody', async () => {
    state.existing = { id: 'rsvp-1', status: 'going', approval_status: 'none' }
    state.alreadyMoved = true
    expect(await setRsvpStatus(EVENT, 'not_going')).toEqual({ data: undefined })
    await toggleRSVP(EVENT)
    expect(fx.promoteFromWaitlist).not.toHaveBeenCalled()
    expect(fx.notifyPromotedSeat).not.toHaveBeenCalled()
  })

  it('withdrawing a request the host never approved frees no seat', async () => {
    state.existing = { id: 'rsvp-1', status: 'going', approval_status: 'pending' }
    await setRsvpStatus(EVENT, 'not_going')
    expect(fx.sessionWrites).toHaveLength(1)
    expect(fx.promoteFromWaitlist).not.toHaveBeenCalled()
  })

  it('nobody to promote → the notifier is never called', async () => {
    state.existing = { id: 'rsvp-1', status: 'going', approval_status: 'none' }
    await setRsvpStatus(EVENT, 'not_going')
    expect(fx.promoteFromWaitlist).toHaveBeenCalledTimes(1)
    expect(fx.notifyPromotedSeat).not.toHaveBeenCalled()
  })

  it('a notifier failure is logged and never fails the withdrawal', async () => {
    state.existing = { id: 'rsvp-1', status: 'going', approval_status: 'none' }
    fx.promoteFromWaitlist.mockResolvedValue({ rsvpId: 'rsvp-2', profileId: 'profile-b', guestEmail: null })
    fx.notifyPromotedSeat.mockRejectedValueOnce(new Error('smtp down'))
    const res = await setRsvpStatus(EVENT, 'not_going')
    expect(res).toEqual({ data: undefined })
  })

  it('toggleRSVP withdraw from going promotes and notifies too', async () => {
    state.existing = { id: 'rsvp-1', status: 'going', approval_status: 'none' }
    const seat = { rsvpId: 'rsvp-2', profileId: 'profile-b', guestEmail: null }
    fx.promoteFromWaitlist.mockResolvedValue(seat)
    await toggleRSVP(EVENT)
    expect(fx.notifyPromotedSeat).toHaveBeenCalledWith(seat, EVENT)
  })
})

describe('L5-15: the approval gate fails CLOSED on a read error', () => {
  it('setRsvpStatus(going): the rsvp_requires_approval read errors → the seat is written pending, nothing "you are in" fires', async () => {
    state.approvalReadError = { message: 'connection reset' }
    state.stored = 'going'
    const res = await setRsvpStatus(EVENT, 'going')
    await flush()
    expect(res).toEqual({ data: undefined })
    expect(fx.sessionWrites[0]?.payload).toMatchObject({ status: 'going', approval_status: 'pending' })
    expect(fx.awardGems).not.toHaveBeenCalled()
    expect(fx.sendEmail).not.toHaveBeenCalled()
    // A request still signals intent to the hosting Space, exactly as a real pending request does.
    expect(fx.captureEventLead).toHaveBeenCalledTimes(1)
  })

  it('toggleRSVP first RSVP: the same read error also lands as pending', async () => {
    state.approvalReadError = { message: 'connection reset' }
    state.stored = 'going'
    await toggleRSVP(EVENT)
    await flush()
    expect(fx.sessionWrites[0]?.payload).toMatchObject({ approval_status: 'pending' })
    expect(fx.awardGems).not.toHaveBeenCalled()
  })

  it('a clean read of false still admits directly', async () => {
    state.requiresApproval = false
    state.stored = 'going'
    await setRsvpStatus(EVENT, 'going')
    await flush()
    expect(fx.sessionWrites[0]?.payload).toMatchObject({ approval_status: 'none' })
    expect(fx.awardGems).toHaveBeenCalledTimes(1)
  })

  it('a row the host already approved never re-enters the queue, read error or not', async () => {
    state.existing = { id: 'rsvp-1', status: 'maybe', approval_status: 'approved' }
    state.approvalReadError = { message: 'connection reset' }
    state.stored = 'going'
    await setRsvpStatus(EVENT, 'going')
    await flush()
    expect(fx.sessionWrites[0]?.payload).toEqual({ status: 'going' })
    expect(fx.awardGems).not.toHaveBeenCalled() // an existing row is not a FIRST RSVP
    expect(fx.sendEmail).toHaveBeenCalledTimes(1)
  })
})

describe('L5-21: checkInEvent names the reason it refused', () => {
  it('window closed → reason window_closed', async () => {
    state.checkInWindowOpen = false
    expect(await checkInEvent(EVENT)).toEqual({ ok: false, reason: 'window_closed' })
  })

  it('not going → reason not_going; pending → reason pending', async () => {
    state.existing = { status: 'maybe', approval_status: 'none' }
    expect(await checkInEvent(EVENT)).toEqual({ ok: false, reason: 'not_going' })
    state.existing = { status: 'going', approval_status: 'pending' }
    expect(await checkInEvent(EVENT)).toEqual({ ok: false, reason: 'pending' })
  })

  it('signed out → reason signed_out', async () => {
    fx.getMyProfileId.mockResolvedValue(null)
    expect(await checkInEvent(EVENT)).toEqual({ ok: false, reason: 'signed_out' })
  })
})

// ── LIVE-317: a ticket is a seat ──────────────────────────────────────────────────────────────
//
// claim_guest_tickets() sets buyer_profile_id and mints no RSVP row, and a member who pays on a
// tickets-mode event has no RSVP row either. The action read `event_rsvps` alone and answered
// `not_going`, so nobody holding a ticket could check in, on the page or through the QR door.

describe('LIVE-317: a succeeded ticket admits a member to check-in', () => {
  it('a member with a succeeded ticket and NO RSVP row checks in inside the window', async () => {
    state.existing = null
    state.ownsTicket = true
    // recordEngagementEvent is mocked to `recorded: false`, so a clean pass reads as the idempotent
    // repeat — the point is that the seat check let the member THROUGH to the ledger.
    expect(await checkInEvent(EVENT)).toEqual({ ok: true, alreadyCheckedIn: true })
  })

  it('a member with neither a ticket nor a going RSVP is still refused as not_going', async () => {
    state.existing = null
    state.ownsTicket = false
    expect(await checkInEvent(EVENT)).toEqual({ ok: false, reason: 'not_going' })
  })

  it('the ticket does not reopen a shut window or a cancelled door', async () => {
    state.ownsTicket = true
    state.checkInWindowOpen = false
    expect(await checkInEvent(EVENT)).toEqual({ ok: false, reason: 'window_closed' })
  })

  it('a pending RSVP with no ticket still reads pending, not not_going', async () => {
    state.existing = { status: 'going', approval_status: 'pending' }
    state.ownsTicket = false
    expect(await checkInEvent(EVENT)).toEqual({ ok: false, reason: 'pending' })
  })
})

// ── LIVE-189: the RSVP conversion reaches the ledger, exactly once per (profile, event) ────────
//
// `event.rsvp` is the last step of the `circle_to_rsvp` funnel (lib/analytics/journeys.ts) and was
// declared `unimplemented` for the registry's whole life because nothing emitted it: an RSVP wrote
// an `event_rsvps` row and stopped. The step read 0 and meant "not measured", not "nobody went".
//
// The risk on the other side of the fix is DOUBLE COUNTING: a member who withdraws and re-RSVPs,
// double-taps, or gets scanned in at the door on top of an existing seat would otherwise inflate
// the one conversion the product is judged on. The stable idempotency key is the whole defence,
// so it is asserted against a ledger that dedupes, not against a call count.

describe('LIVE-189: event.rsvp', () => {
  it('a confirmed first RSVP records the conversion, keyed on (event, profile)', async () => {
    state.stored = 'going'
    await setRsvpStatus(EVENT, 'going', { slug: 'sunrise' })
    await flush()
    expect(ledgerRows('event.rsvp')).toEqual([
      { event: 'event.rsvp', props: { eventId: EVENT }, actor: ME },
    ])
    expect(fx.trackCalls[0]?.key).toBe(`event.rsvp:${EVENT}:${ME}`)
  })

  it('is EXACTLY ONCE across a repeated RSVP: withdraw, re-join, and a second path all collapse', async () => {
    // 1. First RSVP (insert).
    state.stored = 'going'
    await toggleRSVP(EVENT)
    await flush()
    // 2. Withdraw, then re-join through the toggle (update, firstTime = false).
    state.existing = { id: 'rsvp-1', status: 'not_going', approval_status: 'none' }
    await toggleRSVP(EVENT)
    await flush()
    // 3. And again through the other path — the one the QR door calls.
    state.existing = { id: 'rsvp-1', status: 'maybe', approval_status: 'none' }
    await setRsvpStatus(EVENT, 'going')
    await flush()

    // The action emitted every time, which is correct: it never guesses which tap was the first.
    const emits = fx.trackCalls.filter((c) => c.event === 'event.rsvp')
    expect(emits.length).toBeGreaterThan(1)
    // Every emit carried the SAME stable key, so the ledger holds one row and the funnel counts
    // one person. This is the assertion that would fail if the key ever picked up a timestamp,
    // a random suffix, or the RSVP row's id.
    expect(new Set(emits.map((c) => c.key))).toEqual(new Set([`event.rsvp:${EVENT}:${ME}`]))
    expect(ledgerRows('event.rsvp')).toHaveLength(1)
  })

  it('a waitlisted seat is not an RSVP conversion', async () => {
    state.stored = 'waitlist'
    await setRsvpStatus(EVENT, 'going')
    await flush()
    expect(ledgerRows('event.rsvp')).toHaveLength(0)
  })

  it('a request still waiting on the host is not an RSVP conversion', async () => {
    state.requiresApproval = true
    state.stored = 'going'
    await setRsvpStatus(EVENT, 'going')
    await flush()
    expect(fx.sessionWrites[0]?.payload).toMatchObject({ approval_status: 'pending' })
    expect(ledgerRows('event.rsvp')).toHaveLength(0)
  })

  it('a refused write records nothing, like every other seat side-effect', async () => {
    state.writeError = SUSPENDED
    await setRsvpStatus(EVENT, 'going')
    await flush()
    expect(ledgerRows('event.rsvp')).toHaveLength(0)
  })

  it('stepping back to maybe / not_going never records a conversion', async () => {
    state.existing = { id: 'rsvp-1', status: 'going', approval_status: 'none' }
    await setRsvpStatus(EVENT, 'maybe')
    await setRsvpStatus(EVENT, 'not_going')
    await flush()
    expect(ledgerRows('event.rsvp')).toHaveLength(0)
  })
})

// ── Source shape: the fallback cannot come back ────────────────────────────────────────────────

describe('source shape', () => {
  const src = readFileSync('app/(main)/events/actions.ts', 'utf8')
  const code = src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')

  it('no event_rsvps write is awaited and discarded', () => {
    // A bare `await <client>.from('event_rsvps').insert|update(` at the start of a statement is the
    // pre-fix shape. Every write must land in a destructure that reads `error`.
    expect(code).not.toMatch(/^\s*await\s+\w+\s*\n?\s*\.from\('event_rsvps'\)\s*\n?\s*\.(insert|update)\(/m)
  })

  it('the intent fallback is gone', () => {
    expect(code).not.toMatch(/stored\s*\?\?\s*next/)
  })

  it('the approval gate reads through the fail-closed local reader, not rsvp-depth', () => {
    expect(code).not.toContain("from '@/lib/events/rsvp-depth'")
    expect((code.match(/eventRequiresApprovalOrClosed\(eventId\)/g) ?? []).length).toBe(3)
  })

  it('both promotions hand the seat to the notifier', () => {
    expect((code.match(/if \(promoted\) await notifyPromotedSeat\(promoted, eventId\)/g) ?? []).length).toBe(2)
  })
})

// A members-only gathering answers to the Circle, even from a tab opened before the removal.
describe('a circle_only event after the viewer left or was removed from the Circle', () => {
  beforeEach(() => {
    fx.sessionWrites.length = 0
    state.writeError = null
    state.stored = null
    state.existing = null
    state.circleMembership = null
    state.eventPatch = { visibility: 'circle_only', scope_type: 'circle', scope_id: 'circle-1' }
  })
  afterEach(() => { state.eventPatch = {}; state.circleMembership = null; state.existing = null })

  it.each(['going', 'maybe'] as const)('setRsvpStatus(%s) writes nothing', async (intent) => {
    const res = await setRsvpStatus(EVENT, intent)
    expect(res).toEqual({ error: 'This one is for members of its Circle.' })
    expect(fx.sessionWrites).toHaveLength(0)
  })

  it('toggleRSVP cannot take a seat, new or returning', async () => {
    await toggleRSVP(EVENT)
    state.existing = { id: 'r-1', status: 'not_going', approval_status: 'none' }
    await toggleRSVP(EVENT)
    expect(fx.sessionWrites).toHaveLength(0)
  })

  it('plus-ones cannot grow on a seat they still hold', async () => {
    state.existing = { id: 'r-1', status: 'going', plus_ones: 0 }
    await setRsvpPlusOnes(EVENT, 2)
    expect(fx.sessionWrites).toHaveLength(0)
  })

  it('withdrawing still works', async () => {
    state.existing = { id: 'r-1', status: 'going', approval_status: 'none' }
    await setRsvpStatus(EVENT, 'not_going')
    expect(fx.sessionWrites).toHaveLength(1)
  })

  it('a current member is unaffected', async () => {
    state.circleMembership = { id: 'm-1' }
    state.stored = 'going'
    await setRsvpStatus(EVENT, 'going')
    expect(fx.sessionWrites).toHaveLength(1)
  })
})

describe('the guest allowance: past it a yes joins the waitlist, and the last place is written under the lock', () => {
  it('setRsvpStatus(going): guest 101 on a full allowance is written as waitlist, with no gems', async () => {
    guests.meterOk = false
    state.stored = 'waitlist'
    const res = await setRsvpStatus(EVENT, 'going')
    await flush()
    expect(res).toEqual({ data: undefined })
    expect(fx.sessionWrites).toEqual([{ op: 'insert', payload: expect.objectContaining({ status: 'waitlist' }) }])
    expect(guests.yes).not.toHaveBeenCalled()
    expect(fx.awardGems).not.toHaveBeenCalled()
  })

  it('toggleRSVP first yes: guest 101 is written as waitlist', async () => {
    guests.meterOk = false
    state.stored = 'waitlist'
    await toggleRSVP(EVENT)
    await flush()
    expect(fx.sessionWrites[0]?.payload).toMatchObject({ status: 'waitlist' })
    expect(fx.awardGems).not.toHaveBeenCalled()
  })

  it('toggleRSVP re-join: someone who stepped back and returns past the allowance waits too', async () => {
    guests.meterOk = false
    state.existing = { id: 'rsvp-1', status: 'not_going', approval_status: 'none' }
    state.stored = 'waitlist'
    await toggleRSVP(EVENT)
    await flush()
    expect(fx.sessionWrites).toEqual([{ op: 'update', payload: { status: 'waitlist' } }])
  })

  it('no limit applies (gates not live): the plain write runs and the database function is never called', async () => {
    state.stored = 'going'
    await setRsvpStatus(EVENT, 'going')
    await toggleRSVP('event-2')
    await flush()
    expect(guests.yes).not.toHaveBeenCalled()
    expect(fx.sessionWrites.map((w) => w.op)).toEqual(['insert', 'insert'])
  })

  it('a limit applies: the yes goes through the locked function on the member session, with the limit and the approval flag', async () => {
    guests.limit = 100
    state.requiresApproval = true
    state.stored = 'going'
    const res = await setRsvpStatus(EVENT, 'going')
    await flush()
    expect(res).toEqual({ data: undefined })
    expect(guests.yes).toHaveBeenCalledTimes(1)
    expect(guests.yes.mock.calls[0]?.[1]).toEqual({ eventId: EVENT, limit: 100, pending: true })
    expect(typeof (guests.yes.mock.calls[0]?.[0] as { from?: unknown }).from).toBe('function')
    expect(fx.sessionWrites).toHaveLength(0)
  })

  it('the lock stored waitlist for the loser of the last place: no gems, the waitlist note only', async () => {
    guests.limit = 100
    guests.yes.mockResolvedValue({ status: 'waitlist' })
    state.stored = 'waitlist'
    await setRsvpStatus(EVENT, 'going')
    await flush()
    expect(fx.sessionWrites).toHaveLength(0)
    expect(fx.awardGems).not.toHaveBeenCalled()
    expect((fx.sendEmail.mock.calls[0] as unknown[])[0]).toMatchObject({ status: 'waitlist' })
  })

  it('the function is not installed: today\'s write runs instead, once', async () => {
    guests.limit = 100
    guests.yes.mockResolvedValue({ status: 'unavailable' })
    state.stored = 'going'
    await setRsvpStatus(EVENT, 'going')
    state.existing = { id: 'rsvp-1', status: 'maybe', approval_status: 'none' }
    await toggleRSVP(EVENT)
    await flush()
    expect(fx.sessionWrites.map((w) => w.op)).toEqual(['insert', 'update'])
  })

  it('the locked write is refused (a suspended member): the same refusal as before, and nothing fires', async () => {
    guests.limit = 100
    guests.yes.mockResolvedValue({ status: 'failed', error: SUSPENDED })
    const res = await setRsvpStatus(EVENT, 'going')
    await flush()
    expect(res).toEqual({ error: 'Your account is suspended, so you cannot RSVP right now.' })
    expect(fx.sessionWrites).toHaveLength(0)
    expectNoSeatSideEffects()
  })

  it('an existing maybe that says yes, and a toggled re-join, both use the locked function when a limit applies', async () => {
    guests.limit = 30
    state.existing = { id: 'rsvp-1', status: 'maybe', approval_status: 'none' }
    state.stored = 'going'
    await setRsvpStatus(EVENT, 'going')
    state.existing = { id: 'rsvp-1', status: 'not_going', approval_status: 'none' }
    await toggleRSVP(EVENT)
    await flush()
    expect(guests.yes).toHaveBeenCalledTimes(2)
    expect(fx.sessionWrites).toHaveLength(0)
  })

  it('a full room is still written as waitlist by the app, without asking the function', async () => {
    guests.limit = 100
    guests.meterOk = false
    state.stored = 'waitlist'
    await setRsvpStatus(EVENT, 'going')
    await flush()
    expect(guests.yes).not.toHaveBeenCalled()
    expect(fx.sessionWrites[0]?.payload).toMatchObject({ status: 'waitlist' })
  })
})
