import { describe, expect, it } from 'vitest'
import {
  addDays,
  agendaItems,
  buildAgenda,
  carriedOver,
  cleanList,
  daysBetween,
  goalsAgendaIn,
  headlineDelta,
  headlineStats,
  headlineValue,
  isOverdue,
  mergeSnapshot,
  mondayOf,
  nameList,
  parseSnapshot,
  parseWeek,
  planItemChanges,
  summarizePast,
  weekLabel,
  weekStartOf,
  type ActionItem,
  type AgendaInput,
  type CheckInSnapshot,
  type MoneyAgendaIn,
} from './check-in-core'

const NOW = Date.parse('2026-12-14T18:00:00Z') // Monday morning, Pacific

const money = (over: Partial<MoneyAgendaIn> = {}): MoneyAgendaIn => ({
  mrrCents: 15_924, mrrTargetCents: 2_000_000, payingCount: 4, netThisMonthCents: 44_100, netLastMonthCents: 4_400,
  monthName: 'December', lastMonthName: 'November', monthProgress: 14 / 31, stopped7d: [], failed7d: 0, disputes7d: 0, partial: false, ...over,
})

/** A week where nothing fires: every area reads and none has anything to say. */
const quiet = (over: Partial<AgendaInput> = {}): AgendaInput => ({
  now: NOW,
  money: money({ netThisMonthCents: 3_000, netLastMonthCents: 4_400 }),
  hosts: { weekly: 20, target: 20, atZeroThisWeek: [], newSpacesNoEvent: 0 },
  growth: { accounts: { last7: 5, prior7: 5 }, rsvps: { last7: 9, prior7: 9 }, spaces: { last7: 2, prior7: 2 }, eventsNext7: 6, eventsNext7WithRsvps: 6 },
  pipeline: { followUpsDue: 0, dealsWithFollowUpsDue: 0, walkthroughsThisWeek: 1 },
  support: { open: 0, oldestAt: null },
  site: { fixToday: [] },
  team: { overdueTodos: 0 },
  carried: { open: 0, overdue: 0 },
  previous: { mrrCents: 15_924, payingCount: 4, weeklyHosts: 20, newAccounts: 5, rsvps: 9, takenAt: '2026-12-07T18:00:00Z' },
  ...over,
})

const section = (input: AgendaInput, area: string) => buildAgenda(input).sections.find((s) => s.area === area)!

