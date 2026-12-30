import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { controlClock, HOUR, MINUTE, type ControlledClock } from './lib/clock'
import { expectOneWinner, raceClients, runTwice } from './lib/race'
import { createTransport } from './lib/transport'
import { newBrowser, type Browser } from './pg/next-doubles'
import { FIXTURE_ENV, openWorld, type EventFixture, type Person, type World } from './pg/world'

// THE FIRST VISIT. A fictional guest scans a printed code, reserves a place, and is let in once.
// Then the same again after a cancellation and after a role is taken away.
//
// REAL: the app's own route handler, server actions and libraries, the Supabase clients, and the
// repo's migrations (seat rules, triggers, row security, functions) on a disposable PostgreSQL.
// SIMULATED: the camera and the printed code (a request to /q/<code> and a pass token), the
// Supabase HTTP layer (pg/rest.ts), sign-in (a fixture session), the Next.js request, cache and
// after() modules, and email delivery (queued rows go to the mail sink). The first tables come
// from pg/base.sql, not from their migrations. Side effects whose tables are absent are listed in
// NOT_COVERED and checked, so a new gap fails the test instead of passing in silence.
// The guest exercise writes through the service role and real booking constraints.
// The separate booking.test.ts checks application calls, calendar and attribution.

vi.mock('next/headers', async () => (await import('./pg/next-doubles')).headersModule)
vi.mock('next/cache', async () => (await import('./pg/next-doubles')).cacheModule)
vi.mock('next/server', async (original) => ({
  ...(await original<typeof import('next/server')>()),
  after: (await import('./pg/next-doubles')).after,
}))

/** Tables and functions the path touches that this fixture leaves out. Each is a best-effort extra
 *  the app already swallows (rewards, CRM, automations, Network reach), so none decides an outcome. */
const NOT_COVERED = new Set<string>([
  'achievements', 'season_challenges', 'member_tags', 'team_members', 'automation_rules', 'contacts',
  'network_central_admins', 'rpc record_streak_tick',
])

/** Errors the app meets on this path today. Each is a finding for its owner, not something to fix here. */
const FINDINGS: RegExp[] = []

const ready = Boolean(process.env.PGFIX_DIR)
if (!ready) {
  console.warn('BLOCKED: the first-visit journey did not run. Set PGFIX_DIR to the directory that holds pgfix.py.')
  describe('first visit on real Postgres', () => {
    it.todo('BLOCKED: set PGFIX_DIR to the directory that holds pgfix.py')
  })
}

