import { describe, expect, it } from 'vitest'
import {
  DEFAULT_GOALS_SETTINGS,
  DEFAULT_TARGETS,
  applyGoalsPatch,
  buildGoals,
  dollars,
  effectiveTargets,
  goalPercent,
  goalsPatchSchema,
  isSafeLink,
  neededByNow,
  parseGoalsSettings,
  yearOneClock,
  type GoalsSettings,
} from './goals-core'

const NOW = new Date('2026-12-14T20:00:00Z')
const settings = (over: Partial<GoalsSettings> = {}): GoalsSettings => ({ ...DEFAULT_GOALS_SETTINGS, ...over })
const today = { foundingMembers: 4, weeklyHosts: 0, mrrCents: 15_924, now: NOW }
const byKey = (goals: ReturnType<typeof buildGoals>['goals']) => Object.fromEntries(goals.map((g) => [g.key, g]))

describe('the targets', () => {
  it('default to the numbers on the COO page', () => {
    expect(DEFAULT_TARGETS).toEqual({ founding_members: 40, weekly_hosts: 20, mrr: 2_000_000, grant: 2_500_000 })
    expect(effectiveTargets(DEFAULT_GOALS_SETTINGS)).toEqual(DEFAULT_TARGETS)
  })

  it('take an override and drop one set back to the default', () => {
    const raised = applyGoalsPatch(settings(), { targets: { founding_members: 50 } })
    expect(raised.targets).toEqual({ founding_members: 50 })
    expect(effectiveTargets(raised).founding_members).toBe(50)
    expect(effectiveTargets(raised).mrr).toBe(2_000_000)
    expect(applyGoalsPatch(raised, { targets: { founding_members: 40 } }).targets).toEqual({})
  })
})

describe('what is stored', () => {
  it('reads a missing row and broken JSON as the defaults', () => {
    expect(parseGoalsSettings(null)).toEqual(DEFAULT_GOALS_SETTINGS)
    expect(parseGoalsSettings('')).toEqual(DEFAULT_GOALS_SETTINGS)
    expect(parseGoalsSettings('{not json')).toEqual(DEFAULT_GOALS_SETTINGS)
    expect(parseGoalsSettings('[1,2]')).toEqual(DEFAULT_GOALS_SETTINGS)
  })

  it('keeps the good sections when one is bad', () => {
    const stored = JSON.stringify({
      yearOneStarts: '2027-02-30',
      targets: { founding_members: 60, mrr: -5, weekly_hosts: 20 },
      grant: { wonCents: 500_000, fiscalSponsorLive: true, note: 'First sponsor' },
      council: { status: 'finished', date: null, note: '' },
      rhythm: { status: 'in_progress', date: '2027-01-15', note: 'Drafting', link: 'javascript:alert(1)' },
    })
    const parsed = parseGoalsSettings(stored)
    expect(parsed.yearOneStarts).toBeNull()
    expect(parsed.targets).toEqual({ founding_members: 60 })
    expect(parsed.grant).toEqual({ wonCents: 500_000, fiscalSponsorLive: true, note: 'First sponsor' })
    expect(parsed.council).toEqual(DEFAULT_GOALS_SETTINGS.council)
    expect(parsed.rhythm).toEqual(DEFAULT_GOALS_SETTINGS.rhythm)
  })

  it('round-trips a patch through the stored text', () => {
    const after = applyGoalsPatch(settings(), {
      yearOneStarts: '2027-02-01',
      council: { status: 'in_progress', date: '2027-03-21', note: 'Three members invited' },
      rhythm: { status: 'done', date: null, note: '', link: 'https://example.com/playbook' },
    })
    expect(parseGoalsSettings(JSON.stringify(after))).toEqual(after)
  })

  it('leaves a section alone when the patch does not carry it, and can clear the start date', () => {
    const before = settings({ yearOneStarts: '2027-02-01', grant: { wonCents: 100, fiscalSponsorLive: false, note: 'x' } })
    expect(applyGoalsPatch(before, { council: { status: 'done', date: null, note: '' } }).grant).toEqual(before.grant)
    expect(applyGoalsPatch(before, { council: { status: 'done', date: null, note: '' } }).yearOneStarts).toBe('2027-02-01')
    expect(applyGoalsPatch(before, { yearOneStarts: null }).yearOneStarts).toBeNull()
  })
})

