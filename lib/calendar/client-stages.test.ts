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
import { buildBoard } from './planner/board'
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

// Owner 2026-12-01, "One board for everything": deals sit on the one project board, in the column
// their own stage matches, and carry that stage on the card.
describe('deals on the one board', () => {
  const d = data([
    plan({ id: 'gala', stage: 'production' }),
    plan({ id: 'possum', stage: 'production', target: 'Deal', targetKind: 'client', clientStage: 'client_launch' }),
    plan({ id: 'otter', target: 'Deal', targetKind: 'client' }),
    plan({ id: 'gone', target: 'Deal', targetKind: 'client', clientStage: 'client_running', stage: 'cancelled' }),
  ])

  it('puts every project, deals included, on the same columns', () => {
    const cols = buildBoard(d, today, 's')
    const where = Object.fromEntries(cols.flatMap((c) => c.cards.map((x) => [x.id, c.key])))
    expect(where).toEqual({ gala: 'production', possum: 'production', otter: 'planning', gone: 'cancelled' })
    expect(cols.flatMap((c) => c.cards).find((x) => x.id === 'possum')?.clientStage).toBe('client_launch')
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
  it('puts a client Plan in the column its own stage matches, and carries its client stage', () => {
    const client = mapPlanRow(row({ stage: 'client_running' }))
    const archived = mapPlanRow(row({ id: 'p2', archived_at: '2026-11-29T00:00:00Z' }))
    const { plans } = adaptCalendar({ ownSpaceId: 's', events: [], plans: [client, archived], todos: [] })
    expect(plans[0]).toMatchObject({ stage: 'production', targetKind: 'client', clientStage: 'client_running' })
    expect(plans[1].stage).toBe('cancelled')
  })
})
