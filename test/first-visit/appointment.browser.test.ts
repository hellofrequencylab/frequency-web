import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { it, expect, vi } from 'vitest'
import { FIRST_TOUCH_COOKIE } from '@/lib/attribution/first-touch'
import { CONSENT_COOKIE } from '@/lib/consent/cookie-consent'
import { NextRequest } from 'next/server'
import type { Page } from '@playwright/test'
import { FIXTURE_ENV, openWorld, type Person } from './pg/world'
import { newBrowser } from './pg/next-doubles'

// Optional local acceptance runner. Real guest and booking components and server actions.
// Isolated browser contexts use fixture sessions. Route interception keeps all traffic in process.
vi.mock('next/headers', async () => (await import('./pg/next-doubles')).headersModule)
vi.mock('next/cache', async () => (await import('./pg/next-doubles')).cacheModule)
vi.mock('next/server', async (original) => ({
  ...(await original<typeof import('next/server')>()),
  after: (await import('./pg/next-doubles')).after,
}))
const sink = vi.hoisted(() => ({ confirmed: vi.fn(), cancelled: vi.fn(), activity: vi.fn() }))
vi.mock('@/lib/spaces/booking-notify', () => ({
  notifyBookingConfirmed: sink.confirmed,
  notifyBookingCancelled: sink.cancelled,
  scheduleBookingReminder: vi.fn(),
  scheduleBookingFollowUp: vi.fn(),
}))
vi.mock('@/lib/spaces/booking-meeting', () => ({ ensureBookingMeeting: vi.fn(), releaseBookingMeeting: vi.fn() }))
vi.mock('@/lib/cron/calendar-sync', () => ({ syncSpaceCalendarNow: vi.fn() }))
vi.mock('@/lib/crm/creator-deal', () => ({ onCreatorCallBooked: vi.fn() }))
vi.mock('@/lib/spaces/drip-enroll', () => ({ stopDripEnrollments: vi.fn() }))
vi.mock('@/lib/crm/interactions', async (orig) => ({
  ...(await orig<typeof import('@/lib/crm/interactions')>()),
  recordSpaceMemberActivity: sink.activity,
}))
vi.mock('@/lib/spaces/counted-meters', () => ({ checkSpaceBookingMeter: async () => ({ ok: true }) }))

