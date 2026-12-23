import { beforeEach, describe, expect, it, vi } from 'vitest'

// A creator (independent) Journey has no fixed season window. Its 28-day completion window starts
// on the day the member enrolled. Practice logs are stored under the member's own calendar day
// (lib/member-day.ts), so the window has to start on that same local day. Read in UTC, a member
// west of UTC who enrols in their evening loses the practice they log that night, and a member east
// of UTC is credited a day from before they enrolled.
//
// Mocked: the admin client is an in-memory fake that applies the real gte/lte day filters. The
// member-day module is the real one, so the time zone arithmetic under test is the shipped code.

const PILLAR = '10000000-0000-4000-8000-000000000001'
const io = vi.hoisted(() => ({
  homeTimezone: null as string | null,
  startedAt: null as string | null,
  planWindow: { start: null as string | null, end: null as string | null },
  logs: [] as string[],
}))

vi.mock('@/lib/quest/support-policy-read', () => ({
  readEnrollmentPolicy: async () => ({ available: true, policy: null }),
  readRecordedSupportDays: async () => ({ available: false, distinctDays: 0, unknownLogs: 0 }),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      let from: string | null = null
      let to: string | null = null
      const q = {
        select: () => q, eq: () => q, not: () => q, in: () => q, order: () => q, limit: () => q,
        gte: (_c: string, v: string) => { from = v; return q },
        lte: (_c: string, v: string) => { to = v; return q },
        async maybeSingle() {
          if (table === 'journey_plans') {
            return { data: { ranked_eligible: true, official: false, window_starts_at: io.planWindow.start, window_ends_at: io.planWindow.end } }
          }
          if (table === 'journey_enrollments') return { data: io.startedAt ? { started_at: io.startedAt } : null }
          if (table === 'profiles') return { data: { home_timezone: io.homeTimezone } }
          return { data: null } // no Expression Challenge on a creator Journey
        },
        then<T>(resolve: (value: unknown) => T) {
          const data = table === 'journey_plan_items' ? [{ domain_id: PILLAR }]
            : table === 'practice_logs'
              ? io.logs.filter((d) => (!from || d >= from) && (!to || d <= to)).map((logged_for) => ({ logged_for }))
              : []
          return Promise.resolve({ data, error: null }).then(resolve)
        },
      }
      return q
    },
  }),
}))

import { evaluateJourneyCompletion } from './completion'

/** `count` consecutive calendar days starting at `first` (YYYY-MM-DD). */
function days(first: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(`${first}T00:00:00.000Z`)
    d.setUTCDate(d.getUTCDate() + i)
    return d.toISOString().slice(0, 10)
  })
}

beforeEach(() => {
  io.homeTimezone = null
  io.startedAt = null
  io.planWindow = { start: null, end: null }
  io.logs = []
})

describe('a creator Journey counts practice days on the member’s own calendar', () => {
  it('counts the practice a Pacific member logs on the evening they enrol', async () => {
    io.homeTimezone = 'America/Los_Angeles'
    io.startedAt = '2026-03-02T02:30:00.000Z' // 18:30 on March 1 in Los Angeles
    io.logs = days('2026-03-01', 14) // logged the same evening, then the next 13 days
    const result = await evaluateJourneyCompletion('member', 'creator-journey', 1)
    expect(result).toMatchObject({ distinctDays: 14, windowOk: true, finished: true })
  })

  it('is one day short at 13 days and finished at 14', async () => {
    io.homeTimezone = 'America/Los_Angeles'
    io.startedAt = '2026-03-02T02:30:00.000Z'
    io.logs = days('2026-03-01', 13)
    expect(await evaluateJourneyCompletion('member', 'creator-journey', 1)).toMatchObject({ distinctDays: 13, finished: false })
    io.logs = days('2026-03-01', 14)
    expect((await evaluateJourneyCompletion('member', 'creator-journey', 1)).finished).toBe(true)
  })

  it('does not count a day before the member enrolled, east of UTC', async () => {
    io.homeTimezone = 'Pacific/Auckland'
    io.startedAt = '2026-03-01T19:00:00.000Z' // 08:00 on March 2 in Auckland
    io.logs = ['2026-03-01', ...days('2026-03-02', 13)] // March 1 was the day before enrolling
    expect(await evaluateJourneyCompletion('member', 'creator-journey', 1)).toMatchObject({ distinctDays: 13, finished: false })
  })

  it('counts the last day of the 28-day window and not the day after', async () => {
    io.homeTimezone = 'America/Los_Angeles'
    io.startedAt = '2026-03-02T02:30:00.000Z' // window opens March 1 local, closes March 29 local
    io.logs = [...days('2026-03-01', 13), '2026-03-29']
    expect((await evaluateJourneyCompletion('member', 'creator-journey', 1)).distinctDays).toBe(14)
    io.logs = [...days('2026-03-01', 13), '2026-03-30']
    expect(await evaluateJourneyCompletion('member', 'creator-journey', 1)).toMatchObject({ distinctDays: 13, finished: false })
  })

  it('keeps the same window across the change to daylight time', async () => {
    io.homeTimezone = 'America/Los_Angeles'
    io.startedAt = '2026-03-08T07:30:00.000Z' // 23:30 PST on March 7, hours before clocks move forward
    io.logs = days('2026-03-07', 14)
    expect(await evaluateJourneyCompletion('member', 'creator-journey', 1)).toMatchObject({ distinctDays: 14, finished: true })
  })

  it('is unchanged for a member on UTC or with no stored time zone', async () => {
    io.startedAt = '2026-03-02T02:30:00.000Z'
    io.logs = ['2026-03-01', ...days('2026-03-02', 14)]
    expect(await evaluateJourneyCompletion('member', 'creator-journey', 1)).toMatchObject({ distinctDays: 14, finished: true })
    io.homeTimezone = 'Not/A_Zone'
    expect((await evaluateJourneyCompletion('member', 'creator-journey', 1)).distinctDays).toBe(14)
  })

  it('never completes a creator Journey the member is not enrolled in', async () => {
    io.homeTimezone = 'America/Los_Angeles'
    io.logs = days('2026-03-01', 20)
    expect(await evaluateJourneyCompletion('member', 'creator-journey', 1)).toMatchObject({ windowOk: false, finished: false })
  })

  it('leaves a house Journey on its fixed season window', async () => {
    io.homeTimezone = 'America/Los_Angeles'
    io.startedAt = '2026-03-10T02:30:00.000Z'
    io.planWindow = { start: '2026-03-01T00:00:00.000Z', end: '2026-03-28T00:00:00.000Z' }
    io.logs = days('2026-03-01', 14) // before this member enrolled, inside the season window
    expect(await evaluateJourneyCompletion('member', 'house-journey', 1)).toMatchObject({ distinctDays: 14, finished: true })
  })
})
