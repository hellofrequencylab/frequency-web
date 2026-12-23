import { beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ me: { id: 'dana' } as { id: string } | null, edit: true, kind: 'meeting', made: new Set<string>(), activity: vi.fn(), create: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => m.me }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: async () => ({ id: 's', ownerProfileId: 'dana' }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({ canEditProfile: m.edit, role: 'admin' }) }))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: () => true }))
vi.mock('@/lib/spaces/membership', () => ({ listSpaceMembers: async () => [] }))
vi.mock('@/lib/calendar/entries-store', () => ({ getCalendarEntryRow: async () => ({ id: ID, kind: m.kind, title: 'Weekly', notes: '- [ ] Dana: book the room', starts_at: '2026-12-01T10:00:00Z', plan_id: null }) }))
vi.mock('@/lib/calendar/plan-comments-store', () => ({ resolveCommentAuthors: async () => new Map([['dana', 'Dana']]) }))
vi.mock('@/lib/calendar/plan-activity-store', () => ({ recordPlanActivity: m.activity }))
vi.mock('@/lib/crm/tasks', () => ({ createTask: m.create }))
import { acceptMeetingTodos, proposeMeetingTodos } from './meeting-actions'

const ID = '00000000-0000-4000-8000-000000000001'
const LINE = { title: 'Book the room', assigneeProfileId: 'stranger', dueDay: '2026-12-04' }
beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(m, { me: { id: 'dana' }, edit: true, kind: 'meeting', made: new Set() })
  // createTask's own `once` rule: the same to-do sent again answers with the one already saved.
  m.create.mockImplementation(async (input: { title: string; once?: boolean }) => {
    const repeated = input.once && m.made.has(input.title)
    m.made.add(input.title)
    return { id: input.title, ...(repeated ? { repeated: true } : {}) }
  })
})

it('reading the notes writes nothing; accepting twice files one to-do and one line of history', async () => {
  expect(await proposeMeetingTodos('lake', ID)).toMatchObject({ data: { todos: [{ assigneeProfileId: 'dana' }] } })
  expect(m.create).not.toHaveBeenCalled()
  for (let i = 0; i < 2; i++) expect(await acceptMeetingTodos('lake', ID, [LINE])).toEqual({ data: { added: 1 } })
  expect(m.create).toHaveBeenCalledWith(expect.objectContaining({ once: true, assigneeProfileId: null }), 's')
  expect(m.activity).toHaveBeenCalledTimes(1)
})
it('refuses someone who cannot edit the calendar, and a date that is not a meeting', async () => {
  m.edit = false
  expect(await acceptMeetingTodos('lake', ID, [LINE])).toHaveProperty('error')
  m.edit = true; m.kind = 'private'
  expect(await acceptMeetingTodos('lake', ID, [LINE])).toHaveProperty('error')
  expect(m.create).not.toHaveBeenCalled()
})
