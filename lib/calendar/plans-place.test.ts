import { describe, expect, it } from 'vitest'
import { PLAN_TARGETS } from './plans'
import { buildBoard } from './planner/board'
import type { PlannerData, PlannerPlan } from './planner/types'
import {
  PLAN_KIND_FILTERS,
  PROJECT_CATEGORIES,
  categoryTarget,
  projectCategory,
  filterColumns,
  foldPastPencils,
  matchesPlanKind,
  planKindFilter,
  planKindLabel,
  plansPlaceHref,
  matchesProjectSearch,
  needsADate,
  projectShape,
  plansView, needsDeals } from './plans-place'

describe('the kind chips', () => {
  // Owner 2026-12-01: "Deals are just a thing you can do with Projects": the client kind reads Deals.
  // Owner 2026-12-01: "Deals can be a type of project. Event can be another. Feature Request another."
  // Owner 2026-12-01, the simplify audit: four chips. Owner 2026-12-02: "All | To Do | Events | Deals", so
  // every other type sits under To Do.
  // Owner 2026-12-15 card, "Deals in their own saved view": the first chip is the team's own Projects, and
  // a deal shows under Deals alone.
  it('read Projects, To Do, Events, Deals', () => {
    expect(PLAN_KIND_FILTERS.map((f) => f.label)).toEqual(['Projects', 'To Do', 'Events', 'Deals'])
  })

  it('put every stored target kind under exactly one chip besides All', () => {
    for (const kind of PLAN_TARGETS) {
      const under = PLAN_KIND_FILTERS.filter((f) => f.key !== 'all' && matchesPlanKind(kind, f.key))
      expect(under, kind).toHaveLength(1)
    }
  })

  it('map the real target_kind values', () => {
    expect(matchesPlanKind('event', 'events')).toBe(true)
    expect(matchesPlanKind('program', 'todo')).toBe(true)
    expect(matchesPlanKind('journey', 'todo')).toBe(true)
    expect(matchesPlanKind('feature', 'todo')).toBe(true)
    expect(matchesPlanKind('client', 'clients')).toBe(true)
    expect(matchesPlanKind('maintenance', 'todo')).toBe(true)
    expect(matchesPlanKind('maintenance', 'events')).toBe(false)
    expect(matchesPlanKind('anything', 'all')).toBe(true)
    expect(matchesPlanKind('event', 'all')).toBe(true)
    expect(matchesPlanKind('client', 'all')).toBe(false)
    expect(planKindLabel('maintenance')).toBe('Upkeep')
    expect(planKindLabel('journey')).toBe('Journey')
    expect(planKindLabel('feature')).toBe('Feature request')
  })

  it('fall back to All and the List for anything a link made up, retired views included', () => {
    expect(planKindFilter('nope')).toBe('all')
    expect(planKindFilter('clients')).toBe('clients')
    expect(planKindFilter('upkeep')).toBe('todo')
    expect(planKindFilter('features')).toBe('todo')
    expect(planKindFilter('other')).toBe('todo')
    expect(plansView('nope')).toBe('list')
    expect(plansView('board')).toBe('board')
    expect(plansView('messages')).toBe('messages')
    expect(plansView('templates')).toBe('list')
    // Owner 2026-12-15: the Timeline is a view again.
    expect(plansView('timeline')).toBe('timeline')
  })
})

describe('a project category', () => {
  // Owner 2026-12-02: "I need to be able to categorize each project."
  it('reads To Do, Events or Deals from the stored type', () => {
    expect(PROJECT_CATEGORIES.map((c) => c.label)).toEqual(['To Do', 'Events', 'Deals'])
    expect(projectCategory('event')).toBe('events')
    expect(projectCategory('client')).toBe('clients')
    expect(projectCategory('program')).toBe('todo')
    expect(projectCategory('whatever')).toBe('todo')
  })
  it('stores the plain type of the category, and keeps a type already in it', () => {
    expect(categoryTarget('todo', 'event')).toBe('general')
    expect(categoryTarget('todo', 'program')).toBe('program')
    expect(categoryTarget('events', 'general')).toBe('event')
    expect(categoryTarget('clients', 'event')).toBe('client')
    expect(categoryTarget('all', 'event')).toBeNull()
  })
})

describe('the search box', () => {
  it('keeps a title that holds what was typed, whatever the case, and everything when blank', () => {
    expect(matchesProjectSearch('Spring retreat', 'RETREAT')).toBe(true)
    expect(matchesProjectSearch('Spring retreat', 'roof')).toBe(false)
    expect(matchesProjectSearch('Spring retreat', '  ')).toBe(true)
  })
})

