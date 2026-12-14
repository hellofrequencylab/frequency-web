import { describe, it, expect } from 'vitest'
import type { BlockRow } from '@/lib/journeys/tree'
import { CORE_TRACKS, ONBOARDING_HOME, STUCK_DAYS, type TrackSlug } from './contract'
import { personProgress, signInLanding, stuckFirst, stuckPeople, type TeamOnboardingRow, type TrackFacts } from './progress-core'

const NOW = new Date('2026-12-20T12:00:00Z')
const START = '2026-12-14T12:00:00Z'

const lessons = (slug: string, n: number): BlockRow[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `${slug}-${i + 1}`,
    parent_id: null,
    block_type: 'lesson',
    sort_order: i,
    title: `${slug} task ${i + 1}`,
    required: true,
    est_minutes: null,
    practice_id: null,
  }))

/** A track with `n` tasks, the first `done` ticked, each on its own day from START. */
function track(slug: TrackSlug, n: number, done: number, opts: { enrolled?: boolean; completedAt?: string | null } = {}): TrackFacts {
  const blocks = lessons(slug, n)
  return {
    slug,
    blocks,
    enrollment: opts.enrolled === false ? null : { startedAt: START, completedAt: opts.completedAt ?? null },
    done: blocks.slice(0, done).map((b, i) => ({ itemId: b.id, at: new Date(Date.parse(START) + (i + 1) * 3_600_000).toISOString() })),
  }
}

const CORE: TrackSlug[] = [...CORE_TRACKS]
const WITH_LAYERS: TrackSlug[] = [...CORE, 'team-l1-hosting', 'team-l8-platform']

describe('personProgress', () => {
  it('core open: the current task is the first unticked task of the first open track, with its lesson URL', () => {
    const p = personProgress(CORE, [track('team-a-welcome', 3, 3), track('team-b-member', 4, 1), track('team-c-space', 2, 0)], NOW)
    expect(p.stage).toBe('core')
    expect(p.coreDone).toBe(false)
    expect(p.tracks.map((t) => t.state)).toEqual(['done', 'open', 'open'])
    expect(p.current?.track.slug).toBe('team-b-member')
    expect(p.current?.task).toEqual({ id: 'team-b-member-2', title: 'team-b-member task 2', href: '/journeys/team-b-member/play?lesson=team-b-member-2' })
    expect([p.done, p.total, p.percent]).toEqual([4, 9, 44])
  })

  it('layers stay locked, with the reason, until the core is done', () => {
    const p = personProgress(WITH_LAYERS, [track('team-a-welcome', 2, 2), track('team-b-member', 2, 0), track('team-c-space', 2, 0), track('team-l1-hosting', 2, 0), track('team-l8-platform', 2, 0)], NOW)
    const l1 = p.tracks.find((t) => t.slug === 'team-l1-hosting')!
    const l8 = p.tracks.find((t) => t.slug === 'team-l8-platform')!
    expect(l1.state).toBe('locked')
    expect(l1.reason).toBe('Opens when you finish the core: A, B and C.')
    expect(l1.current).toBeNull()
    expect(l8.reason).toBe('Opens after the core and one role layer.')
  })

  it('core done with layers open: level 2 opens, level 3 waits on one level-2 layer', () => {
    const p = personProgress(WITH_LAYERS, [track('team-a-welcome', 2, 2), track('team-b-member', 2, 2), track('team-c-space', 2, 2), track('team-l1-hosting', 2, 1), track('team-l8-platform', 2, 0)], NOW)
    expect(p.stage).toBe('layers')
    expect(p.coreDone).toBe(true)
    expect(p.allDone).toBe(false)
    expect(p.current?.track.slug).toBe('team-l1-hosting')
    expect(p.tracks.find((t) => t.slug === 'team-l8-platform')!.state).toBe('locked')
  })

  it('all done: no current task and nothing to be stuck on', () => {
    const p = personProgress(CORE, CORE.map((s) => track(s, 2, 2)), NOW)
    expect(p.stage).toBe('done')
    expect(p.allDone).toBe(true)
    expect(p.current).toBeNull()
    expect(p.daysStuck).toBeNull()
    expect(p.percent).toBe(100)
  })

  it('an enrollment the engine stamped complete counts as done even when a task was added later', () => {
    const p = personProgress(CORE, [track('team-a-welcome', 3, 2, { completedAt: '2026-12-15T00:00:00Z' }), track('team-b-member', 2, 0), track('team-c-space', 2, 0)], NOW)
    expect(p.tracks[0]).toMatchObject({ state: 'done', percent: 100, done: 3, total: 3 })
  })

  it('assigned but the tasks are not loaded: says so and offers no task', () => {
    const empty: TrackFacts[] = CORE.map((slug) => ({ slug, blocks: null, enrollment: null, done: [] }))
    const p = personProgress(CORE, empty, NOW)
    expect(p.stage).toBe('unloaded')
    expect(p.current).toBeNull()
    expect(p.tracks.every((t) => t.state === 'unloaded' && t.reason)).toBe(true)
    // A Journey that exists with no tasks in it is the same thing.
    expect(personProgress(CORE, CORE.map((slug) => ({ slug, blocks: [], enrollment: null, done: [] })), NOW).stage).toBe('unloaded')
    // And a track the loader returned nothing for at all.
    expect(personProgress(CORE, [], NOW).stage).toBe('unloaded')
  })

  it('tasks loaded but the person is not enrolled: nothing assigned, no task', () => {
    const p = personProgress(CORE, CORE.map((s) => track(s, 2, 0, { enrolled: false })), NOW)
    expect(p.stage).toBe('none')
    expect(p.current).toBeNull()
    expect(p.daysStuck).toBeNull()
    expect(p.tracks[0].state).toBe('unassigned')
  })

  it('counts whole days since the last check-off, or since enrollment when there is none', () => {
    const fresh = personProgress(CORE, CORE.map((s) => track(s, 2, 0)), NOW)
    expect(fresh.lastCheckOffAt).toBeNull()
    expect(fresh.daysStuck).toBe(6)
    const ticked = personProgress(CORE, [track('team-a-welcome', 2, 1), track('team-b-member', 2, 0), track('team-c-space', 2, 0)], NOW)
    expect(ticked.lastCheckOffAt).toBe('2026-12-14T13:00:00.000Z')
    expect(ticked.daysStuck).toBe(5)
    const today = personProgress(CORE, CORE.map((s) => track(s, 2, 0)), new Date('2026-12-15T11:59:00Z'))
    expect(today.daysStuck).toBe(0)
  })

  it('ignores facts for a track the person is not assigned, and keeps TRACKS order', () => {
    const p = personProgress(CORE, [track('team-l1-hosting', 2, 2), track('team-c-space', 2, 0), track('team-a-welcome', 2, 0), track('team-b-member', 2, 0)], NOW)
    expect(p.tracks.map((t) => t.code)).toEqual(['A', 'B', 'C'])
  })
})

