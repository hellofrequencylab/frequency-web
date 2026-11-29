import { describe, expect, it } from 'vitest'
import {
  CLIENT_STAGES,
  CLIENT_STAGE_START,
  clientStage,
  clientStageLabel,
  clientStageOf,
  isClientPlan,
  mapPlanRow,
  nextClientStageWrite,
  planPublishLag,
  planStageLabel,
} from './plans'
import { boardFor, splitClientCards } from './plans-place'
import { buildBoard, buildClientBoard } from './planner/board'
import { adaptCalendar } from './planner/adapters'
import { needsYou } from './planner/needs-you'
import type { PlannerData, PlannerPlan } from './planner/types'

// SCAN-1405: a client Plan moves through client stages, not event steps.

const row = (o: Partial<Parameters<typeof mapPlanRow>[0]> = {}) => ({
  id: 'p1',
  space_id: 's',
  title: 'Awesome Possum: Founding Year',
  stage: 'plan',
  notes: null,
  links: [],
  files: [],
  target_kind: 'client',
  playbook_id: null,
  owner_profile_id: null,
  created_by: null,
  archived_at: null,
  created_at: '2026-11-29T00:00:00Z',
  updated_at: '2026-11-29T00:00:00Z',
  ...o,
})

describe('client stages', () => {
  it('run Setup, Launch, Running, Done, each with its own stored value', () => {
    expect(CLIENT_STAGES.map((s) => s.label)).toEqual(['Setup', 'Launch', 'Running', 'Done'])
    expect(CLIENT_STAGES.map((s) => s.key)).toEqual(['client_setup', 'client_launch', 'client_running', 'client_done'])
    expect(CLIENT_STAGE_START).toBe('client_setup')
  })

  it('names a client stage and nothing else', () => {
    expect(clientStage('client_launch')).toBe('client_launch')
    expect(clientStage('plan')).toBeNull()
    expect(clientStage(null)).toBeNull()
    expect(clientStageLabel('client_running')).toBe('Running')
    expect(planStageLabel('client_done')).toBe('Done')
    expect(planStageLabel('plan')).toBe('Planning')
  })

  it('reads an event step stored on a client Plan as Setup, never as the event step', () => {
    expect(clientStageOf('plan')).toBe('client_setup')
    expect(clientStageOf('production')).toBe('client_setup')
    expect(clientStageOf(undefined)).toBe('client_setup')
    expect(clientStageOf('client_running')).toBe('client_running')
  })

  it('maps a client row with its client stage and keeps the event stage neutral', () => {
    const p = mapPlanRow(row({ stage: 'client_launch' }))
    expect(p.clientStage).toBe('client_launch')
    expect(p.stage).toBe('plan')
    expect(isClientPlan(p)).toBe(true)
    const legacy = mapPlanRow(row({ stage: 'plan' }))
    expect(legacy.clientStage).toBe('client_setup')
    const event = mapPlanRow(row({ target_kind: 'event', stage: 'production' }))
    expect(event.clientStage).toBeNull()
    expect(isClientPlan(event)).toBe(false)
  })

  it('writes a client stage only when a person picked a different one', () => {
    expect(nextClientStageWrite('client_launch', 'client_setup')).toBe('client_launch')
    expect(nextClientStageWrite('client_setup', 'client_setup')).toBeNull()
    expect(nextClientStageWrite('client_setup', null)).toBeNull()
    expect(nextClientStageWrite('production', 'client_setup')).toBeNull()
    expect(nextClientStageWrite(undefined, 'client_running')).toBeNull()
  })

  it('never tells a client Plan to catch up to Production', () => {
    expect(planPublishLag({ stage: 'plan', hasPublishedEvent: true, targetKind: 'client' })).toBeNull()
    expect(planPublishLag({ stage: 'plan', hasPublishedEvent: true, targetKind: 'event' })).not.toBeNull()
  })
})

const today = '2026-11-29'
const plan = (o: Partial<PlannerPlan> & { id: string }): PlannerPlan => ({
  title: o.id,
  stage: 'planning',
  target: 'Event',
  team: [],
  spaces: [{ id: 's', role: 'Host', status: 'accepted' }],
  ...o,
})
const data = (plans: PlannerPlan[]): PlannerData => ({ items: [], tasks: [], plans })

describe('the client board', () => {
  const d = data([
    plan({ id: 'gala', stage: 'production' }),
    plan({ id: 'possum', target: 'Client', targetKind: 'client', clientStage: 'client_launch' }),
    plan({ id: 'otter', target: 'Client', targetKind: 'client' }),
    plan({ id: 'gone', target: 'Client', targetKind: 'client', clientStage: 'client_running', stage: 'cancelled' }),
  ])

  it('draws four client columns holding only the live client Plans', () => {
    const cols = buildClientBoard(d, today, 's')
    expect(cols.map((c) => c.label)).toEqual(['Setup', 'Launch', 'Running', 'Done'])
    expect(cols.map((c) => c.cards.map((x) => x.id))).toEqual([['otter'], ['possum'], [], []])
    expect(cols[1].cards[0].clientStage).toBe('client_launch')
  })

  it('takes the live client Plans off the event board when they have their own', () => {
    const { shown, clients } = splitClientCards(buildBoard(d, today, 's'), buildClientBoard(d, today, 's'))
    const ids = shown.flatMap((c) => c.cards.map((x) => x.id))
    expect(ids).toContain('gala')
    expect(ids).toContain('gone')
    expect(ids).not.toContain('possum')
    expect(clients).toHaveLength(4)
    expect(splitClientCards(buildBoard(d, today, 's'), []).shown.flatMap((c) => c.cards)).toHaveLength(4)
  })

  it('draws the client board under the Clients chip only', () => {
    expect(boardFor('clients', { event: 'e', client: 'c' })).toBe('c')
    expect(boardFor('all', { event: 'e', client: 'c' })).toBe('e')
    expect(boardFor('events', { event: 'e', client: 'c' })).toBe('e')
  })
})

describe('needs you', () => {
  it('never asks to publish a client Plan', () => {
    const d = data([
      plan({ id: 'gala', stage: 'production' }),
      plan({ id: 'possum', stage: 'production', target: 'Client', targetKind: 'client', clientStage: 'client_launch' }),
    ])
    const ids = needsYou(d, today, 's').map((e) => e.id)
    expect(ids).toContain('pub-gala')
    expect(ids).not.toContain('pub-possum')
  })
})

describe('the planner adapter', () => {
  it('never moves a client Plan onto an event step, and carries its client stage', () => {
    const client = mapPlanRow(row({ stage: 'client_running' }))
    const archived = mapPlanRow(row({ id: 'p2', archived_at: '2026-11-29T00:00:00Z' }))
    const { plans } = adaptCalendar({ ownSpaceId: 's', events: [], plans: [client, archived], todos: [] })
    expect(plans[0]).toMatchObject({ stage: 'planning', targetKind: 'client', clientStage: 'client_running' })
    expect(plans[1].stage).toBe('cancelled')
  })
})