const assets = process.env.APPOINTMENT_UI
it.runIf(Boolean(assets && process.env.PGFIX_DIR))(
  'keeps admission, appointment and cancellation private across browser sessions',
  async () => {
    const { chromium } = createRequire(import.meta.url)('@playwright/test') as typeof import('@playwright/test')
    const browser = await chromium.launch({ executablePath: process.env.LOCAL_CHROMIUM, headless: true })
    const w = await openWorld().catch(async (err) => {
      await browser.close()
      throw err
    })
    const errors: string[] = []
    try {
      for (const [k, v] of Object.entries(FIXTURE_ENV)) vi.stubEnv(k, v)
      vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => w.network.fetch(input, init))
      const { submitGuestRsvp } = await import('@/app/(main)/events/guest-rsvp-actions')
      const { scanTicketAtDoor } = await import('@/app/(main)/scan/door/[slug]/actions')
      const { signTicketPass } = await import('@/lib/events/ticket-pass')
      const { GET } = await import('@/app/q/[slug]/route')
      const { createBooking, listOpenSlotsForService, cancelBooking } = await import('@/lib/spaces/booking-actions')
      const { myBookingVisits } = await import('@/lib/spaces/booking-visits')
      const { listMyBookings } = await import('@/lib/spaces/booking')
      const { listCalendarBookings } = await import('@/lib/calendar/bookings-store')
      const { getMyProfileId } = await import('@/lib/auth')
      const owner = await w.person('operator')
      const other = await w.person('visitor-west')
      const staff = await w.person('studio-editor')
      const member = await w.person('visitor-east')
      const space = await w.space('demo-studio', owner)
      const west = await w.space('studio-west', other)
      await w.join(space, staff, 'editor')
      const event = await w.event('sample-night', owner, { spaceId: space, startsAt: new Date(Date.now() + 3600000) })
      const code = await w.eventCode(event, owner)
      await w.db.sql(readFileSync('test/first-visit/pg/appointment-browser.sql', 'utf8'))
      await w.db.sql(`update events set host_space_id='${space}' where id='${event.id}';
      update qr_codes set space_id='${space}' where slug='${code}';
      insert into space_availability(space_id,weekday,start_minute,end_minute,slot_minutes,timezone)
      select '${space}',day,960,1080,30,'UTC' from generate_series(0,6) day`)
      let pass = ''
      let bookingId = ''
      const origin = 'http://127.0.0.1:19284'
      const blocked: string[] = []
      async function session(who: Person | null, width: number) {
        const context = await browser.newContext({
          viewport: { width, height: 900 },
          timezoneId: 'America/Los_Angeles',
          serviceWorkers: 'block',
        })
        const anonymous = newBrowser()
        let user = who
        const act = <T>(fn: () => Promise<T>) => w.as(user ?? anonymous, fn)
        let view = 'staff'
        let slotIndex = 0
        await context.route('**/*', async (route) => {
          const url = new URL(route.request().url())
          if (url.origin !== origin) {
            blocked.push(url.origin)
            return route.abort()
          }
          if (url.pathname === '/q/' + code) {
            // This guest accepted the cookie notice before scanning. A scan carries a source only with
            // that opt-in; the scan without it is covered in app/q/[slug]/route.test.ts.
            const consented = new Headers(anonymous.headers)
            consented.set('cookie', 'fq_consent=granted')
            const response = await act(() =>
              GET(new NextRequest('https://app.example.test/q/' + code, { headers: consented }), {
                params: Promise.resolve({ slug: code }),
              }),
            )
            const location = new URL(response.headers.get('location')!)
            expect(location.pathname).toBe('/events/' + event.slug)
            const source = response.cookies.get(FIRST_TOUCH_COOKIE)?.value
            expect(source).toBeTruthy()
            anonymous.cookies.set(FIRST_TOUCH_COOKIE, source!)
            view = 'guest'
            // Serve the resolved guest form inline. Browser interception does not cover redirect hops.
          }
          const key = url.pathname.slice(1)
          if (['local.css', 'local.js'].includes(key)) return route.fulfill({ path: path.join(assets!, key) })
          if (/\.(woff2?|png|ico|svg)$/.test(key)) return route.fulfill({ status: 204 })
          const props =
            view === 'book'
              ? await act(async () => {
                  const slots = await listOpenSlotsForService(space, null)
                  const visits = await myBookingVisits(space)
                  return {
                    spaceId: space,
                    spaceTimezone: 'UTC',
                    slots,
                    visits,
                    initialStartsAt: slots[slotIndex]?.startsAt,
                  }
                })
              : { eventId: event.id, slug: event.slug }
          const html = readFileSync(path.join(assets!, 'index.html'), 'utf8')
            .replaceAll('./local', '/local')
            .replace(
              '<script src=',
              '<script>window.input=' +
                JSON.stringify({ view, props }).replaceAll('<', '\\u003c') +
                '</script><script src=',
            )
          return route.fulfill({ contentType: 'text/html', body: html })
        })
        await context.exposeFunction('action', async (key: string, args: unknown) =>
          act(async (): Promise<unknown> => {
            switch (key) {
              case 'reserve':
                return submitGuestRsvp(args as Parameters<typeof submitGuestRsvp>[0])
              case 'scan': {
                const result = await scanTicketAtDoor(event.id, event.slug, pass)
                return result.ok ? result.verdict.kind : result.error
              }
              case 'claim': {
                const id = await getMyProfileId()
                if (!id || !user || id !== user.id) throw Error('Missing local session')
                await w.db.request('authenticated', user.authId, `select public.claim_guest_rsvps('${id}')`)
                return (await myBookingVisits(space)).length
              }
              case 'place':
                return createBooking(...(args as Parameters<typeof createBooking>))
              case 'slots':
                return listOpenSlotsForService(...(args as Parameters<typeof listOpenSlotsForService>))
              case 'calendar':
                return (await listCalendarBookings(space)).bookings
              case 'mine':
                return listMyBookings(space)
              case 'cancel':
                return cancelBooking(bookingId)
              default:
                throw Error('Unknown operation')
            }
          }),
        )
        const page = await context.newPage()
        page.setDefaultTimeout(6500)
        page.on('pageerror', (e) => errors.push(e.message))
        async function show(mode: string, p = page, index = 0) {
          view = mode
          slotIndex = index
          await p.goto(origin + '/' + mode)
        }
        return {
          page,
          act,
          show,
          signIn: (person: Person) => {
            for (const [name, value] of anonymous.cookies) person.browser.cookies.set(name, value)
            person.browser.cookies.set(CONSENT_COOKIE, 'granted')
            user = person
          },
          second: () => context.newPage(),
        }
      }
      async function click(p: Page, key: string) {
        const output = p.locator('output')
        const prior = await output.innerText()
        await p.locator('#' + key).click()
        await p.waitForFunction((prev) => {
          const v = document.querySelector('output')?.textContent
          return v && v !== prev
        }, prior)
        return JSON.parse(await output.innerText()).value
      }
      const guest = await session(null, 390)
      const operator = await session(owner, 1440)
      const editor = await session(staff, 1280)
      const unrelated = await session(other, 390)
      await Promise.all([operator.show('staff'), editor.show('staff'), unrelated.show('staff')])
      await guest.page.goto(origin + '/q/' + code)
      await guest.page.getByLabel('Email', { exact: true }).fill(member.email)
      await guest.page.getByRole('button', { name: "I'm coming" }).click()
      await guest.page.getByText('Check your email', { exact: true }).waitFor()
      await w.settle()
      expect(w.mail.to(member.email)).toHaveLength(1)
      expect(
        await w.db.one(`select count(*) from qr_scans s join qr_codes c on s.qr_code_id=c.id where c.slug='${code}'`),
      ).toBe('1')
      pass = signTicketPass('rsvp', (await w.db.one(`select id from event_rsvps where event_id='${event.id}'`))!)!
      expect(await click(unrelated.page, 'scan')).toBe('forbidden')
      expect(await click(editor.page, 'scan')).toBe('checked_in')
      expect(await click(editor.page, 'scan')).toBe('already_in')
      console.log('PASS browser QR, guest form, one local receipt, wrong-Space denial, authorized scan and replay')
      guest.signIn(member)
      await guest.show('staff')
      expect(await click(guest.page, 'claim')).toBe(0)
      await w.db.sql(`update auth.users set email_confirmed_at=now() where id='${member.authId}'`)
      expect(await click(guest.page, 'claim')).toBe(1)
      expect(await click(guest.page, 'claim')).toBe(1)
      expect(await guest.act(() => myBookingVisits(west))).toEqual([])
      expect(await unrelated.act(() => myBookingVisits(space))).toEqual([])
      console.log('PASS verified account claim, retry and cross-Space isolation')
      const second = await guest.second()
      await guest.show('book')
      await guest.show('book', second, 1)
      const tabs = [guest.page, second]
      for (const page of tabs) {
        page.setDefaultTimeout(6500)
        const choice = page.locator('[data-booking-visit]')
        await choice.selectOption({ value: event.id })
        await page.locator('textarea').fill('Private visit note')
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      }
      await guest.page.screenshot({ path: path.join(assets!, 'linked-visit.png'), fullPage: true })
      await Promise.all(tabs.map((p) => p.getByRole('button', { name: 'Confirm booking' }).click()))
      await Promise.all(
        tabs.map((p) =>
          p
            .getByText(/You are booked\.|already booked or held/)
            .first()
            .waitFor(),
        ),
      )
      expect(
        (await Promise.all(tabs.map((p) => p.locator('body').innerText()))).filter((text) =>
          text.includes('You are booked.'),
        ),
      ).toHaveLength(1)
      const saved = await w.db.sql(
        `select id, member_profile_id,note from space_bookings where visit_event_id='${event.id}' and status='confirmed'`,
      )
      expect(saved).toEqual([[expect.any(String), member.id, 'Private visit note']])
      bookingId = saved[0]![0]!
      expect(sink.confirmed).toHaveBeenCalledTimes(1)
      expect(sink.activity.mock.calls.filter(([a]) => a.idempotencyKey === 'booking:' + bookingId)).toHaveLength(1)
      expect(
        sink.activity.mock.calls.find(([a]) => a.idempotencyKey === 'booking:' + bookingId)?.[0].metadata.referral,
      ).toMatchObject({ code, landing: '/q/' + code, utm: { source: 'qr_scan' } })
      console.log(
        'PASS consented event source, two different times, one confirmed booking, one confirmation and one timeline call',
      )
      await guest.show('staff')
      expect(await click(guest.page, 'mine')).toHaveLength(1)
      expect(await click(unrelated.page, 'mine')).toEqual([])
      expect(await click(unrelated.page, 'calendar')).toEqual([])
      expect(await click(unrelated.page, 'cancel')).toHaveProperty('error')
      expect(await click(operator.page, 'calendar')).toHaveLength(1)
      expect(await click(editor.page, 'calendar')).toHaveLength(1)
      await w.db.sql(`delete from space_members where space_id='${space}' and profile_id='${staff.id}'`)
      expect(await click(editor.page, 'calendar')).toEqual([])
      expect(await click(editor.page, 'scan')).toBe('forbidden')
      console.log('PASS owner and editor Calendar, unrelated account denial, revoked editor denied without reload')
      expect(await click(guest.page, 'cancel')).not.toHaveProperty('error')
      expect(await click(guest.page, 'cancel')).not.toHaveProperty('error')
      expect(sink.cancelled).toHaveBeenCalledTimes(1)
      expect(await click(operator.page, 'calendar')).toEqual([])
      expect(await guest.act(() => myBookingVisits(space))).toHaveLength(1)
      expect(await w.db.one("select count(*) from space_bookings where status='cancelled'")).toBe('1')
      expect(errors).toEqual([])
      expect(blocked).toEqual([])
      expect(w.rest.refused).toEqual([])
      expect([...w.rest.missing].filter((m) => /booking|availability|calendar|network_central_admins/.test(m))).toEqual(
        [],
      )
      expect(w.rest.errors.filter((m) => !m.includes('space_bookings_one_follow_up'))).toEqual([])
      expect(w.rest.unsupported).toEqual([])
      await guest.show('book')
      await guest.page.locator('[data-booking-visit]').waitFor()
      expect(await guest.page.locator('[data-booking-visit]').inputValue()).toBe('')
      await guest.page.getByRole('button', { name: 'Confirm booking' }).click()
      await guest.page.getByText('You are booked.', { exact: true }).waitFor()
      expect(
        await w.db.one("select count(*) from space_bookings where status='confirmed' and visit_event_id is null"),
      ).toBe('1')
      expect(await guest.act(() => myBookingVisits(space))).toHaveLength(1)
      expect(await unrelated.act(() => listMyBookings(space))).toEqual([])
      console.log('PASS optional unlinked appointment after release without consuming the admission')
      console.log(
        'PASS cancellation replay, one notification, calendar cleared, visit available again, no external requests',
      )
    } finally {
      console.log(
        'Fixture boundaries',
        JSON.stringify({
          missing: [...w.rest.missing],
          errors: w.rest.errors,
          unsupported: w.rest.unsupported,
          errorsUI: errors,
        }).slice(0, 1800),
      )
      await browser.close()
      await w.close()
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
    }
  },
  180000,
)
