import { expect, it, vi } from 'vitest'
import { saveConsentScope } from './actions'
import { manageMyMemory } from './memory-actions'

const store = vi.hoisted(() => ({ loggedIn: false, revalidate: vi.fn(), record: vi.fn(), review: vi.fn(), revise: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: store.revalidate }))
vi.mock('@/lib/consent/consent', () => ({ recordConsent: store.record }))
vi.mock('@/lib/ai/memory', () => ({ reviewMyMemory: store.review, reviseMyMemory: store.revise }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({
  auth: { getUser: async () => ({ data: { user: store.loggedIn ? { id: 'auth' } : null } }) },
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 'owner' } }) }) }) }),
}) }))

it('requires a session and ignores caller-supplied account identity', async () => {
  store.loggedIn = false
  store.revalidate.mockClear()
  const request = { kind: 'clear', revision: 'one', profileId: 'other' } as const
  expect(await manageMyMemory(request)).toHaveProperty('error')
  expect(store.revise).not.toHaveBeenCalled()
  expect(store.revalidate).not.toHaveBeenCalled()
  store.loggedIn = true
  store.revise.mockResolvedValue({ ok: true })
  store.review.mockResolvedValue(null)
  expect(await manageMyMemory(request)).toEqual({ data: null })
  expect(store.revise).toHaveBeenCalledWith('owner', request)
  expect(store.review).toHaveBeenCalledWith('owner')
  expect(store.revalidate).toHaveBeenCalledWith('/feed')
  expect(store.revalidate).toHaveBeenCalledWith('/settings')
  store.revalidate.mockClear()
  await manageMyMemory()
  expect(store.revalidate).not.toHaveBeenCalled()
})

it('invalidates the welcome after a committed memory choice only', async () => {
  store.loggedIn = true
  store.revalidate.mockClear()
  store.record.mockRejectedValueOnce(new Error('unavailable'))
  expect(await saveConsentScope('ai_memory', false)).toHaveProperty('error')
  expect(store.revalidate).not.toHaveBeenCalled()
  await saveConsentScope('analytics', false)
  expect(store.revalidate).not.toHaveBeenCalledWith('/feed')
  await saveConsentScope('ai_memory', false)
  expect(store.record).toHaveBeenLastCalledWith('owner', 'ai_memory', false, 'member')
  expect(store.revalidate).toHaveBeenCalledWith('/feed')
})
