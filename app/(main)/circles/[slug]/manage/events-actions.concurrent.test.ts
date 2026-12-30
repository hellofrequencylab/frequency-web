import { afterEach, expect, it, vi } from 'vitest'
import { attachEventToCircleAction } from './events-actions'
import { belongsToCircle } from '@/lib/events/circle-upcoming'

const db = vi.hoisted(() => ({ from: vi.fn(), audit: vi.fn(), refresh: vi.fn(), canEdit: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(url)
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: db.refresh }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'member' }))
vi.mock('@/lib/core/load-capabilities', () => ({
  getCircleCapabilities: async () => new Set(['circle.editSettings']),
  getEventCapabilities: db.canEdit,
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: db.from }) }))
vi.mock('@/lib/circles/store', () => ({ spaceIdForCircle: async () => 'studio' }))

afterEach(() => vi.resetAllMocks())

// A local table double applies the actual query predicates to a row changed after the initial read.
function run(concurrent: Record<string, unknown> = {}, allowed = true) {
  const original = {
    id: 'event',
    slug: 'class',
    title: 'Class',
    location: null,
    hide_address: false,
    starts_at: new Date(Date.now() + 86400000).toISOString(),
    status: 'published',
    is_cancelled: false,
    scope_type: 'local',
    scope_id: 'town',
    scope_circle_id: null,
    space_id: null,
  }
  const row = { ...original, ...concurrent }
  db.canEdit.mockResolvedValue(new Set(allowed ? ['event.editSettings'] : []))
  db.audit.mockResolvedValue({})
  db.from.mockImplementation((name: string) => {
    if (name === 'event_placement_requests') return { insert: db.audit }
    if (name !== 'events')
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }
    let patch: Record<string, unknown> | undefined
    let matched = true
    const test = (key: keyof typeof row, value: unknown) => {
      if (row[key] !== value) matched = false
      return query
    }
    const result = () => {
      if (patch && matched) Object.assign(row, patch)
      return { data: patch ? (matched ? row : null) : original, error: null }
    }
    const query = {
      select: () => query,
      eq: test,
      is: test,
      update: (fields: Record<string, unknown>) => {
        patch = fields
        return query
      },
      gte: (key: 'starts_at', lower: string) => {
        if (row[key] < lower) matched = false
        return query
      },
      maybeSingle: async () => result(),
      then: (resolve: (value: unknown) => void) => resolve(result()),
    }
    return query
  })
  const form = new FormData()
  form.set('eventId', 'event')
  return { row, action: attachEventToCircleAction('club', 'club', form) }
}

it('places the upcoming event on the Circle and its Space, audits once, and refreshes the public surfaces', async () => {
  const { row, action } = run()
  await expect(action).rejects.toThrow('&saved=1')
  expect(belongsToCircle(row, 'club')).toBe(true)
  expect(row.space_id).toBe('studio')
  expect(db.audit).toHaveBeenCalledTimes(1)
  expect(db.refresh).toHaveBeenCalledWith('/circles/club')
  expect(db.refresh).toHaveBeenCalledWith('/events/class')
})

it.each([
  { is_cancelled: true },
  { status: 'draft' },
  { scope_circle_id: 'another' },
  { space_id: 'other' },
  { starts_at: '2020-01-01T00:00:00.000Z' },
])('rejects a concurrent change %j without overwriting it or recording success', async (change) => {
  const { row, action } = run(change)
  await expect(action).rejects.toThrow('&error=ineligible')
  expect(row).toMatchObject(change)
  expect(row.scope_id).toBe('town')
  expect(db.audit).not.toHaveBeenCalled()
  expect(db.refresh).not.toHaveBeenCalled()
})

it('declines a Circle manager who cannot edit the event', async () => {
  await expect(run({}, false).action).rejects.toThrow('&error=denied')
  expect(db.from).not.toHaveBeenCalled()
})
