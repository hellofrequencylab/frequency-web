import { beforeEach, describe, expect, it, vi } from 'vitest'
import { revalidatePath } from 'next/cache'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { recordPlanActivity } from '@/lib/calendar/plan-activity-store'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { enqueue } from '@/lib/queue/outbox'
import { eventInstant } from '@/lib/time/zone'
import { getTaskInScope } from '@/lib/crm/tasks'
import { assignPlanTodo, moveSpaceTodo } from './task-actions'

// Exercise the real action, scoped CRM writes, notification decisions and channel
// renderers. Only the data stores, permissions, gate decision and outbox are fake.
const fixture = vi.hoisted(() => ({
  mockAdmin: vi.fn(),
  task: '11111111-1111-4111-8111-111111111111',
  plan: '22222222-2222-4222-8222-222222222222',
  teammate: '33333333-3333-4333-8333-333333333333',
  owner: '44444444-4444-4444-8444-444444444444',
  host: 'sample-studio', other: 'second-studio',
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: fixture.owner }) }))
vi.mock('@/lib/spaces/store', () => ({
  getVisibleSpaceBySlug: async (slug: string) => ({ id: slug }),
  getSpaceById: async (id: string) => ({ id, slug: id, ownerProfileId: fixture.owner }),
}))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: vi.fn() }))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: vi.fn(() => true) }))
vi.mock('@/lib/calendar/plans-store', () => ({
  listSharedPlanIds: async () => [],
  listPlanShareRows: async () => [],
  getSpacePlan: async (id: string) => id === fixture.host ? { spaceId: id, title: 'Spring class' } : null,
}))
vi.mock('@/lib/calendar/plan-activity-store', () => ({ recordPlanActivity: vi.fn() }))
vi.mock('@/lib/calendar/plan-members-store', () => ({ addCollaboratorAssignee: vi.fn() }))
vi.mock('@/lib/calendar/shared-tasks', () => ({
  assigneeChoicesForPlan: async () => [{ value: fixture.teammate, label: 'Local Member' }, { value: fixture.owner, label: 'Owner' }],
}))
vi.mock('@/lib/spaces/membership', () => ({
  listSpaceMembers: async () => [{ profileId: fixture.teammate, status: 'active', role: 'editor' }],
}))
vi.mock('@/lib/spaces/collaborations', () => ({}))
vi.mock('@/lib/email', () => ({}))
vi.mock('@/lib/notifications/ladder-route', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: fixture.mockAdmin }))
vi.mock('@/lib/queue/outbox', () => ({ enqueue: vi.fn() }))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: vi.fn() }))
vi.mock('@/lib/log', () => ({ log: { warn: vi.fn() } }))

const { task, plan, teammate, owner, host, other } = fixture
const due = (day: string) => day + 'T12:00:00.000Z'
function setup() {
  const row: Record<string, unknown> = {
    id: task, plan_id: plan, space_id: host, title: 'Set the room', assignee_profile_id: owner,
    start_minute: 540, status: 'open', due_at: due('2027-03-13'),
  }
  fixture.mockAdmin.mockReturnValue({
    from: (table: string) => {
      if (table === 'profiles') return { select: () => ({ eq: () => ({ maybeSingle: () => ({ data: { display_name: 'Local Host' } }) }) }) }
      if (table !== 'crm_tasks') throw Error('Unexpected table')
      const where: Record<string, string | null> = {}
      let patch: Record<string, unknown> | undefined
      const read = () => {
        if (!Object.keys(where).every(key => row[key] === where[key])) return { data: [] }
        if (patch) Object.assign(row, patch)
        return { data: [{ ...row }] }
      }
      const query = {
        eq(key: string, value: string) { where[key] = value; return query },
        is(key: string, value: null) { where[key] = value; return query },
        update(next: Record<string, unknown>) { patch = next; return query },
        select() { return patch ? read() : query },
        limit: read,
      }
      return query
    },
  })
  return row
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getSpaceCapabilities).mockResolvedValue({ canEditProfile: true, role: 'owner' } as never)
  vi.mocked(resolveSendGate).mockResolvedValue({ allowed: true, reason: 'ok' } as never)
})