describe('the week', () => {
  it('names a week by its Monday in the home time zone', () => {
    expect(weekStartOf(new Date('2026-12-14T18:00:00Z'))).toBe('2026-12-14')
    // Sunday evening in Los Angeles is already Monday in UTC: still last week at home.
    expect(weekStartOf(new Date('2026-12-14T05:00:00Z'))).toBe('2026-12-07')
    expect(weekStartOf(new Date('2026-12-20T20:00:00Z'))).toBe('2026-12-14')
    expect(mondayOf('2026-12-16')).toBe('2026-12-14')
    expect(mondayOf('2026-12-20')).toBe('2026-12-14')
  })

  it('moves a day across a month and a year', () => {
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('reads ?week=, snapping to its Monday and refusing a week that has not started or cannot be read', () => {
    expect(parseWeek('2026-12-07', '2026-12-14')).toBe('2026-12-07')
    expect(parseWeek('2026-12-09', '2026-12-14')).toBe('2026-12-07')
    expect(parseWeek('2026-12-21', '2026-12-14')).toBe('2026-12-14')
    for (const bad of [undefined, null, '', 'last', '2026-13-45', '14-12-2026']) expect(parseWeek(bad, '2026-12-14')).toBe('2026-12-14')
  })

  it('labels a week in words', () => {
    expect(weekLabel('2026-12-14')).toBe('Dec 14 to Dec 20, 2026')
    expect(weekLabel('2026-12-28')).toBe('Dec 28 to Jan 3, 2027')
  })
})

describe('the agenda', () => {
  it('says nothing flagged for a quiet week rather than padding', () => {
    const a = buildAgenda(quiet())
    expect(a.flaggedCount).toBe(0)
    expect(a.sections.filter((s) => s.state === 'quiet').map((s) => s.area).sort()).toEqual(['carried', 'growth', 'hosts', 'money', 'site', 'support', 'team'])
    // The one booked walkthrough is worth knowing and is not a flag.
    expect(section(quiet(), 'pipeline')).toMatchObject({ state: 'noted', items: [{ tone: 'note', sentence: '1 walkthrough is booked this week.' }] })
    expect(a.agendaCount).toBe(1)
  })

  it('gives every item a sentence, a number and a link', () => {
    const a = buildAgenda(quiet({ support: { open: 3, oldestAt: '2026-12-09T18:00:00Z' }, team: { overdueTodos: 2 } }))
    for (const item of agendaItems(a)) {
      expect(item.sentence).toMatch(/\.$/)
      expect(item.value).not.toBe('')
      expect(item.href).toMatch(/^\/admin\//)
      expect(item.sentence).not.toMatch(/[—–]/)
    }
  })

  it('makes one broken area not available and still shows the rest', () => {
    const a = buildAgenda(quiet({ money: null, site: null, support: { open: 1, oldestAt: '2026-12-14T17:00:00Z' } }))
    expect(a.sections.filter((s) => s.state === 'unavailable').map((s) => s.area)).toEqual(['money', 'site'])
    expect(a.sections[0]).toMatchObject({ area: 'support', state: 'flagged' })
    expect(a.sections.at(-1)?.state).toBe('unavailable')
    expect(section(quiet({ money: null }), 'money').items).toEqual([])
  })

  it('orders areas by how much they need talking about: flagged first, heaviest first', () => {
    const a = buildAgenda(
      quiet({
        site: { fixToday: [{ title: 'The join page is down' }] },
        team: { overdueTodos: 4 },
        hosts: { weekly: 0, target: 20, atZeroThisWeek: [{ name: 'Ana', events: 2 }], newSpacesNoEvent: 1 },
      }),
    )
    expect(a.sections.slice(0, 3).map((s) => s.area)).toEqual(['site', 'hosts', 'team'])
    expect(a.sections[3].state).toBe('noted')
    const weights = agendaItems(a).map((i) => i.weight)
    expect(weights).toEqual([...weights].sort((x, y) => y - x))
    expect(section(quiet({ hosts: { weekly: 0, target: 20, atZeroThisWeek: [{ name: 'Ana', events: 2 }], newSpacesNoEvent: 1 } }), 'hosts').items.map((i) => i.value)).toEqual(['1', '0 of 20', '1'])
  })

  describe('money', () => {
    it('states MRR once when there is no earlier check-in, and stays quiet when it has not moved', () => {
      const first = section(quiet({ previous: null }), 'money').items
      expect(first).toEqual([expect.objectContaining({ tone: 'note', sentence: 'Monthly recurring revenue is $159.24 from 4 paying accounts, against the $20,000 goal.' })])
      expect(section(quiet(), 'money').items).toEqual([])
    })

    it('flags MRR going down and notes it going up, against the last saved check-in', () => {
      const down = section(quiet({ money: money({ mrrCents: 11_943, netThisMonthCents: 3_000 }) }), 'money').items[0]
      expect(down).toMatchObject({ tone: 'flag', sentence: 'Monthly recurring revenue is $119.43, down $39.81 since the last check-in.' })
      const up = section(quiet({ money: money({ mrrCents: 19_905, netThisMonthCents: 3_000 }) }), 'money').items[0]
      expect(up).toMatchObject({ tone: 'note' })
      expect(up.sentence).toContain('up $39.81 since the last check-in')
    })

    it('compares net this month with where last month stood at the same point', () => {
      const behind = section(quiet({ money: money({ netThisMonthCents: 10_000, netLastMonthCents: 62_000, monthProgress: 0.5 }) }), 'money').items[0]
      expect(behind).toMatchObject({ tone: 'flag', value: '$100' })
      expect(behind.sentence).toBe('December net is $100 so far, behind November, which was at about $310 by this point and ended at $620.')
      const ahead = section(quiet({ money: money() }), 'money').items[0]
      expect(ahead).toMatchObject({ tone: 'note', sentence: 'December net is $441 so far, already past all of November ($44).' })
      // On pace and not past last month: nothing to say.
      expect(section(quiet({ money: money({ netThisMonthCents: 40_000, netLastMonthCents: 62_000, monthProgress: 0.5 }) }), 'money').items).toEqual([])
    })

    it('names who stopped paying, and flags disputes above failed payments', () => {
      const items = section(quiet({ money: money({ netThisMonthCents: 3_000, stopped7d: [{ name: 'Oak Yoga' }, { name: 'River Co' }], failed7d: 2, disputes7d: 1 }) }), 'money').items
      expect(items.map((i) => i.sentence)).toEqual([
        '1 payment is being disputed, opened in the last 7 days.',
        'Oak Yoga and River Co stopped paying in the last 7 days.',
        '2 payments failed in the last 7 days.',
      ])
    })

    it('says which money numbers could not be read instead of calling them zero', () => {
      const s = section(quiet({ money: money({ netThisMonthCents: 3_000, stopped7d: null, failed7d: null, disputes7d: null, partial: true }) }), 'money')
      expect(s.items).toEqual([])
      expect(s.missing).toEqual(['some payment records (a number here may be short)', 'who stopped paying', 'failed payments and disputes'])
    })
  })

  describe('hosts', () => {
    it('names the top few hosts at zero with an event this week', () => {
      const hosts = { weekly: 3, target: 20, atZeroThisWeek: ['Ana', 'Bo', 'Cy', 'Di', 'Ed'].map((name) => ({ name, events: 1 })), newSpacesNoEvent: 5 }
      const items = section(quiet({ hosts }), 'hosts').items
      expect(items.map((i) => i.sentence)).toEqual([
        '5 hosts have an event in the next 7 days and no RSVPs: Ana, Bo, Cy and 2 more.',
        '3 of 20 outside hosts get weekly RSVPs.',
        '5 new Spaces have no event yet.',
      ])
      expect(items[0].href).toBe('/admin/hosts?show=zero')
    })
  })

  describe('growth', () => {
    it('flags a count that fell, notes one that rose, and flags none two weeks running', () => {
      const growth = { accounts: { last7: 10, prior7: 5 }, rsvps: { last7: 0, prior7: 5 }, spaces: { last7: 0, prior7: 0 }, eventsNext7: 24, eventsNext7WithRsvps: 0 }
      const items = section(quiet({ growth }), 'growth').items
      expect(items.map((i) => [i.tone, i.sentence])).toEqual([
        ['flag', '24 events are coming up in the next 7 days and none have an RSVP.'],
        ['flag', 'No RSVPs in the last 7 days, down from 5 the week before.'],
        ['flag', 'No new Spaces in the last two weeks.'],
        ['note', '10 new accounts in the last 7 days, up from 5 the week before.'],
      ])
    })

    it('reads events with some RSVPs, with none on the calendar, and with a number missing', () => {
      const base = { accounts: { last7: 5, prior7: 5 }, rsvps: { last7: 9, prior7: 9 }, spaces: { last7: 2, prior7: 2 } }
      expect(section(quiet({ growth: { ...base, eventsNext7: 6, eventsNext7WithRsvps: 1 } }), 'growth').items[0].sentence).toBe('6 events are coming up in the next 7 days and only 1 has an RSVP.')
      expect(section(quiet({ growth: { ...base, eventsNext7: 0, eventsNext7WithRsvps: 0 } }), 'growth').items[0].sentence).toBe('No events are on the calendar for the next 7 days.')
      const partial = section(quiet({ growth: { ...base, rsvps: null, eventsNext7: null, eventsNext7WithRsvps: null } }), 'growth')
      expect(partial.items).toEqual([])
      expect(partial.missing).toEqual(['RSVPs', 'events in the next 7 days'])
    })
  })

  describe('pipeline, support, site, team', () => {
    it('counts follow-ups due on their Deals and flags a week with no walkthrough', () => {
      const items = section(quiet({ pipeline: { followUpsDue: 2, dealsWithFollowUpsDue: 2, walkthroughsThisWeek: 0 } }), 'pipeline').items
      expect(items.map((i) => i.sentence)).toEqual(['2 follow-ups on 2 Deals are due or overdue.', 'No walkthroughs are booked this week.'])
      expect(section(quiet({ pipeline: { followUpsDue: null, dealsWithFollowUpsDue: null, walkthroughsThisWeek: null } }), 'pipeline').missing).toEqual(['Deal follow-ups', 'walkthroughs'])
    })

    it('says how long the oldest ticket has waited, and weighs a long wait heavier', () => {
      const old = section(quiet({ support: { open: 3, oldestAt: '2026-12-09T18:00:00Z' } }), 'support').items[0]
      expect(old.sentence).toBe('3 support tickets are open. The oldest has waited 5 days.')
      const fresh = section(quiet({ support: { open: 1, oldestAt: '2026-12-14T17:00:00Z' } }), 'support').items[0]
      expect(fresh.sentence).toBe('1 support ticket is open. The oldest came in today.')
      expect(old.weight).toBeGreaterThan(fresh.weight)
    })

    it('names the Site Watch fix today items and counts overdue to-dos', () => {
      expect(section(quiet({ site: { fixToday: [{ title: 'Checkout is failing' }, { title: 'Email is bouncing' }, { title: 'Slow home page' }] } }), 'site').items[0].sentence).toBe(
        'Site Watch says fix today: Checkout is failing, Email is bouncing and 1 more.',
      )
      expect(section(quiet({ team: { overdueTodos: 1 } }), 'team').items[0].sentence).toBe('1 to-do across the team is overdue.')
    })
  })

  describe('carried over and goals', () => {
    it('carries open action items forward and weighs past-due ones heavier', () => {
      const open = section(quiet({ carried: { open: 3, overdue: 0 } }), 'carried').items[0]
      expect(open).toMatchObject({ sentence: '3 action items from earlier check-ins are not done.', href: '/admin/check-in#action-items' })
      const late = section(quiet({ carried: { open: 3, overdue: 2 } }), 'carried').items[0]
      expect(late.sentence).toBe('3 action items from earlier check-ins are not done. 2 are past the due date.')
      expect(late.weight).toBeGreaterThan(open.weight)
      expect(section(quiet({ carried: { open: 1, overdue: 1 } }), 'carried').items[0].sentence).toBe('1 action item from earlier check-ins is not done. It is past the due date.')
    })

    it('leaves Carried over out when check-ins are not saved yet, and marks it when they cannot be read', () => {
      expect(buildAgenda(quiet({ carried: undefined })).sections.some((s) => s.area === 'carried')).toBe(false)
      expect(section(quiet({ carried: null }), 'carried').state).toBe('unavailable')
    })

    it('has no Goals area until the slot is filled, then flags goals off track with their own link', () => {
      expect(buildAgenda(quiet()).sections.some((s) => s.area === 'goals')).toBe(false)
      const s = section(quiet({ goals: { offTrack: 2, total: 5, href: '/admin/goals', names: ['20 weekly hosts', '$20k MRR'] } }), 'goals')
      expect(s).toMatchObject({ state: 'flagged', href: '/admin/goals' })
      expect(s.items[0].sentence).toBe('2 of 5 goals are off track: 20 weekly hosts and $20k MRR.')
      expect(section(quiet({ goals: { offTrack: 0, total: 5, href: '/admin/goals' } }), 'goals').state).toBe('quiet')
    })

    it('counts a goal as off track only when it is behind its pace, and names it', () => {
      const goals = [
        { label: 'Paid Founding Members', status: 'behind' },
        { label: 'Monthly recurring revenue', status: 'on_pace' },
        { label: 'First grant or sponsorship', status: 'not_started' },
        { label: 'Outside hosts with weekly RSVPs', status: null },
      ]
      expect(goalsAgendaIn(goals, '/admin/goals')).toEqual({ offTrack: 1, total: 4, href: '/admin/goals', names: ['Paid Founding Members'] })
      const s = section(quiet({ goals: goalsAgendaIn(goals, '/admin/goals') }), 'goals')
      expect(s.items[0].sentence).toBe('1 of 4 goals is off track: Paid Founding Members.')
      // Before year one has a start date nothing has a pace, so nothing is off track.
      expect(goalsAgendaIn([{ label: 'Monthly recurring revenue', status: 'in_progress' }], '/admin/goals').offTrack).toBe(0)
    })
  })
})

describe('small words', () => {
  it('lists names', () => {
    expect(nameList([])).toBe('')
    expect(nameList(['Ana'])).toBe('Ana')
    expect(nameList(['Ana', 'Bo'])).toBe('Ana and Bo')
    expect(nameList(['Ana', 'Bo', 'Cy'])).toBe('Ana, Bo and Cy')
    expect(nameList(['Ana', 'Bo', 'Cy', 'Di'])).toBe('Ana, Bo, Cy and 1 more')
  })

  it('counts whole days and never goes below zero', () => {
    expect(daysBetween('2026-12-09T18:00:00Z', NOW)).toBe(5)
    expect(daysBetween('2026-12-15T18:00:00Z', NOW)).toBe(0)
    expect(daysBetween(null, NOW)).toBeNull()
    expect(daysBetween('nope', NOW)).toBeNull()
  })
})

describe('the record', () => {
  const item = (over: Partial<ActionItem> = {}): ActionItem => ({ id: 'a', weekStart: '2026-12-14', body: 'Call Ana', ownerId: 'p1', dueOn: '2026-12-16', doneAt: null, ...over })
  const owners = new Set(['p1', 'p2'])
  const nowIso = '2026-12-14T18:00:00.000Z'

  it('cleans a list from a text box: one per line, bullets and blanks dropped, capped', () => {
    expect(cleanList('- Ship the money page\n\n  2. Call three hosts \n* Fix sign up\n')).toEqual(['Ship the money page', 'Call three hosts', 'Fix sign up'])
    expect(cleanList(Array.from({ length: 30 }, (_, i) => `Line ${i}`).join('\n'))).toHaveLength(12)
    expect(cleanList('x'.repeat(900))[0]).toHaveLength(300)
    expect(cleanList(undefined)).toEqual([])
  })

  it('carries over only items from earlier weeks that are not done, oldest first', () => {
    const items = [item({ id: 'now' }), item({ id: 'old', weekStart: '2026-11-30' }), item({ id: 'last', weekStart: '2026-12-07' }), item({ id: 'done', weekStart: '2026-12-07', doneAt: nowIso })]
    expect(carriedOver(items, '2026-12-14').map((i) => i.id)).toEqual(['old', 'last'])
  })

  it('calls an open item past due only after its day', () => {
    expect(isOverdue(item({ dueOn: '2026-12-13' }), '2026-12-14')).toBe(true)
    expect(isOverdue(item({ dueOn: '2026-12-14' }), '2026-12-14')).toBe(false)
    expect(isOverdue(item({ dueOn: '2026-12-13', doneAt: nowIso }), '2026-12-14')).toBe(false)
    expect(isOverdue(item({ dueOn: null }), '2026-12-14')).toBe(false)
  })

  it('writes nothing for an item the form sent back unchanged', () => {
    const plan = planItemChanges({ saved: [item()], edits: [{ id: 'a', body: 'Call Ana', ownerId: 'p1', dueOn: '2026-12-16', done: false }], drafts: [{ body: '  ', ownerId: null, dueOn: null }], ownerIds: owners, nowIso })
    expect(plan).toEqual({ update: [], remove: [], insert: [] })
  })

  it('stamps done once, clears it when unticked, and removes an item whose text was cleared', () => {
    const saved = [item({ id: 'a' }), item({ id: 'b', doneAt: '2026-12-10T00:00:00.000Z' }), item({ id: 'c' }), item({ id: 'd', doneAt: '2026-12-10T00:00:00.000Z' })]
    const edit = (id: string, done: boolean, body = 'Call Ana') => ({ id, body, ownerId: 'p1', dueOn: '2026-12-16', done })
    const plan = planItemChanges({ saved, edits: [edit('a', true), edit('b', true, 'Call Ana today'), edit('c', false, ''), edit('d', false)], drafts: [], ownerIds: owners, nowIso })
    expect(plan.update).toEqual([
      { id: 'a', body: 'Call Ana', ownerId: 'p1', dueOn: '2026-12-16', doneAt: nowIso, doneChanged: true },
      { id: 'b', body: 'Call Ana today', ownerId: 'p1', dueOn: '2026-12-16', doneAt: '2026-12-10T00:00:00.000Z', doneChanged: false },
      { id: 'd', body: 'Call Ana', ownerId: 'p1', dueOn: '2026-12-16', doneAt: null, doneChanged: true },
    ])
    expect(plan.remove).toEqual(['c'])
  })

  it('never touches an item the page did not show, and never sets an owner who is not on the list', () => {
    const plan = planItemChanges({
      saved: [item()],
      edits: [{ id: 'someone-elses', body: 'Hijack', ownerId: 'p1', dueOn: null, done: true }, { id: 'a', body: 'Call Ana', ownerId: 'stranger', dueOn: 'tomorrow', done: false }],
      drafts: [{ body: 'New one', ownerId: 'stranger', dueOn: '2026-12-18' }, { body: 'Mine', ownerId: 'p2', dueOn: '2026-02-31x' }],
      ownerIds: owners,
      nowIso,
    })
    expect(plan.update).toEqual([{ id: 'a', body: 'Call Ana', ownerId: null, dueOn: null, doneAt: null, doneChanged: false }])
    expect(plan.insert).toEqual([{ body: 'New one', ownerId: null, dueOn: '2026-12-18' }, { body: 'Mine', ownerId: 'p2', dueOn: null }])
  })

  it('keeps an owner who has since left the list when nothing about them changed', () => {
    const plan = planItemChanges({ saved: [item({ ownerId: 'gone' })], edits: [{ id: 'a', body: 'Call Ana soon', ownerId: 'gone', dueOn: '2026-12-16', done: false }], drafts: [], ownerIds: owners, nowIso })
    expect(plan.update[0].ownerId).toBe('gone')
  })

  it('lists past check-ins newest first with who was there and how the items stand', () => {
    const past = summarizePast(
      [{ weekStart: '2026-11-30', attendeeIds: [] }, { weekStart: '2026-12-07', attendeeIds: ['p1', 'gone'] }],
      [{ weekStart: '2026-12-07', doneAt: nowIso }, { weekStart: '2026-12-07', doneAt: null }, { weekStart: '2026-12-07', doneAt: null }],
      (id) => (id === 'p1' ? 'Daniel' : null),
    )
    expect(past).toEqual([
      { weekStart: '2026-12-07', attendees: ['Daniel'], open: 2, done: 1 },
      { weekStart: '2026-11-30', attendees: [], open: 0, done: 0 },
    ])
  })
})

describe('the snapshot', () => {
  const snap = (over: Partial<CheckInSnapshot> = {}): CheckInSnapshot => ({ mrrCents: 15_924, payingCount: 4, weeklyHosts: 0, newAccounts: 10, rsvps: 0, takenAt: '2026-12-14T18:00:00.000Z', ...over })

  it('reads a saved snapshot back, and treats an empty or broken one as none', () => {
    expect(parseSnapshot({ mrrCents: 15924, payingCount: 4, weeklyHosts: 0, newAccounts: 10, rsvps: 0, takenAt: '2026-12-14T18:00:00.000Z' })).toEqual(snap())
    expect(parseSnapshot({ mrrCents: '15924', payingCount: -1, rsvps: 3 })).toEqual({ mrrCents: null, payingCount: null, weeklyHosts: null, newAccounts: null, rsvps: 3, takenAt: null })
    for (const none of [{}, null, [], 'x', { takenAt: '2026-12-14T18:00:00.000Z' }]) expect(parseSnapshot(none)).toBeNull()
  })

  it('keeps an earlier saved number when today it could not be read', () => {
    const merged = mergeSnapshot(snap({ mrrCents: null, weeklyHosts: 2 }), snap({ mrrCents: 11_943, weeklyHosts: 1 }))
    expect(merged).toMatchObject({ mrrCents: 11_943, weeklyHosts: 2, takenAt: '2026-12-14T18:00:00.000Z' })
    expect(mergeSnapshot(snap({ rsvps: null }), null).rsvps).toBeNull()
  })

  it('shows week over week change only where both weeks have the number', () => {
    const stats = headlineStats(snap(), snap({ mrrCents: 11_943, newAccounts: null, rsvps: 5 }))
    expect(stats.map((s) => [s.key, s.value, s.delta])).toEqual([
      ['mrrCents', 15_924, 3_981],
      ['payingCount', 4, 0],
      ['weeklyHosts', 0, 0],
      ['newAccounts', 10, null],
      ['rsvps', 0, -5],
    ])
    expect(headlineStats(null, snap()).every((s) => s.value === null && s.delta === null)).toBe(true)
  })

  it('puts a headline number and its change in words, and never shows a missing one as zero', () => {
    expect(headlineValue('mrrCents', 15_924)).toBe('$159.24')
    expect(headlineValue('rsvps', 0)).toBe('0')
    expect(headlineValue('weeklyHosts', null)).toBe('Not available')
    expect(headlineDelta('mrrCents', 3_981)).toBe('+$39.81')
    expect(headlineDelta('rsvps', -5)).toBe('-5')
    expect(headlineDelta('payingCount', 0)).toBe('No change')
  })
})