describe('the edit form input', () => {
  it('accepts each section', () => {
    expect(goalsPatchSchema.safeParse({ yearOneStarts: '2027-02-01' }).success).toBe(true)
    expect(goalsPatchSchema.safeParse({ yearOneStarts: null }).success).toBe(true)
    expect(goalsPatchSchema.safeParse({ grant: { wonCents: 2_500_000, fiscalSponsorLive: true, note: '' } }).success).toBe(true)
    expect(goalsPatchSchema.safeParse({ rhythm: { status: 'done', date: null, note: '', link: '/help/operating-rhythm' } }).success).toBe(true)
    expect(goalsPatchSchema.safeParse({ targets: { mrr: 3_000_000 } }).success).toBe(true)
  })

  it('refuses a bad date, a negative amount, a zero target, an unknown status and a long note', () => {
    expect(goalsPatchSchema.safeParse({ yearOneStarts: '02/01/2027' }).success).toBe(false)
    expect(goalsPatchSchema.safeParse({ yearOneStarts: '2027-13-01' }).success).toBe(false)
    expect(goalsPatchSchema.safeParse({ grant: { wonCents: -1, fiscalSponsorLive: false, note: '' } }).success).toBe(false)
    expect(goalsPatchSchema.safeParse({ grant: { wonCents: 10.5, fiscalSponsorLive: false, note: '' } }).success).toBe(false)
    expect(goalsPatchSchema.safeParse({ targets: { founding_members: 0 } }).success).toBe(false)
    expect(goalsPatchSchema.safeParse({ council: { status: 'finished', date: null, note: '' } }).success).toBe(false)
    expect(goalsPatchSchema.safeParse({ council: { status: 'done', date: null, note: 'x'.repeat(281) } }).success).toBe(false)
    expect(goalsPatchSchema.safeParse({ grant: { wonCents: 5 } }).success).toBe(false)
  })

  it('only stores a link that is https or a page on this site', () => {
    expect(isSafeLink('https://www.notion.so/playbook')).toBe(true)
    expect(isSafeLink('/admin/goals')).toBe(true)
    expect(isSafeLink('http://example.com')).toBe(false)
    expect(isSafeLink('javascript:alert(1)')).toBe(false)
    expect(isSafeLink('data:text/html,hi')).toBe(false)
    expect(isSafeLink('//evil.example')).toBe(false)
    expect(isSafeLink('/\\evil.example')).toBe(false)
    expect(isSafeLink('playbook')).toBe(false)
  })
})

describe('the year-one clock', () => {
  it('is unset with no date, so there is no pace', () => {
    const clock = yearOneClock(null, NOW)
    expect(clock.state).toBe('unset')
    expect(clock.fraction).toBeNull()
    expect(neededByNow(40, 'count', clock)).toBeNull()
  })

  it('waits for a date that is still ahead', () => {
    const clock = yearOneClock('2027-02-01', NOW)
    expect(clock.state).toBe('upcoming')
    expect(clock.fraction).toBeNull()
    expect(clock.endsOn).toBe('2028-01-31')
  })

  it('counts day 1 on the start date and the straight line from there', () => {
    const first = yearOneClock('2026-12-14', new Date('2026-12-14T00:00:00Z'))
    expect(first).toMatchObject({ state: 'running', day: 1, daysInYear: 365, fraction: 0 })
    expect(neededByNow(40, 'count', first)).toBe(0)

    const half = yearOneClock('2026-01-01', new Date('2026-07-02T12:00:00Z'))
    expect(half.fraction).toBeCloseTo(0.5, 5)
    expect(neededByNow(40, 'count', half)).toBe(20)
    expect(neededByNow(2_000_000, 'cents', half)).toBe(1_000_000)
  })

  it('rounds a count up, because there is no part of a member', () => {
    const clock = yearOneClock('2026-01-01', new Date('2026-04-06T00:00:00Z')) // 95 of 365 days
    expect(neededByNow(40, 'count', clock)).toBe(11) // 10.41 on the line
    expect(neededByNow(1, 'status', clock)).toBeNull()
  })

  it('is over a year after the start', () => {
    const clock = yearOneClock('2025-12-14', NOW)
    expect(clock).toMatchObject({ state: 'over', fraction: 1, endsOn: '2026-12-13' })
    expect(neededByNow(40, 'count', clock)).toBe(40)
  })
})