describe('moving and handing over a Space to-do', () => {
  it.each([
    ['2027-03-13', '2027-03-14', 23],
    ['2027-11-06', '2027-11-07', 25],
  ] as const)('holds 9 AM local from %s to %s and alerts only the new assignee', async (from, to, hours) => {
    const row = setup()
    row.due_at = due(from)
    const atNine = (day: string) => eventInstant(day + 'T09:00:00.000Z', 'America/Los_Angeles')!.getTime()
    expect(atNine(to) - atNine(from)).toBe(hours * 3_600_000)
    expect(await moveSpaceTodo(host, task, to)).toEqual({ data: undefined })
    expect(await assignPlanTodo(host, task, teammate)).toEqual({ data: undefined })
    expect(await getTaskInScope(task, host)).toMatchObject({ startMinute: 540, dueAt: due(to), assigneeProfileId: teammate })
    expect(await assignPlanTodo(host, task, teammate)).toEqual({ data: undefined })
    expect(enqueue).toHaveBeenCalledTimes(2)
    expect(enqueue).toHaveBeenCalledWith('push', expect.objectContaining({
      profileId: teammate,
      payload: expect.objectContaining({ url: '/spaces/' + host + '/settings/plans?plan=' + plan, tag: 'plan-assign:' + plan + ':' + task }),
    }))
    expect(enqueue).toHaveBeenCalledWith('inapp', expect.objectContaining({
      type: 'plan_assign', profileId: teammate, actorId: owner, referenceId: plan,
    }))
    expect(recordPlanActivity).toHaveBeenCalledTimes(2)
    expect(revalidatePath).toHaveBeenCalledWith('/spaces/' + host + '/settings/todos')
  })

  it('keeps the bell when push is unavailable and never retries an assignment to send it', async () => {
    setup()
    vi.mocked(enqueue).mockRejectedValueOnce(Error('Synthetic outbox error'))
    expect(await assignPlanTodo(host, task, teammate)).toEqual({ data: undefined })
    expect(enqueue).toHaveBeenCalledWith('inapp', expect.objectContaining({ profileId: teammate }))
    expect(recordPlanActivity).toHaveBeenCalledTimes(1)
  })

  it('respects preferences, self assignment and removal', async () => {
    setup()
    vi.mocked(resolveSendGate).mockResolvedValueOnce({ allowed: false, reason: 'opted_out' } as never)
    await assignPlanTodo(host, task, teammate)
    await assignPlanTodo(host, task, owner)
    await assignPlanTodo(host, task, null)
    expect(enqueue).toHaveBeenCalledExactlyOnceWith('inapp', expect.objectContaining({ profileId: teammate }))
  })

  it('denies a different Space, unknown recipient, impossible date, disabled tool and revoked editor without notifications', async () => {
    const row = setup()
    expect(await assignPlanTodo(other, task, teammate)).toHaveProperty('error')
    expect(await moveSpaceTodo(other, task, '2027-03-14')).toHaveProperty('error')
    expect(await assignPlanTodo(host, task, plan)).toHaveProperty('error')
    expect(await moveSpaceTodo(host, task, '2027-02-29')).toHaveProperty('error')
    vi.mocked(spaceFunctionAccess).mockReturnValueOnce(false)
    expect(await assignPlanTodo(host, task, teammate)).toHaveProperty('error')
    vi.mocked(getSpaceCapabilities).mockResolvedValue({ canEditProfile: false, role: 'viewer' } as never)
    expect(await assignPlanTodo(host, task, teammate)).toHaveProperty('error')
    expect(await moveSpaceTodo(host, task, '2027-03-14')).toHaveProperty('error')
    expect(row).toMatchObject({ due_at: due('2027-03-13'), assignee_profile_id: owner })
    expect(recordPlanActivity).not.toHaveBeenCalled()
    expect(enqueue).not.toHaveBeenCalled()
  })
})

it('refuses stale editing rights before changing a task or notifying anyone', async () => {
  const row = setup()
  vi.mocked(getSpaceCapabilities).mockImplementation(async (_space, _caller, opts) =>
    ({ canEditProfile: !opts?.freshMembership, role: opts?.freshMembership ? 'viewer' : 'editor' }) as never)
  expect(await assignPlanTodo(host, task, teammate)).toHaveProperty('error')
  expect(await moveSpaceTodo(host, task, '2027-03-14')).toHaveProperty('error')
  expect(row).toMatchObject({ due_at: due('2027-03-13'), assignee_profile_id: owner })
  expect(enqueue).not.toHaveBeenCalled()
  expect(recordPlanActivity).not.toHaveBeenCalled()
})

it.each([owner, null])('sends only one notice per channel when clients concurrently hand off from %s', async (from) => {
  const row = setup()
  row.assignee_profile_id = from
  const attempts = await Promise.all([assignPlanTodo(host, task, teammate), assignPlanTodo(host, task, teammate)])
  expect(attempts).toEqual([{ data: undefined }, { data: undefined }])
  expect(row.assignee_profile_id).toBe(teammate)
  expect(recordPlanActivity).toHaveBeenCalledTimes(1)
  expect(enqueue).toHaveBeenCalledTimes(2)
})
