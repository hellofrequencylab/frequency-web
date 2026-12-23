import { beforeEach, expect, it, vi } from 'vitest'

// Who may delete a Space contact, and what they are told (LIVE-4684). What the delete itself keeps and removes
// is proved on a real database in test/local-db/delete_contact_who_wrote.py.

const s = vi.hoisted(() => ({ me: 'me' as string | null, status: 'active', edit: true, crm: true, root: 'root', rpc: vi.fn(), caps: vi.fn(), revalidate: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: s.revalidate }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: s.rpc }) }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => s.me }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => ({ id, status: s.status, plan: 'free' }), loadRootSpaceId: async () => s.root }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: s.caps, autoExecutionAllowed: () => false }))
vi.mock('@/lib/spaces/function-access', () => ({ spaceFunctionAccessLive: async () => s.crm }))
import { deleteSpaceContact } from './delete-contact-actions'

const SPACE = '00000000-0000-4000-8000-000000000011', CONTACT = '00000000-0000-4000-8000-000000000021'
const run = () => deleteSpaceContact(SPACE, 'studio', CONTACT)
beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(s, { me: 'me', status: 'active', edit: true, crm: true, root: 'root' })
  s.caps.mockImplementation(async () => ({ role: 'editor', canEditProfile: s.edit }))
  s.rpc.mockResolvedValue({ data: 'deleted', error: null })
})

it('deletes the contact inside this Space, on the seat the person holds now', async () => {
  expect(await run()).not.toHaveProperty('error')
  expect(s.rpc.mock.calls).toEqual([['delete_space_contact', { p_space_id: SPACE, p_contact_id: CONTACT }]])
  expect(s.caps).toHaveBeenCalledWith(expect.objectContaining({ id: SPACE }), 'me', { freshMembership: true })
  expect(s.revalidate.mock.calls.flat()).toEqual(['/spaces/studio/crm', '/spaces/studio/crm/conversations'])
})
it.each([
  ['someone signed out', { me: null }], ['someone who may not manage contacts', { edit: false }],
  ['a team without the contact tool', { crm: false }], ['a suspended Space', { status: 'suspended' }],
  ['the platform’s own people', { root: SPACE }],
])('refuses %s before anything is touched', async (_who, change) => {
  Object.assign(s, change)
  expect(await run()).toHaveProperty('error')
  expect(s.rpc).not.toHaveBeenCalled()
  expect(s.revalidate).not.toHaveBeenCalled()
})
it.each([
  ['not_found', 'no longer in this Space'], ['busy', 'still arriving'], ['in_use', 'outside this Space'], [null, 'Nothing was changed'],
])('says what to do when the answer is %s', async (data, words) => {
  s.rpc.mockResolvedValue({ data, error: null })
  expect(await run()).toEqual({ error: expect.stringContaining(words) })
})
it('says nothing changed on a fault, and refuses ids that are not ids', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  s.rpc.mockResolvedValue({ data: null, error: { code: '57014' } })
  expect(await run()).toEqual({ error: expect.stringContaining('Nothing was changed') })
  s.rpc.mockClear()
  expect(await deleteSpaceContact('x', 'studio', CONTACT)).toHaveProperty('error')
  expect(await deleteSpaceContact(SPACE, '../admin', CONTACT)).toHaveProperty('error')
  expect(s.rpc).not.toHaveBeenCalled()
})
