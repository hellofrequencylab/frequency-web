import { beforeEach, describe, expect, it, vi } from 'vitest'

// WHO MAY DO WHAT ON TO-DOS (Projects redesign build brief, step 6). crm_tasks is written through the
// service role, so these doors are the lock: the team moves and adds anything in its Space; a
// Collaborator adds only to a project they can read, to their own name, and moves only their own.

const state = vi.hoisted(() => ({
  caps: { canEditProfile: true, role: 'editor' as string | null },
  readablePlans: new Set<string>(['11111111-1111-4111-8111-111111111111']),
  task: null as null | { id: string; title: string; assigneeProfileId: string | null; planId: string | null },
}))
const tasks = vi.hoisted(() => ({
  createTask: vi.fn(async (): Promise<{ id: string; repeated?: true }> => ({ id: 'new' })),
  getTaskInScope: vi.fn(async () => state.task),
  getTaskInPlans: vi.fn(async () => null),
  setTaskLabelsInScope: vi.fn(async () => true),
  updateTaskStatusInScope: vi.fn(async () => true),
  updateTaskStatusInPlans: vi.fn(async () => true),
}))
const members = vi.hoisted(() => ({ addCollaboratorAssignee: vi.fn(async () => true) }))
const shared = vi.hoisted(() => ({ listSharedPlanIds: vi.fn(async () => ['shared-plan']) }))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'me' }) }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: async () => ({ id: 's1', slug: 'meld', timeZone: 'UTC' }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => state.caps }))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: (_s: unknown, _f: string, role: string | null) => role === 'admin' || role === 'editor' }))
vi.mock('@/lib/spaces/content-data', () => ({
  getSpaceTeam: async () => [
    { profileId: 'me', name: 'Sam Lee', handle: 'sam' },
    { profileId: 'u2', name: 'Emily Ross', handle: 'emily' },
  ],
}))
vi.mock('@/lib/calendar/plans-store', () => ({
  getSpacePlan: async (_space: string, id: string) => (state.readablePlans.has(id) ? { id } : null),
  listSharedPlanIds: shared.listSharedPlanIds,
}))
vi.mock('@/lib/calendar/plan-members-store', () => members)
vi.mock('@/lib/calendar/plan-activity-store', () => ({ recordPlanActivity: vi.fn(async () => undefined) }))
vi.mock('@/lib/crm/tasks', () => tasks)

import { recordPlanActivity } from '@/lib/calendar/plan-activity-store'
import { quickAddTodo, setTodoLabels, setTodoStatus } from './actions'

const PLAN = '11111111-1111-4111-8111-111111111111'
const HIDDEN = '22222222-2222-4222-8222-222222222222'
const TASK = '33333333-3333-4333-8333-333333333333'

beforeEach(() => {
  state.caps = { canEditProfile: true, role: 'editor' }
  state.task = { id: TASK, title: 'Call venue', assigneeProfileId: 'me', planId: PLAN }
  for (const m of [...Object.values(tasks), members.addCollaboratorAssignee, shared.listSharedPlanIds]) m.mockClear()
})
const asCollaborator = () => {
  state.caps = { canEditProfile: false, role: 'viewer' }
}

describe('the team on To-dos', () => {
  it('adds a loose to-do for a teammate it names', async () => {
    expect(await quickAddTodo('meld', 'Call venue @emily', null)).toEqual({ data: { id: 'new' } })
    expect(tasks.createTask).toHaveBeenCalledWith(expect.objectContaining({ title: 'Call venue', assigneeProfileId: 'u2', planId: null }), 's1')
  })

  it('answers a repeated add as saved, without telling the project twice', async () => {
    vi.mocked(recordPlanActivity).mockClear()
    tasks.createTask.mockResolvedValueOnce({ id: 'new' }).mockResolvedValueOnce({ id: 'new', repeated: true })
    expect(await quickAddTodo('meld', 'Call venue @emily', PLAN)).toEqual({ data: { id: 'new' } })
    expect(await quickAddTodo('meld', 'Call venue @emily', PLAN)).toEqual({ data: { id: 'new' } })
    expect(recordPlanActivity).toHaveBeenCalledTimes(1)
    expect(members.addCollaboratorAssignee).toHaveBeenCalledTimes(1)
  })

  it('moves a teammate\'s to-do', async () => {
    state.task = { id: TASK, title: 'Call venue', assigneeProfileId: 'u2', planId: PLAN }
    expect('error' in (await setTodoStatus('meld', TASK, 'done'))).toBe(false)
    expect(tasks.updateTaskStatusInScope).toHaveBeenCalledWith(TASK, 'done', { spaceId: 's1' })
  })
})