describe.runIf(ready)('first visit on real Postgres', () => {
  let w: World
  let app: Awaited<ReturnType<typeof loadApp>>
  let owner: Person
  /** Space staff who hold Events: an active editor of a Space that sets Events at editor. The door
   *  admits the host, an accepted cohost, and staff like this one (lib/events/door-access.ts). The
   *  editor role alone opens nothing: see 'stops an editor who does not hold Events'. */
  let editor: Person
  let outsider: Person
  let spaceId: string
  let clock: ControlledClock | undefined

  async function loadApp() {
    return {
      ...(await import('@/app/q/[slug]/route')),
      ...(await import('@/app/(main)/events/guest-rsvp-actions')),
      ...(await import('@/app/(main)/scan/door/[slug]/actions')),
      ...(await import('@/app/(main)/events/[slug]/seat/[token]/seat-actions')),
      cancelEvent: (await import('@/app/(main)/events/actions')).cancelEvent,
      signTicketPass: (await import('@/lib/events/ticket-pass')).signTicketPass,
      recordLoyaltyVisit: (await import('@/lib/loyalty/visit')).recordLoyaltyVisit,
    }
  }

  beforeAll(async () => {
    for (const [name, value] of Object.entries(FIXTURE_ENV)) vi.stubEnv(name, value)
    w = await openWorld()
    await w.db.sql('create table season_challenges (id uuid primary key, name text, criteria jsonb, valid_from timestamptz, valid_until timestamptz)')
    await w.db.migration('qr_campaign_challenges')
    await w.db.sql('grant select on season_challenges, challenge_qr_codes to service_role')
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => w.network.fetch(input, init))
    app = await loadApp()
    owner = await w.person('owner')
    editor = await w.person('editor')
    outsider = await w.person('outsider')
    spaceId = await w.space('sample-studio', owner)
    await w.join(spaceId, editor, 'editor')
    // The Space says who holds Events. Written out, so the scans below do not lean on a code default.
    await setEventsLevel('editor')
    await w.join(await w.space('sample-studio-west', outsider), outsider, 'admin')
  }, 120_000)

  afterEach(async () => {
    await w.settle()
    clock?.restore()
    clock = undefined
    w.rest.before = null
    w.network.fetch = w.rest.fetch
  })
  afterAll(async () => {
    await w?.close()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  // ── Steps ──
  /** The role a member of Sample Studio needs to hold Events (spaces.feature_roles). */
  const setEventsLevel = (role: 'editor' | 'moderator' | 'admin') =>
    w.db.sql(`update spaces set feature_roles = '${JSON.stringify({ events: role })}'::jsonb where id = '${spaceId}'`)
  let made = 0
  const openEvent = (opts: { capacity?: number; startsIn?: number } = {}) =>
    w.event(`sample-evening-${++made}`, owner, { spaceId, startsAt: new Date(Date.now() + (opts.startsIn ?? HOUR)), capacity: opts.capacity })
  const scanPrintedCode = async (who: Person | Browser, code: string) => {
    const { headers } = 'browser' in who ? who.browser : who
    const reply = await w.as(who, () => app.GET(new NextRequest(`https://app.example.test/q/${code}`, { headers }), { params: Promise.resolve({ slug: code }) }))
    const to = new URL(reply.headers.get('location')!)
    if (to.pathname.startsWith('/scan/confirm/')) {
      expect(to.pathname).toBe('/scan/confirm/' + encodeURIComponent(code))
      const { confirmScan } = await import('@/app/(main)/scan/confirm/[slug]/actions')
      const next = await w.as(who, () => confirmScan(code, null))
      to.href = new URL(next.to, to.origin).href
    }
    return { path: to.pathname, door: to.searchParams.get('door'), cookies: reply.headers.getSetCookie().join('\n') }
  }
  const reserve = (event: EventFixture, email: string) =>
    w.as(newBrowser(), () => app.submitGuestRsvp({ eventId: event.id, email, name: 'Sample Guest' }))
  const passFor = async (event: EventFixture, email: string) =>
    app.signTicketPass('rsvp', (await w.db.one(`select id from event_rsvps where event_id = '${event.id}' and guest_email = '${email}'`))!)!
  const scanPass = (who: Person, event: EventFixture, pass: string) => w.as(who, () => app.scanTicketAtDoor(event.id, event.slug, pass))
  const verdict = (r: Awaited<ReturnType<typeof scanPass>>) => (r.ok ? r.verdict.kind : r.error)

  /** What the database holds for an event: the only thing the outcome assertions trust. */
  const outcome = async (event: EventFixture) => {
    const [row] = await w.db.sql(`select
      (select count(*) from event_rsvps where event_id = '${event.id}'),
      (select count(*) from event_rsvps where event_id = '${event.id}' and status = 'going'),
      (select count(*) from event_rsvps where event_id = '${event.id}' and attended_at is not null),
      (select count(*) from engagement_events where idempotency_key like 'event_checkin:${event.id}:%')`)
    const [seats, going, admitted, checkIns] = row!.map(Number)
    return { seats, going, admitted, checkIns }
  }
  /** Hold both clients just before the write that decides a race. */
  const holdAt = (writes: string[], meet: () => Promise<void>) => {
    w.rest.before = async (method, name) => { if (writes.includes(`${method} ${name}`)) await meet() }
  }
  const ADMIT = ['PATCH event_rsvps', 'POST door_admit_seat']

  // ── Guest ──
  it('takes a guest from the printed code to one admission', async () => {
    const event = await openEvent()
    const code = await w.eventCode(event, owner)

    // The guest accepted the cookie notice first. Only then does a scan carry its source; the scan
    // without that opt-in is covered in app/q/[slug]/route.test.ts.
    const guest = newBrowser()
    guest.headers.set('cookie', 'fq_consent=granted')
    const landed = await scanPrintedCode(guest, code)
    expect(landed).toMatchObject({ path: `/events/${event.slug}`, door: 'guest' })
    expect(landed.cookies).toContain('fq_src=qr_scan')
    expect(landed.cookies).toContain('fq_attr=')
    await w.settle()
    expect(await outcome(event)).toEqual({ seats: 0, going: 0, admitted: 0, checkIns: 0 })
    expect(await w.db.one(`select count(*) from qr_scans s join qr_codes c on c.id = s.qr_code_id where c.slug = '${code}'`)).toBe('1')

    const [first, again] = await runTwice(() => reserve(event, 'guest.one@example.test'))
    expect(first).toEqual({ ok: true, value: { ok: true } })
    expect(again).toEqual(first)
    expect(await outcome(event)).toEqual({ seats: 1, going: 1, admitted: 0, checkIns: 0 })
    await w.settle()
    expect(w.mail.to('guest.one@example.test').length).toBeGreaterThanOrEqual(1)

    const pass = await passFor(event, 'guest.one@example.test')
    const scans = await runTwice(() => scanPass(editor, event, pass))
    expect(scans.map((s) => s.ok && verdict(s.value))).toEqual(['checked_in', 'already_in'])
    expect(await outcome(event)).toEqual({ seats: 1, going: 1, admitted: 1, checkIns: 0 })
  })

  it('gives one seat when a guest submits from two tabs at once', async () => {
    const event = await openEvent()
    const results = await raceClients(['tab one', 'tab two'], (_tab, meet) => {
      holdAt(['POST capture_guest_rsvp'], meet)
      return reserve(event, 'guest.tabs@example.test')
    })
    expect(results.every((r) => r.ok && r.value.ok)).toBe(true)
    expect((await outcome(event)).seats).toBe(1)
  })

  it('lets one of two doors admit a pass scanned at the same moment', async () => {
    const event = await openEvent()
    await reserve(event, 'guest.race@example.test')
    const pass = await passFor(event, 'guest.race@example.test')
    const results = await raceClients([owner, editor], (who, meet) => {
      holdAt(ADMIT, meet)
      return scanPass(who, event, pass)
    })
    expectOneWinner(results, (r) => verdict(r) === 'checked_in')
    expect(results.map((r) => r.ok && verdict(r.value)).sort()).toEqual(['already_in', 'checked_in'])
    expect((await outcome(event)).admitted).toBe(1)
  })

  it('admits once when the door loses the reply and scans again', async () => {
    const event = await openEvent()
    await reserve(event, 'guest.lost@example.test')
    const pass = await passFor(event, 'guest.lost@example.test')
    const wire = createTransport(w.rest.fetch)
    w.network.fetch = wire.fetch
    w.rest.before = async (method, name) => {
      if (ADMIT.includes(`${method} ${name}`)) {
        w.rest.before = null
        lost = true
      }
    }
    let lost = false
    w.network.fetch = async (input, init) => {
      const reply = await wire.fetch(input, init)
      if (!lost) return reply
      lost = false
      throw new TypeError('fetch failed (reply lost)')
    }
    await scanPass(editor, event, pass)
    w.network.fetch = w.rest.fetch
    expect(verdict(await scanPass(editor, event, pass))).toBe('already_in')
    expect((await outcome(event)).admitted).toBe(1)
  })

  it('gives the last place to one guest and never admits the waitlist', async () => {
    const event = await openEvent({ capacity: 1 })
    const emails = ['guest.a@example.test', 'guest.b@example.test']
    await raceClients(emails, (email, meet) => {
      holdAt(['POST capture_guest_rsvp'], meet)
      return reserve(event, email)
    })
    expect(await outcome(event)).toMatchObject({ seats: 2, going: 1 })
    const waiting = (await w.db.one(`select guest_email from event_rsvps where event_id = '${event.id}' and status = 'waitlist'`))!
    expect(verdict(await scanPass(editor, event, await passFor(event, waiting)))).toBe('waitlist')
    expect((await outcome(event)).admitted).toBe(0)
  })

  it('never admits a request the host has not approved', async () => {
    const event = await openEvent()
    await w.db.sql(`update events set rsvp_requires_approval = true where id = '${event.id}'`)
    await reserve(event, 'guest.request@example.test')
    expect(verdict(await scanPass(editor, event, await passFor(event, 'guest.request@example.test')))).toBe('pending')
    expect((await outcome(event)).admitted).toBe(0)
  })

  // ── Member ──
  it('gives a member one seat, one check-in and one reward however often they scan', async () => {
    clock = controlClock()
    const event = await openEvent()
    const code = await w.eventCode(event, owner)
    const member = await w.person('member')

    expect((await scanPrintedCode(member, code)).door).toBe('window_closed')
    expect(await outcome(event)).toEqual({ seats: 1, going: 1, admitted: 0, checkIns: 0 })

    clock.advance(HOUR + 5 * MINUTE)
    await raceClients([member, member], (who, meet) => {
      holdAt(['POST engagement_events'], meet)
      return scanPrintedCode(who, code)
    })
    await scanPrintedCode(member, code)
    await w.settle()
    expect(await outcome(event)).toEqual({ seats: 1, going: 1, admitted: 0, checkIns: 1 })
    expect(await w.db.one(`select count(*) from zap_transactions where profile_id = '${member.id}' and action_type = 'event_attend'`)).toBe('1')
  })

  it('stamps the loyalty card once a day', async () => {
    await w.db.sql(`insert into space_loyalty_programs (space_id, status, reward_title, welcome_stamps, surprise_odds)
      values ('${spaceId}', 'on', 'Sample reward', 0, 0)`)
    const visitor = await w.person('visitor')
    const visit = (day: string) => app.recordLoyaltyVisit(spaceId, visitor.id, day)
    await raceClients([1, 2], (_n, meet) => {
      holdAt(['POST loyalty_record_visit'], meet)
      return visit('2027-03-01')
    })
    const stamps = () => w.db.one(`select count(*) from loyalty_stamps where profile_id = '${visitor.id}'`)
    expect(await stamps()).toBe('1')
    await visit('2027-03-02')
    expect(await stamps()).toBe('2')
  })

  // ── After a cancellation ──
  it('refuses a released seat and gives the freed place to the next guest, once', async () => {
    const event = await openEvent({ capacity: 1 })
    const email = 'guest.leaves@example.test'
    await reserve(event, email)
    await w.settle()
    const pass = await passFor(event, email)
    const seatLink = /\/seat\/([0-9a-f-]{36})/.exec(w.mail.to(email)[0]!.html!)![1]!
    expect(await w.as(newBrowser(), () => app.releaseGuestSeat({ token: seatLink, slug: event.slug }))).toMatchObject({ ok: true })
    expect(verdict(await scanPass(editor, event, pass))).toBe('not_valid')

    await reserve(event, 'guest.next@example.test')
    const next = await passFor(event, 'guest.next@example.test')
    expect([verdict(await scanPass(editor, event, next)), verdict(await scanPass(editor, event, next))]).toEqual(['checked_in', 'already_in'])
    expect(verdict(await scanPass(editor, event, pass))).toBe('not_valid')
    expect(await outcome(event)).toEqual({ seats: 2, going: 1, admitted: 1, checkIns: 0 })
  })

  it('admits nobody and takes no seat once the event is cancelled', async () => {
    const event = await openEvent()
    const code = await w.eventCode(event, owner)
    await reserve(event, 'guest.cancelled@example.test')
    const pass = await passFor(event, 'guest.cancelled@example.test')
    const [first, again] = await runTwice(() => w.as(owner, () => app.cancelEvent(event.id)))
    expect([first, again]).toEqual([{ ok: true, value: {} }, { ok: true, value: {} }])

    expect(verdict(await scanPass(editor, event, pass))).toBe('cancelled')
    await reserve(event, 'guest.late@example.test')
    expect((await scanPrintedCode(await w.person('latecomer'), code)).door).not.toBeNull()
    expect(await outcome(event)).toMatchObject({ seats: 1, admitted: 0, checkIns: 0 })
    await w.settle()
    const notices = w.mail.to('guest.cancelled@example.test').filter((m) => /cancel/i.test(m.subject))
    expect(notices).toHaveLength(1)
  })

  // ── After a role is taken away ──
  it('stops a revoked editor who held Events at the door and lets the owner finish, with one outcome', async () => {
    const event = await openEvent()
    await reserve(event, 'guest.revoked@example.test')
    const pass = await passFor(event, 'guest.revoked@example.test')
    const temp = await w.person('temp')
    await w.join(spaceId, temp, 'editor')
    const other = await openEvent()
    await reserve(other, 'guest.before@example.test')
    expect(verdict(await scanPass(temp, other, await passFor(other, 'guest.before@example.test')))).toBe('checked_in')

    await w.db.sql(`update space_members set status = 'suspended' where profile_id = '${temp.id}'`)
    expect(verdict(await scanPass(temp, event, pass))).toBe('forbidden')
    expect(await w.as(temp, () => app.cancelEvent(event.id))).toHaveProperty('error')
    expect((await outcome(event)).admitted).toBe(0)

    expect(verdict(await scanPass(owner, event, pass))).toBe('checked_in')
    expect(verdict(await scanPass(temp, event, pass))).toBe('forbidden')
    expect(await outcome(event)).toMatchObject({ seats: 1, admitted: 1 })
  })

  // ── The editor role is not the key: holding Events is ──
  it('stops an editor who does not hold Events, and lets them in again when the Space gives it back', async () => {
    const event = await openEvent()
    await reserve(event, 'guest.events.level@example.test')
    const pass = await passFor(event, 'guest.events.level@example.test')
    try {
      // The Space raises Events above editor. The editor is still an active editor of the Space.
      await setEventsLevel('admin')
      expect(await w.db.one(`select role || ' ' || status from space_members where profile_id = '${editor.id}'`)).toBe('editor active')
      expect(verdict(await scanPass(editor, event, pass))).toBe('forbidden')
      expect(await outcome(event)).toMatchObject({ seats: 1, admitted: 0 })
      // A seat at the level the Space asks for does open the door, and so does the owner.
      const lead = await w.person('events-lead')
      await w.join(spaceId, lead, 'admin')
      expect(verdict(await scanPass(lead, event, pass))).toBe('checked_in')
      expect(verdict(await scanPass(owner, event, pass))).toBe('already_in')
      expect(verdict(await scanPass(editor, event, pass))).toBe('forbidden')
    } finally {
      await setEventsLevel('editor')
    }
    expect(verdict(await scanPass(editor, event, pass))).toBe('already_in')
    expect(await outcome(event)).toMatchObject({ seats: 1, admitted: 1 })
  })

  it("refuses another Space's admin and a pass for another event", async () => {
    const [event, other] = [await openEvent(), await openEvent()]
    await reserve(event, 'guest.elsewhere@example.test')
    const pass = await passFor(event, 'guest.elsewhere@example.test')
    expect(verdict(await scanPass(outsider, event, pass))).toBe('forbidden')
    expect(verdict(await scanPass(editor, other, pass))).toBe('other_event')
    expect((await outcome(event)).admitted).toBe(0)
  })

  // ── Once findings, now fixed and held as ordinary assertions ──
  it('lets an accepted cohost scan passes at the door, and not a pending one', async () => {
    const event = await openEvent()
    const cohost = await w.person('cohost')
    const invited = await w.person('invited')
    await w.db.sql(`insert into event_cohosts (event_id, profile_id, status) values
      ('${event.id}', '${cohost.id}', 'accepted'), ('${event.id}', '${invited.id}', 'invited')`)
    await reserve(event, 'guest.cohost@example.test')
    const pass = await passFor(event, 'guest.cohost@example.test')
    expect(verdict(await scanPass(invited, event, pass))).toBe('forbidden')
    expect((await outcome(event)).admitted).toBe(0)
    expect(verdict(await scanPass(cohost, event, pass))).toBe('checked_in')

    // Cohosting one event opens no other door, and it ends with the row.
    const other = await openEvent()
    await reserve(other, 'guest.cohost.other@example.test')
    expect(verdict(await scanPass(cohost, other, await passFor(other, 'guest.cohost.other@example.test')))).toBe('forbidden')
    await w.db.sql(`delete from event_cohosts where event_id = '${event.id}' and profile_id = '${cohost.id}'`)
    expect(verdict(await scanPass(cohost, event, pass))).toBe('forbidden')
    expect(await outcome(event)).toMatchObject({ admitted: 1 })
  })

  it('sends one receipt when the guest form is tapped twice', async () => {
    const event = await openEvent()
    await runTwice(() => reserve(event, 'guest.double@example.test'))
    await w.settle()
    expect(w.mail.to('guest.double@example.test')).toHaveLength(1)
  })

  it('lets a guest who gave a place back reserve again with the same address', async () => {
    const event = await openEvent()
    const email = 'guest.again@example.test'
    await reserve(event, email)
    await w.settle()
    const seatLink = /\/seat\/([0-9a-f-]{36})/.exec(w.mail.to(email)[0]!.html!)![1]!
    await w.as(newBrowser(), () => app.releaseGuestSeat({ token: seatLink, slug: event.slug }))
    // The form answers "check your email" again, but capture_guest_rsvp keeps the released row as is
    // and the receipt sender sends nothing for it, so the guest is told they are in and is not.
    expect(await reserve(event, email)).toEqual({ ok: true })
    expect((await outcome(event)).going).toBe(1)
  })

  // ── Follow-up ──
  it('links one follow-up after the guest proves ownership of a scanned seat', async () => {
    const event = await openEvent()
    // The organizer explicitly hosts this occurrence. Tenancy alone is insufficient.
    await w.db.sql(`update events set host_space_id = '${spaceId}' where id = '${event.id}'`)
    const handle = 'returning-guest'
    const email = handle + '@example.test'
    const landing = await scanPrintedCode(newBrowser(), await w.eventCode(event, owner))
    expect(landing.path).toBe(`/events/${event.slug}`)
    expect(await reserve(event, email)).toEqual({ ok: true })
    await w.settle()
    expect(w.mail.to(email)).toHaveLength(1)
    const pass = await passFor(event, email)
    expect(verdict(await scanPass(editor, event, pass))).toBe('checked_in')
    expect(verdict(await scanPass(editor, event, pass))).toBe('already_in')
    for (const role of ['anon', 'authenticated'] as const) {
      for (const fn of ['claim_guest_receipt(uuid)', 'reset_event_reminders_on_move()', 'stamp_event_rsvp_waitlisted_at()']) {
        expect(await w.db.one(`select has_function_privilege('${role}', 'public.${fn}', 'execute')`)).toBe('f')
      }
    }
    const guest = await w.person(handle)
    const claim = (sub: string) => w.db.request('authenticated', sub,
      `select public.claim_guest_rsvps('${guest.id}')`)
    const choices = () => w.db.request('service_role', null,
      `select event_id from booking_visit_choices('${spaceId}', '${guest.id}')`)
    await claim(guest.authId)
    expect(await choices()).toEqual([])
    await w.db.sql(`update auth.users set email_confirmed_at = now() where id = '${guest.authId}'`)
    await claim(outsider.authId)
    expect(await choices()).toEqual([])
    await claim(guest.authId)
    await claim(guest.authId)
    expect(await choices()).toEqual([[event.id]])
    const count = () => w.db.one(`select count(*) from space_bookings where visit_event_id = '${event.id}'`)
    expect(await count()).toBe('0')
    const confirm = (days: number) => w.db.request('service_role', null,
      `insert into space_bookings (space_id,member_profile_id,visit_event_id,starts_at,ends_at,status)
        values ('${spaceId}','${guest.id}','${event.id}', now()+interval '${days} days',
          now()+interval '${days} days 30 minutes','confirmed') returning visit_event_id`)
    const results = await Promise.allSettled([confirm(1), confirm(2)])
    expect(results.filter(r => r.status === 'fulfilled')).toEqual([{ status: 'fulfilled', value: [[event.id]] }])
    expect(results.find(r => r.status === 'rejected')).toMatchObject({ reason: { code: '23P01' } })
    expect(await count()).toBe('1')
    expect(await choices()).toEqual([])

    // Reconciliation. The host takes the admission back at the door (Path B's log), and the follow-up
    // loses its link to that visit (Path A's trigger). The appointment itself stays confirmed.
    const rsvp = (await w.db.one(`select id from event_rsvps where event_id = '${event.id}' and profile_id = '${guest.id}'`))!
    const log = () => w.db.sql(`select l.id::text, l.type from event_admission_log l where l.seat_kind = 'rsvp' and l.seat_id = '${rsvp}' order by l.id`)
    const booking = async () =>
      (await w.db.sql(`select status, visit_event_id from space_bookings where member_profile_id = '${guest.id}' and space_id = '${spaceId}'`))[0]
    const detached = () => w.db.sql(`select event_id::text, source from booking_visit_reversals where event_id = '${event.id}'`)
    expect((await log()).map((r) => r[1])).toEqual(['admitted'])
    expect(await detached()).toEqual([])
    await w.db.sql(`update event_rsvps set attended_at = null, attended_by = null where id = '${rsvp}'`)
    expect((await log()).map((r) => r[1])).toEqual(['admitted', 'admission_reversed'])
    expect(await booking()).toEqual(['confirmed', null])
    expect(await detached()).toEqual([[event.id, 'event_rsvps']])
    expect(await count()).toBe('0')

    // Readmission is a new delivery with its own later id. It does not quietly re-link the old
    // appointment: the guest is offered the visit again and has to choose.
    expect(verdict(await scanPass(editor, event, pass))).toBe('checked_in')
    const rows = await log()
    expect(rows.map((r) => r[1])).toEqual(['admitted', 'admission_reversed', 'admitted'])
    expect(BigInt(rows[2]![0]!)).toBeGreaterThan(BigInt(rows[1]![0]!))
    expect(new Set(rows.map((r) => r[0])).size).toBe(3)
    expect(await booking()).toEqual(['confirmed', null])
    expect(await count()).toBe('0')
    expect(await detached()).toHaveLength(1)
  })

  it('kept to the fixture: no automatic booking request, no outside request, and no unlisted gap', async () => {
    await w.settle()
    expect({
      bookingRequests: w.rest.log.filter((l) => /book/.test(l)),
      refused: w.rest.refused,
      unsupported: w.rest.unsupported,
      errors: w.rest.errors.filter((e) => !FINDINGS.some((f) => f.test(e))),
      unlisted: [...w.rest.missing].filter((m) => !NOT_COVERED.has(m.split(':')[0]!)),
    }).toEqual({ bookingRequests: [], refused: [], unsupported: [], errors: [], unlisted: [] })
  })
})
