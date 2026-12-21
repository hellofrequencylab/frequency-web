import { beforeEach, expect, it, vi } from 'vitest'
import { myLayoutPreference } from './layout-memory'

type Row = { profile_id: string; updated_at: string; facts: { constraints: string[] }; summary?: string }
const state = vi.hoisted(() => ({
  id: 'me', loggedIn: true, impersonating: false, consent: true,
  row: null as Row | null, reads: 0, writes: 0, invalidate: vi.fn(), beforeRead: () => {}, beforeWrite: () => {},
}))
const site = vi.hoisted(() => ({ host: 'frequencylocal.com', authorize: vi.fn() }))
vi.mock('next/headers', () => ({ headers: async () => new Headers({ host: site.host }) }))
vi.mock('@/lib/sites/editor/authorization', () => ({ authorizeWebsiteEditor: site.authorize }))
vi.mock('next/cache', () => ({ revalidatePath: state.invalidate }))
vi.mock('@/lib/impersonation', () => ({ readImpersonation: async () => state.impersonating }))
vi.mock('@/lib/consent/consent', () => ({ hasConsent: async () => state.consent }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({
  auth: { getUser: async () => ({ data: { user: state.loggedIn ? { id: 'auth' } : null } }) },
  from: () => ({ select: () => ({ eq: (_field: string, user: string) => ({
    maybeSingle: async () => ({ data: user === 'auth' ? { id: state.id } : null }),
  }) }) }),
}) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({
  from(table: string) {
    if (table !== 'ai_member_context') throw new Error('unexpected storage')
    const filters: Record<string, string> = {}
    return {
      select: () => ({ eq: (_k: string, profile: string) => ({ maybeSingle: async () => {
        state.reads++
        state.beforeRead()
        return { data: state.row?.profile_id === profile ? state.row : null }
      } }) }),
      async upsert(row: Row) {
        state.beforeWrite()
        if (state.row) return { count: 0 }
        state.writes++
        state.row = row
        return { count: 1 }
      },
      update(patch: Partial<Row>) {
        return {
          eq(key: string, value: string) { filters[key] = value; return this },
          select: async () => {
            state.beforeWrite()
            const row = state.row
            if (!row || row.profile_id !== filters.profile_id || row.updated_at !== filters.updated_at) return { data: [] }
            state.writes++
            state.row = { ...row, ...patch }
            return { data: [state.row] }
          },
        }
      },
    }
  },
}) }))
beforeEach(() => {
  Object.assign(state, {
    id: 'me', loggedIn: true, impersonating: false, consent: true,
    row: null, reads: 0, writes: 0, beforeRead: () => {}, beforeWrite: () => {},
  })
  site.host = 'frequencylocal.com'
  site.authorize.mockReset()
  state.invalidate.mockClear()
})
async function checked() {
  const result = await myLayoutPreference()
  if ('error' in result) throw new Error(result.error)
  return result.data
}
const seed = () => ({ profile_id: 'me', updated_at: '2026-01-01T00:00:00Z',
  facts: { constraints: ['Private detail'] }, summary: 'Private summary' })

it('saves only a named preset, replaces it in place, then removes it without clearing other details', async () => {
  state.row = seed()
  const first = await checked()
  expect(Object.keys(first).sort()).toEqual(['layout', 'token'])
  expect(first.layout).toBeNull()
  const request = { token: first.token, layout: 'quiet', profileId: 'other', words: 'Not shared' } as const
  expect(await myLayoutPreference(request)).toMatchObject({ data: { layout: 'quiet' } })
  expect(state.row?.facts.constraints).toEqual(['Private detail', 'My preferred page layout is Centered.'])
  expect(state.row?.summary).toBeNull()
  expect(JSON.stringify(state.row)).not.toContain('Not shared')
  expect(JSON.stringify(await checked())).not.toContain('Private')
  expect(await myLayoutPreference({ token: (await checked()).token, layout: 'bold' })).toMatchObject({ data: { layout: 'bold' } })
  expect(state.row?.facts.constraints).toEqual(['Private detail', 'My preferred page layout is Bold.'])
  expect(await myLayoutPreference({ token: (await checked()).token, layout: null })).toMatchObject({ data: { layout: null } })
  expect(state.row?.facts.constraints).toEqual(['Private detail'])
  expect(state.writes).toBe(3)
  expect(state.invalidate).toHaveBeenCalledWith('/settings')
  expect(state.invalidate).not.toHaveBeenCalledWith('/settings/notifications')
})