describe('a Collaborator on To-dos', () => {
  beforeEach(asCollaborator)

  it('adds a to-do to a project they are on, to their own name, whoever the line names', async () => {
    expect(await quickAddTodo('meld', 'Call venue @emily', PLAN)).toEqual({ data: { id: 'new' } })
    expect(tasks.createTask).toHaveBeenCalledWith(expect.objectContaining({ assigneeProfileId: 'me', planId: PLAN }), 's1')
    expect(members.addCollaboratorAssignee).not.toHaveBeenCalled()
  })

  it('cannot add a loose to-do, or one on a project they cannot read', async () => {
    expect(await quickAddTodo('meld', 'Call venue', null)).toEqual({ error: 'Pick one of your projects for this to-do.' })
    expect(await quickAddTodo('meld', 'Call venue', HIDDEN)).toEqual({ error: 'That project no longer exists.' })
    expect(tasks.createTask).not.toHaveBeenCalled()
  })

  it('moves their own to-do', async () => {
    expect('error' in (await setTodoStatus('meld', TASK, 'doing'))).toBe(false)
    expect(tasks.updateTaskStatusInScope).toHaveBeenCalledWith(TASK, 'doing', { spaceId: 's1' })
  })

  it('cannot move someone else\'s to-do, a loose one, or one on a project they cannot read', async () => {
    state.task = { id: TASK, title: 'Call venue', assigneeProfileId: 'u2', planId: PLAN }
    expect(await setTodoStatus('meld', TASK, 'done')).toEqual({ error: 'That to-do belongs to someone else.' })
    state.task = { id: TASK, title: 'Call venue', assigneeProfileId: 'me', planId: null }
    expect('error' in (await setTodoStatus('meld', TASK, 'done'))).toBe(true)
    state.task = { id: TASK, title: 'Call venue', assigneeProfileId: 'me', planId: HIDDEN }
    expect('error' in (await setTodoStatus('meld', TASK, 'done'))).toBe(true)
    expect(tasks.updateTaskStatusInScope).not.toHaveBeenCalled()
  })

  it('never reaches a project shared in from another Space', async () => {
    tasks.updateTaskStatusInScope.mockResolvedValueOnce(false)
    expect('error' in (await setTodoStatus('meld', TASK, 'done'))).toBe(true)
    expect(shared.listSharedPlanIds).not.toHaveBeenCalled()
    expect(tasks.updateTaskStatusInPlans).not.toHaveBeenCalled()
  })

  it('cannot set labels', async () => {
    expect(await setTodoLabels('meld', TASK, ['x'])).toEqual({ error: 'You do not have access to this Space.' })
    expect(tasks.setTaskLabelsInScope).not.toHaveBeenCalled()
  })
})

describe('someone with no seat', () => {
  it('is refused at every door', async () => {
    state.caps = { canEditProfile: false, role: null }
    expect('error' in (await quickAddTodo('meld', 'Call venue', PLAN))).toBe(true)
    expect('error' in (await setTodoStatus('meld', TASK, 'done'))).toBe(true)
    expect(tasks.createTask).not.toHaveBeenCalled()
    expect(tasks.updateTaskStatusInScope).not.toHaveBeenCalled()
  })
})
