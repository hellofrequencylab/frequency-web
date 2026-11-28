import { describe, it, expect } from 'vitest'
import { copyPlaybookToPlan, runItAgain } from './playbooks'

describe('copyPlaybookToPlan', () => {
  it('copies titles and notes', () => {
    const copied = copyPlaybookToPlan({
      id: '1',
      spaceId: 's',
      title: 'Sound bath',
      eventType: 'sound bath',
      taskTitles: ['Confirm room', '  ', 'Print programs'],
      notes: 'Low lights',
    })
    expect(copied.taskTitles).toEqual(['Confirm room', 'Print programs'])
    expect(copied.notes).toBe('Low lights')
  })
})

describe('runItAgain', () => {
  it('re-titles without stacking the suffix', () => {
    expect(
      runItAgain({ title: 'Equinox (again)', notes: null, tasks: [{ title: 'A', dueOffsetDays: null }] })
        .title,
    ).toBe('Equinox (again)')
  })

  // RELATIVE SCHEDULING (ADR-1386 P5). Running a Plan again on a new date is exactly the case an
  // offset exists for: "14 days before" is still true, "due 8 October" was true of the last run.
  it('carries the offset onto the copy and drops nothing but blanks', () => {
    const again = runItAgain({
      title: 'Equinox',
      notes: null,
      tasks: [
        { title: 'Confirm the sound engineer', dueOffsetDays: -14 },
        { title: '   ', dueOffsetDays: -3 },
        { title: 'Send the thank-you note', dueOffsetDays: 2 },
        { title: 'Order candles', dueOffsetDays: null },
      ],
    })
    expect(again.tasks).toEqual([
      { title: 'Confirm the sound engineer', dueOffsetDays: -14 },
      { title: 'Send the thank-you note', dueOffsetDays: 2 },
      { title: 'Order candles', dueOffsetDays: null },
    ])
  })
})

// ── FRAMEWORKS (SCAN-1389) ────────────────────────────────────────────────────────────────────
import {
  FRAMEWORK_ROLES,
  FRAMEWORK_SEEDS,
  NEW_FREQUENCY_BUSINESS,
  frameworkTodos,
  parsePlaybookSteps,
  parseRoleHolders,
} from './playbooks'

const DANIEL = '11111111-1111-4111-8111-111111111111'
const FEARGAL = '22222222-2222-4222-8222-222222222222'

describe('parsePlaybookSteps', () => {
  it('keeps a step with its role and offset, and drops a step with no words', () => {
    expect(
      parsePlaybookSteps([
        { title: '  Book   the kickoff call ', role: 'sales', offsetDays: 1 },
        { title: '   ', role: 'setup', offsetDays: 2 },
        'not a step',
      ]),
    ).toEqual([{ title: 'Book the kickoff call', role: 'sales', offsetDays: 1 }])
  })

  it('turns an unknown role or a made-up offset into null rather than a guess', () => {
    expect(parsePlaybookSteps([{ title: 'A', role: 'janitor', offsetDays: -3 }])).toEqual([{ title: 'A', role: null, offsetDays: null }])
    expect(parsePlaybookSteps([{ title: 'B', role: 'setup', offsetDays: 2.5 }])[0]?.offsetDays).toBeNull()
    expect(parsePlaybookSteps([{ title: 'C', role: 'setup', offsetDays: 4000 }])[0]?.offsetDays).toBeNull()
  })

  it('reads nothing from a column that is not a list', () => {
    expect(parsePlaybookSteps(null)).toEqual([])
    expect(parsePlaybookSteps({ title: 'A' })).toEqual([])
  })
})

describe('parseRoleHolders', () => {
  it('keeps a known role with a real profile id and nothing else', () => {
    expect(parseRoleHolders({ sales: DANIEL, setup: 'feargal', owner: FEARGAL, success: null })).toEqual({ sales: DANIEL })
    expect(parseRoleHolders([DANIEL])).toEqual({})
  })
})

describe('frameworkTodos', () => {
  const steps = parsePlaybookSteps([
    { title: 'Welcome', role: 'sales', offsetDays: 0 },
    { title: 'Spotlight', role: 'setup', offsetDays: 5 },
    { title: 'First event', role: 'success', offsetDays: 30 },
    { title: 'Loose end', role: null, offsetDays: null },
  ])

  it('gives each to-do to the person in its role, due the start day plus its offset', () => {
    const todos = frameworkTodos({ steps, roleHolders: { sales: DANIEL, setup: FEARGAL }, fallbackHolder: DANIEL, startDay: '2026-12-28' })
    expect(todos.map((t) => [t.title, t.assigneeProfileId, t.dueDay])).toEqual([
      ['Welcome', DANIEL, '2026-12-28'],
      ['Spotlight', FEARGAL, '2027-01-02'],
      // Nobody sits in Success yet: it falls to the deal's holder, never to nobody.
      ['First event', DANIEL, '2027-01-27'],
      ['Loose end', DANIEL, null],
    ])
  })

  it('never leaves a to-do unassigned while the deal has a holder', () => {
    const todos = frameworkTodos({ steps, roleHolders: {}, fallbackHolder: FEARGAL, startDay: '2026-12-01' })
    expect(todos.every((t) => t.assigneeProfileId === FEARGAL)).toBe(true)
  })

  it('writes no due day when the start day is unknown', () => {
    expect(frameworkTodos({ steps, roleHolders: {}, fallbackHolder: null, startDay: null }).every((t) => t.dueDay === null)).toBe(true)
  })
})

describe('New Frequency business, the first framework', () => {
  it('is shipped, and every step survives the parser unchanged', () => {
    expect(FRAMEWORK_SEEDS).toContain(NEW_FREQUENCY_BUSINESS)
    expect(parsePlaybookSteps(NEW_FREQUENCY_BUSINESS.steps)).toEqual(NEW_FREQUENCY_BUSINESS.steps)
  })

  it('assigns every step to a role, uses every role, and runs in date order', () => {
    const { steps } = NEW_FREQUENCY_BUSINESS
    expect(steps.every((s) => s.role !== null && s.offsetDays !== null)).toBe(true)
    for (const role of FRAMEWORK_ROLES) expect(steps.some((s) => s.role === role), role).toBe(true)
    const offsets = steps.map((s) => s.offsetDays as number)
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b))
  })

  it('covers setup, Spotlight and a first event (owner ruling 2026-11-28)', () => {
    const words = NEW_FREQUENCY_BUSINESS.steps.map((s) => s.title).join(' | ')
    expect(words).toMatch(/Space/)
    expect(words).toMatch(/Spotlight/)
    expect(words).toMatch(/first event/)
  })

  it('carries no long dash in copy a person reads', () => {
    expect(NEW_FREQUENCY_BUSINESS.steps.map((s) => s.title).join(' ') + NEW_FREQUENCY_BUSINESS.notes).not.toMatch(/[–—]/)
  })
})