describe('percent', () => {
  it('rounds down, so 100 only means the target is met', () => {
    expect(goalPercent(4, 40)).toBe(10)
    expect(goalPercent(15_924, 2_000_000)).toBe(0)
    expect(goalPercent(39, 40)).toBe(97)
    expect(goalPercent(1_999_999, 2_000_000)).toBe(99)
    expect(goalPercent(55, 40)).toBe(100)
  })

  it('is null, never zero, when there is no value', () => {
    expect(goalPercent(null, 40)).toBeNull()
  })
})

describe('the six goals', () => {
  it('match production on 2026-12-14 with nothing entered by hand', () => {
    const { goals, doneCount, clock } = buildGoals({ settings: settings(), ...today })
    expect(goals.map((g) => g.key)).toEqual(['founding_members', 'weekly_hosts', 'mrr', 'grant', 'council', 'rhythm'])
    expect(clock.state).toBe('unset')
    expect(doneCount).toBe(0)
    const g = byKey(goals)
    expect(g.founding_members).toMatchObject({ current: 4, target: 40, unit: 'count', percent: 10, status: 'in_progress', href: '/admin/money', byHand: false, neededByNow: null })
    expect(g.weekly_hosts).toMatchObject({ current: 0, target: 20, percent: 0, status: 'not_started', href: '/admin/hosts' })
    expect(g.mrr).toMatchObject({ current: 15_924, target: 2_000_000, unit: 'cents', percent: 0, status: 'in_progress', href: '/admin/money' })
    expect(g.grant).toMatchObject({ current: 0, target: 2_500_000, unit: 'cents', percent: 0, status: 'not_started', byHand: true, href: '/admin/goals' })
    expect(g.council).toMatchObject({ current: 0, target: 1, unit: 'status', percent: 0, status: 'not_started', byHand: true })
    expect(g.rhythm).toMatchObject({ current: 0, target: 1, unit: 'status', percent: 0, status: 'not_started' })
  })

  it('never invents a zero for a source that did not answer', () => {
    const { goals } = buildGoals({ settings: settings({ yearOneStarts: '2026-06-01' }), foundingMembers: null, weeklyHosts: null, mrrCents: null, now: NOW })
    for (const key of ['founding_members', 'weekly_hosts', 'mrr'] as const) {
      const goal = byKey(goals)[key]
      expect(goal.current).toBeNull()
      expect(goal.percent).toBeNull()
      expect(goal.status).toBeNull()
      expect(goal.neededByNow).toBeNull()
      expect(goal.unavailable).toBeTruthy()
    }
  })

  it('says the hand-entered goals are not available when the settings cannot be read, and keeps the live ones', () => {
    const { goals, clock } = buildGoals({ settings: null, ...today })
    const g = byKey(goals)
    expect(clock.state).toBe('unset')
    expect(g.founding_members.current).toBe(4)
    expect(g.founding_members.target).toBe(40)
    for (const key of ['grant', 'council', 'rhythm'] as const) {
      expect(g[key].current).toBeNull()
      expect(g[key].status).toBeNull()
      expect(g[key].percent).toBeNull()
    }
  })

  it('marks each numeric goal ahead or behind the straight line once year one is running', () => {
    // 2026-06-14 to 2026-12-14 is 183 of 365 days: the line asks for 21 members, 11 hosts, $10,027.40.
    const { goals } = buildGoals({ settings: settings({ yearOneStarts: '2026-06-14' }), foundingMembers: 21, weeklyHosts: 10, mrrCents: 1_100_000, now: new Date('2026-12-14T00:00:00Z') })
    const g = byKey(goals)
    expect(g.founding_members).toMatchObject({ neededByNow: 21, status: 'on_pace' })
    expect(g.weekly_hosts).toMatchObject({ neededByNow: 11, status: 'behind' })
    expect(g.mrr).toMatchObject({ neededByNow: 1_002_740, status: 'on_pace' })
    expect(g.grant).toMatchObject({ status: 'behind' })
    expect(g.council.status).toBe('not_started')
  })

  it('calls a met target done, with or without a clock', () => {
    const met = { foundingMembers: 41, weeklyHosts: 20, mrrCents: 2_000_000, now: NOW }
    expect(buildGoals({ settings: settings(), ...met }).doneCount).toBe(3)
    expect(buildGoals({ settings: settings({ yearOneStarts: '2026-12-01' }), ...met }).doneCount).toBe(3)
  })

  it('needs both the money and the fiscal sponsor for the grant goal', () => {
    const grant = (wonCents: number, fiscalSponsorLive: boolean) =>
      byKey(buildGoals({ settings: settings({ grant: { wonCents, fiscalSponsorLive, note: '' } }), ...today }).goals).grant
    expect(grant(2_500_000, false)).toMatchObject({ percent: 100, status: 'in_progress' })
    expect(grant(1_000_000, true)).toMatchObject({ percent: 40, status: 'in_progress' })
    expect(grant(2_500_000, true)).toMatchObject({ percent: 100, status: 'done' })
  })

  it('reads the grant amount from a pipeline when one is handed in, in place of the hand entry', () => {
    const base = { settings: settings({ grant: { wonCents: 900_000, fiscalSponsorLive: true, note: '' } }), ...today }
    const piped = byKey(buildGoals({ ...base, grantPipeline: { wonCents: 3_000_000 } }).goals).grant
    expect(piped).toMatchObject({ current: 3_000_000, byHand: false, status: 'done', href: '/admin/grants' })
    const silent = byKey(buildGoals({ ...base, grantPipeline: { wonCents: null } }).goals).grant
    expect(silent).toMatchObject({ current: null, percent: null, status: null, byHand: false })
    expect(byKey(buildGoals(base).goals).grant).toMatchObject({ current: 900_000, byHand: true })
  })

  it('carries the hand-set status of the council and the rhythm, and counts done', () => {
    const { goals, doneCount } = buildGoals({
      settings: settings({ council: { status: 'in_progress', date: null, note: '' }, rhythm: { status: 'done', date: '2027-03-01', note: '', link: null } }),
      ...today,
    })
    const g = byKey(goals)
    expect(g.council).toMatchObject({ current: 0, percent: 0, status: 'in_progress' })
    expect(g.rhythm).toMatchObject({ current: 1, percent: 100, status: 'done' })
    expect(doneCount).toBe(1)
  })

  it('calls everything not done behind once year one is over', () => {
    const { goals } = buildGoals({ settings: settings({ yearOneStarts: '2025-12-01', rhythm: { status: 'done', date: null, note: '', link: null } }), foundingMembers: 39, weeklyHosts: 20, mrrCents: 0, now: NOW })
    const g = byKey(goals)
    expect(g.founding_members.status).toBe('behind')
    expect(g.weekly_hosts.status).toBe('done')
    expect(g.council.status).toBe('behind')
    expect(g.rhythm.status).toBe('done')
  })

  it('uses an overridden target and says it changed', () => {
    const g = byKey(buildGoals({ settings: settings({ targets: { founding_members: 8 } }), ...today }).goals)
    expect(g.founding_members).toMatchObject({ target: 8, percent: 50, targetChanged: true })
    expect(g.mrr.targetChanged).toBe(false)
  })

  it('flags monthly recurring revenue as possibly short when Money was partial', () => {
    const g = byKey(buildGoals({ settings: settings(), ...today, moneyPartial: true }).goals)
    expect(g.mrr.partial).toBe(true)
    expect(g.founding_members.partial).toBe(false)
  })
})

describe('words', () => {
  it('prints money in dollars', () => {
    expect(dollars(2_000_000)).toBe('$20,000')
    expect(dollars(15_924)).toBe('$159.24')
    expect(dollars(0)).toBe('$0')
  })
})