const row = (name: string, tracks: TrackFacts[], now = NOW): TeamOnboardingRow => ({ profileId: name, name, handle: null, avatarUrl: null, progress: personProgress(CORE, tracks, now) })

describe('the Janitor read', () => {
  const stuck6 = row('Zed', CORE.map((s) => track(s, 2, 0)))
  const stuck5 = row('Amy', [track('team-a-welcome', 2, 1), track('team-b-member', 2, 0), track('team-c-space', 2, 0)])
  const fresh = row('Bo', CORE.map((s) => track(s, 2, 0)), new Date('2026-12-15T12:00:00Z'))
  const done = row('Cy', CORE.map((s) => track(s, 2, 2)))

  it('puts the most stuck first, and people with nothing to be stuck on last', () => {
    expect(stuckFirst([done, fresh, stuck5, stuck6]).map((r) => r.name)).toEqual(['Zed', 'Amy', 'Bo', 'Cy'])
  })

  it(`lists only people stuck ${STUCK_DAYS} days or more`, () => {
    expect(fresh.progress.daysStuck).toBe(1)
    expect(stuckPeople([done, fresh, stuck5, stuck6]).map((r) => r.name)).toEqual(['Zed', 'Amy'])
    const edge = row('Di', CORE.map((s) => track(s, 2, 0)), new Date(Date.parse(START) + STUCK_DAYS * 86_400_000))
    expect(stuckPeople([edge]).length).toBe(1)
  })
})

describe('signInLanding', () => {
  const plain = { hasExplicitNext: false, claimLanding: false }
  it('core open and nothing asked for lands on Your onboarding', () => {
    expect(signInLanding({ ...plain, stage: 'core' })).toBe(ONBOARDING_HOME)
  })
  it('an asked-for destination wins', () => {
    expect(signInLanding({ ...plain, hasExplicitNext: true, stage: 'core' })).toBeNull()
  })
  it('a claimed seat or a just-bought Journey wins', () => {
    expect(signInLanding({ ...plain, claimLanding: true, stage: 'core' })).toBeNull()
  })
  it('core done, all done, nothing assigned, not loaded, not on the Team or a failed read change nothing', () => {
    for (const stage of ['layers', 'done', 'none', 'unloaded', null] as const) expect(signInLanding({ ...plain, stage })).toBeNull()
  })
})
