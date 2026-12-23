import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4649. A website turned off in Settings came back online by itself when a publish scheduled earlier in
// the editor reached its time. And a practice sandbox, which Settings refuses to publish, published from the editor.

const m = vi.hoisted(() => ({ canEdit: true, patch: vi.fn(), sandbox: vi.fn(), rows: [] as unknown[], readError: null as unknown, rpc: vi.fn() }))
const client = {
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: m.readError ? null : { website_editor: m.rows.length > 1 ? m.rows.shift() : m.rows[0] ?? null }, error: m.readError }) }) }) }),
  rpc: m.rpc,
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => client }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), updateTag: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'me' }) }))
vi.mock('@/lib/spaces/store', async (original) => ({
  ...(await original<object>()), patchSpacePreferences: m.patch,
  getVisibleSpaceBySlug: async () => ({ id: 'space', slug: 'hearts', preferences: { websitePublished: true }, plan: null, domain: null, entitlements: null }),
}))
vi.mock('@/lib/spaces/entitlements', async (original) => ({
  ...(await original<object>()), getSpaceCapabilities: async () => ({ canEditProfile: m.canEdit, role: m.canEdit ? 'owner' : null }), spaceCanUseFullWebsite: () => false,
}))
vi.mock('@/lib/spaces/sandbox-guard', () => ({ sandboxRefusal: m.sandbox, isSandboxSpace: async () => false }))
vi.mock('./authorization', () => ({ authorizeWebsiteEditor: async () => ({ space: { id: 'space', slug: 'hearts' }, preferences: {}, profileId: 'me', db: client }) }))
vi.mock('@/lib/sites/site-admin', () => ({ readSiteAdminAuthor: async () => ({ name: 'Owner' }) }))
vi.mock('@/lib/sites/site-cache', () => ({ refreshSite: vi.fn() }))

const { cancelScheduledPublish } = await import('./cancel-schedule')
const { setWebsitePublished } = await import('@/app/(main)/spaces/[slug]/manage/layout/actions')
const { saveWebsiteDraft } = await import('./actions')

const state = (revision: number) => ({ v: 1, revision, draft: { theme: 'DAWN' }, published: { theme: 'DAWN' }, versions: [], scheduled: { at: '2099-01-01T00:00:00Z' } })
beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(m, { canEdit: true, rows: [state(4)], readError: null })
  m.rpc.mockResolvedValue({ data: true, error: null })
  m.patch.mockResolvedValue(true)
  m.sandbox.mockResolvedValue(null)
})

describe('turning the website off', () => {
  it('takes the scheduled publish away first and leaves the rest alone', async () => {
    expect(await setWebsitePublished('hearts', false)).not.toHaveProperty('error')
    expect(m.rpc).toHaveBeenCalledWith('save_website_editor', { p_space_id: 'space', p_expected_revision: 4, p_publish: false, p_state: { ...state(5), scheduled: null } })
    expect(m.patch).toHaveBeenCalledWith('space', { websitePublished: false })
    expect(m.rpc.mock.invocationCallOrder[0]).toBeLessThan(m.patch.mock.invocationCallOrder[0])
  })
  it('stays live and says so when the schedule cannot be cancelled', async () => {
    m.rpc.mockResolvedValue({ data: null, error: { message: 'down' } })
    expect(await setWebsitePublished('hearts', false)).toMatchObject({ error: expect.stringContaining('still live') })
    expect(m.patch).not.toHaveBeenCalled()
  })
  it('refuses somebody who may not edit, before touching anything', async () => {
    m.canEdit = false
    expect(await setWebsitePublished('hearts', false)).toMatchObject({ error: expect.any(String) })
    expect(m.rpc).not.toHaveBeenCalled()
    expect(m.patch).not.toHaveBeenCalled()
  })
})

describe('cancelScheduledPublish', () => {
  it('writes nothing when nothing is scheduled', async () => {
    m.rows = [{ ...state(4), scheduled: null }]
    expect(await cancelScheduledPublish(client, 'space')).toBe(true)
    m.rows = [null]
    expect(await cancelScheduledPublish(client, 'space')).toBe(true)
    expect(m.rpc).not.toHaveBeenCalled()
  })
  it('looks again when the editor saved in between, and gives up rather than overwrite', async () => {
    m.rows = [state(4), state(5)]
    m.rpc.mockResolvedValueOnce({ data: false, error: null })
    expect(await cancelScheduledPublish(client, 'space')).toBe(true)
    expect(m.rpc.mock.calls.map((c) => c[1].p_expected_revision)).toEqual([4, 5])
    m.rpc.mockResolvedValue({ data: false, error: null })
    expect(await cancelScheduledPublish(client, 'space')).toBe(false)
  })
  it('does not call an unread schedule cancelled', async () => {
    m.readError = { message: 'down' }
    expect(await cancelScheduledPublish(client, 'space')).toBe(false)
  })
})

it('a practice sandbox cannot publish or schedule from the editor, and can still save a draft', async () => {
  m.sandbox.mockResolvedValue('Practice only.')
  const draft = { theme: 'DAWN' as const, pages: [{ slug: 'home', label: 'Home', doc: { root: {}, content: [] }, seo: { title: '', description: '' }, comments: [] }] }
  expect(await saveWebsiteDraft('hearts.example', 0, draft, true)).toEqual({ ok: false, error: 'Practice only.' })
  expect(await saveWebsiteDraft('hearts.example', 0, draft, false, '2099-01-01T00:00:00Z')).toEqual({ ok: false, error: 'Practice only.' })
  expect(m.rpc).not.toHaveBeenCalled()
  expect(await saveWebsiteDraft('hearts.example', 0, draft)).toMatchObject({ ok: true })
})