it('rejects a stale editor after another tab saves or after an account switch', async () => {
  const first = await checked()
  state.id = 'someone-else'
  expect(await myLayoutPreference({ ...first, layout: 'bold' })).toHaveProperty('error')
  state.id = 'me'
  expect(await myLayoutPreference({ ...first, layout: 'theme' })).toMatchObject({ data: { layout: 'theme' } })
  expect(await myLayoutPreference({ ...first, layout: 'bold' })).toHaveProperty('error')
  expect(state.writes).toBe(1)
})
it('refuses a late first preference after the original record is erased', async () => {
  state.row = seed()
  const first = await checked()
  state.beforeRead = () => { if (state.reads === 3) state.row = null }
  expect(await myLayoutPreference({ ...first, layout: 'bold' })).toHaveProperty('error')
  expect(state.row).toBeNull()
  expect(state.writes).toBe(0)
})
it('does not claim success when the conditional update loses its race', async () => {
  state.row = seed()
  const first = await checked()
  state.beforeWrite = () => { state.row = null }
  expect(await myLayoutPreference({ ...first, layout: 'quiet' })).toHaveProperty('error')
  expect(state.invalidate).not.toHaveBeenCalled()
})
it('honors opt-out before, during and after a read and rejects impersonation, anonymous and malformed requests', async () => {
  const first = await checked()
  state.consent = false
  expect(await myLayoutPreference()).toHaveProperty('error')
  state.consent = true
  state.loggedIn = false
  expect(await myLayoutPreference()).toHaveProperty('error')
  state.loggedIn = true
  state.impersonating = true
  expect(await myLayoutPreference()).toHaveProperty('error')
  state.impersonating = false
  expect(await myLayoutPreference({ ...first, layout: '__proto__' as 'bold' })).toHaveProperty('error')
  expect(state.reads).toBe(1)
  state.beforeRead = () => { state.consent = false }
  expect(await myLayoutPreference({ ...first, layout: 'theme' })).toHaveProperty('error')
  expect(state.writes).toBe(0)
})
it('does not turn ordinary chat text into a layout or overwrite it', async () => {
  state.row = { ...seed(), facts: { constraints: ['My preferred page layout is Centered.'] } }
  const first = await checked()
  expect(first.layout).toBeNull()
  expect(await myLayoutPreference({ ...first, layout: 'quiet' })).toHaveProperty('error')
  expect(state.writes).toBe(0)
})

it.each(['studio.example.org', 'coastal-studio.frequencylocal.com'])('hosted editor shares only its own preset on %s', async host => {
  const first = await checked()
  await myLayoutPreference({ token: first.token, layout: 'quiet' })
  site.host = host
  state.loggedIn = false
  site.authorize.mockResolvedValue({ profileId: 'me', space: { ownerProfileId: 'someone-else' } })
  const saved = await checked()
  expect(site.authorize).toHaveBeenCalledWith(host)
  expect(saved.layout).toBe('quiet')
  expect(Object.keys(saved).sort()).toEqual(['layout', 'token'])
  site.authorize.mockResolvedValueOnce(null)
  expect(await myLayoutPreference({ ...saved, layout: null })).toHaveProperty('error')
  expect(state.writes).toBe(1)
  expect(await myLayoutPreference({ ...saved, layout: null })).toMatchObject({ data: { layout: null } })
  site.host = 'frequencylocal.com'
  state.loggedIn = true
  expect((await checked()).layout).toBeNull()
})
it('hosted editor never substitutes a Frequency session for a missing site pass', async () => {
  site.host = 'studio.example.org'
  site.authorize.mockResolvedValue(null)
  expect(await myLayoutPreference()).toHaveProperty('error')
  expect(state.reads).toBe(0)
  expect(state.writes).toBe(0)
})
it('hosted editor cannot save after a change of actor, consent or impersonation', async () => {
  site.host = 'studio.example.org'
  site.authorize.mockResolvedValue({ profileId: 'editor' })
  const change = { ...await checked(), layout: 'bold' } as const
  site.authorize.mockResolvedValueOnce({ profileId: 'another' })
  expect(await myLayoutPreference(change)).toHaveProperty('error')
  state.consent = false
  expect(await myLayoutPreference(change)).toHaveProperty('error')
  state.consent = true
  state.impersonating = true
  expect(await myLayoutPreference(change)).toHaveProperty('error')
  expect(state.writes).toBe(0)
})
it('reserved app subdomains use only the member session', async () => {
  site.host = 'studio.frequencylocal.com'
  await checked()
  expect(site.authorize).not.toHaveBeenCalled()
})