describe('Needs a date', () => {
  // Owner 2026-12-01 card: "Owner required, date nudged".
  const card = { stage: 'planning', nextDate: null }
  it('names a live project with no due day and no date of its own', () => {
    expect(needsADate(card, { dueOn: null, status: 'on_track' })).toBe(true)
  })
  it('leaves out a project with a due day, a date, or nothing left to do', () => {
    expect(needsADate(card, { dueOn: '2026-12-20', status: 'on_track' })).toBe(false)
    expect(needsADate({ stage: 'planning', nextDate: '2026-12-11' }, { dueOn: null })).toBe(false)
    expect(needsADate(card, { dueOn: null, status: 'done' })).toBe(false)
    expect(needsADate(card, { dueOn: null, status: 'deferred' })).toBe(false)
    expect(needsADate({ stage: 'cancelled', nextDate: null }, { dueOn: null })).toBe(false)
    expect(needsADate(card, { dueOn: null, archivedAt: '2026-11-01T00:00:00Z' })).toBe(false)
    expect(needsADate(card, null)).toBe(false)
  })
})

describe('the board columns', () => {
  const today = '2026-11-29'
  const plan = (o: Partial<PlannerPlan> & { id: string }): PlannerPlan => ({
    title: o.id, stage: 'pencil', target: 'Event', team: [], spaces: [{ id: 's', role: 'Host', status: 'accepted' }], ...o,
  })
  const data: PlannerData = {
    plans: [plan({ id: 'old' }), plan({ id: 'live' }), plan({ id: 'fix', target: 'Maintenance', stage: 'planning' })],
    items: [
      { id: 'a', title: 'a', kind: 'pencil', date: '2026-10-01', startMin: null, durMin: 60, plan: 'old' },
      { id: 'b', title: 'b', kind: 'pencil', date: '2026-12-10', startMin: null, durMin: 60, plan: 'live' },
      { id: 'c', title: 'c', kind: 'planning', date: '2026-12-11', startMin: null, durMin: 60, plan: 'fix' },
    ],
    tasks: [],
  }
  const columns = buildBoard(data, today, 's')

  it('fold a Pencil whose dates all passed away from the live ones', () => {
    const pencil = columns.find((c) => c.key === 'pencil')!
    const { live, passed } = foldPastPencils(pencil.cards)
    expect(live.map((c) => c.id)).toEqual(['live'])
    expect(passed.map((c) => c.id)).toEqual(['old'])
  })

  it('keep only the Plans the chip names', () => {
    const kinds = { old: 'event', live: 'event', fix: 'maintenance' }
    const todo = filterColumns(columns, kinds, 'todo')
    expect(todo.flatMap((c) => c.cards.map((x) => x.id))).toEqual(['fix'])
    expect(filterColumns(columns, kinds, 'all').flatMap((c) => c.cards).length).toBe(3)
  })
})

describe('the address', () => {
  it('leaves the defaults out and carries an open Plan', () => {
    expect(plansPlaceHref('meld')).toBe('/spaces/meld/settings/plans')
    expect(plansPlaceHref('meld', { view: 'list', kind: 'all' })).toBe('/spaces/meld/settings/plans')
    expect(plansPlaceHref('meld', { view: 'board', kind: 'clients', plan: 'p1' })).toBe('/spaces/meld/settings/plans?view=board&kind=clients&plan=p1')
  })
})

describe('projectShape: the type decides what the project drawer shows (SCAN-1504)', () => {
  it('reads a deal as a deal, whatever type carries it', () => {
    expect(projectShape('client', false)).toBe('deal')
    expect(projectShape('event', true)).toBe('deal')
    expect(projectShape('general', true)).toBe('deal')
  })
  it('gives dates and readiness to what becomes a Production', () => {
    for (const t of ['event', 'program', 'journey']) expect(projectShape(t, false)).toBe('event')
  })
  it('keeps every other project to the plain page', () => {
    for (const t of ['maintenance', 'feature', 'general', 'something-new']) expect(projectShape(t, false)).toBe('simple')
  })
})

describe('needsDeals (LIVE-4045)', () => {
  it('is false on the plain view and the other chips, true for Deals, Messages and an open project or deal', () => {
    expect([needsDeals({}), needsDeals({ kind: 'events' }), needsDeals({ kind: 'todo', view: 'board' })]).toEqual([false, false, false])
    expect([needsDeals({ kind: 'clients' }), needsDeals({ kind: 'deals' }), needsDeals({ view: 'messages' }), needsDeals({ plan: 'p' }), needsDeals({ deal: 'd' })]).toEqual([true, true, true, true, true])
  })
})
