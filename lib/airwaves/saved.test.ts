import { describe, it, expect, beforeEach, vi } from 'vitest'
import { savedEpisodes } from './saved'

type Row = Record<string, unknown>
const fixture = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>, visible: vi.fn(), from: vi.fn(),
}))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: fixture.visible }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: vi.fn() }))
const queryClient = vi.hoisted(() => (session: boolean) => ({
  from(table: string) {
    if ((table === 'spaces') !== session) throw Error('Wrong table access')
    fixture.from(table)
    let data = fixture.tables[table]
    const query = {
      select: () => query,
      in(key: string, vs: unknown[]) { data = data.filter((r) => vs.includes(r[key])); return query },
      eq(key: string, value: unknown) { data = data.filter((r) => r[key] === value); return query },
      then(resolve: (value: { data: Row[] }) => unknown) { return resolve({ data }) },
    }
    return query
  },
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => queryClient(false) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => queryClient(true) }))
const id = '11111111-1111-1111-1111-111111111111'

describe('saved episode playback', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    fixture.visible.mockResolvedValue({ id: 's' })
    fixture.tables = {
      recordings: [{
        id, title: 'Drift', show_id: 'show', space_id: 's', visibility: 'public',
        published_at: '2023-11-14T18:00:00Z', loom_asset_id: 'a', price: { mode: 'free' },
      }],
      podcast_shows: [{ id: 'show', space_id: 's', status: 'published', feed_visibility: 'public', title: 'River' }],
      spaces: [{ id: 's', slug: 'river' }],
      library_assets: [{ id: 'a', url: 'https://media.example/drift.mp3' }],
    }
  })

  it('uses the visible Space and current source, once per id', async () => {
    expect(await savedEpisodes('me', [id, id])).toMatchObject([{ id, title: 'Drift', dateLabel: 'River', src: `/api/airwaves/media/${id}/audio.mp3` }])
    expect(fixture.visible).toHaveBeenCalledWith('river', 'me')
    fixture.visible.mockResolvedValue(null)
    expect(await savedEpisodes('me', [id])).toEqual([])
  })

  it('credits the publishing Space in player controls and keeps the show title on the episode', async () => {
    fixture.visible.mockResolvedValue({ id: 's', name: 'Rain Studio' })
    expect(await savedEpisodes('me', [id])).toMatchObject([{ spaceName: 'Rain Studio', dateLabel: 'River' }])
  })

  it.each([
    ['recordings', { visibility: 'private' }],
    ['recordings', { published_at: '2999-12-15T00:00:00Z' }],
    ['recordings', { required_entitlement: 'supporters' }],
    ['podcast_shows', { status: 'draft' }],
    ['podcast_shows', { feed_visibility: 'private' }],
    ['podcast_shows', { space_id: 'elsewhere' }],
    ['library_assets', { is_protected: true }],
    ['library_assets', { status: 'archived' }],
    ['library_assets', { expires_at: '2024-11-01' }],
  ] as [string, Row][])('does not restore revoked playback from %s %o', async (table, patch) => {
    Object.assign(fixture.tables[table][0], patch)
    expect(await savedEpisodes('me', [id])).toEqual([])
  })

  it('rejects invalid, anonymous and oversized requests before the first read', async () => {
    expect(await savedEpisodes('me', [id, 'bogus'])).toBeNull()
    expect(await savedEpisodes('', [id])).toBeNull()
    expect(await savedEpisodes('me', Array(9).fill(id))).toBeNull()
    expect(fixture.from).not.toHaveBeenCalled()
  })
})
