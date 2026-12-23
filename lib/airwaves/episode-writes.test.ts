import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeAirwavesDb } from '@/test/fixtures/airwaves-db'
import { createRecording, deleteRecording, updateRecording } from './recordings'
import { assembleShowFeed, createShow, deleteShow, updateShow } from './shows'

// MOCKED: the database and the Space permission check are stand-ins. The permission check is asked
// again on every call, so these prove what the server does with its answer: an editor of another
// Space and an editor whose seat was removed are refused, and nothing is written.

const db = vi.hoisted(() => ({ current: null as unknown as ReturnType<typeof import('@/test/fixtures/airwaves-db').fakeAirwavesDb> }))
const seats = vi.hoisted(() => ({ editors: new Map<string, Set<string>>() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => db.current.client() }))
vi.mock('@/lib/spaces/entitlements', () => ({
  getSpaceCapabilities: async (space: { id: string }, profileId: string | null, options?: { freshMembership?: boolean }) => {
    // The gate must ask for the seat as it is now. A cached read is treated as no seat.
    if (!options?.freshMembership) return { role: null, canEditProfile: false }
    const seated = !!profileId && seats.editors.get(space.id)?.has(profileId) === true
    return { role: seated ? 'editor' : null, canEditProfile: seated }
  },
}))

const PAST = '2026-01-05T00:00:00.000Z'

beforeEach(() => {
  db.current = fakeAirwavesDb()
  db.current.tables = {
    spaces: [
      { id: 'studio', slug: 'sample-studio', owner_profile_id: 'owner-a', status: 'active' },
      { id: 'second', slug: 'second-space', owner_profile_id: 'owner-b', status: 'active' },
    ],
    podcast_shows: [
      { id: 'show-a', space_id: 'studio', slug: 'river', title: 'River', status: 'published', feed_visibility: 'public' },
      { id: 'show-b', space_id: 'second', slug: 'harbor', title: 'Harbor', status: 'published', feed_visibility: 'public' },
    ],
    recordings: [{
      id: 'rec-a', space_id: 'studio', show_id: 'show-a', loom_asset_id: 'file-a', media_kind: 'audio', title: 'Morning Drift',
      visibility: 'space', published_at: null, price: { mode: 'free' }, required_entitlement: null, sort_order: 0,
    }],
    library_assets: [{ id: 'file-a', url: 'https://storage.example.test/a.mp3', mime: 'audio/mpeg', bytes: 10 }],
  }
  seats.editors = new Map([['studio', new Set(['editor-a', 'editor-a2'])], ['second', new Set(['editor-b'])]])
})

const stored = () => db.current.tables.recordings.find((row) => row.id === 'rec-a')
const feedIds = async () => (await assembleShowFeed('studio', 'river'))?.episodes.map((episode) => episode.recording.id)
const publish = (actor: string) => updateRecording(actor, 'rec-a', { visibility: 'public', publishedAt: PAST })
const withdraw = (actor: string) => updateRecording(actor, 'rec-a', { visibility: 'space', publishedAt: null })

describe('publishing and withdrawing an episode', () => {
  it('publishes once however many times it is sent, and a withdrawal leaves the feed at once', async () => {
    expect(await feedIds()).toEqual([])
    expect((await publish('editor-a')).ok).toBe(true)
    const first = { ...stored() }
    expect((await publish('editor-a')).ok).toBe(true)
    expect(stored()).toMatchObject({ visibility: first.visibility, published_at: first.published_at })
    expect(db.current.tables.recordings).toHaveLength(1)
    expect(await feedIds()).toEqual(['rec-a'])

    expect((await withdraw('editor-a')).ok).toBe(true)
    expect((await withdraw('editor-a')).ok).toBe(true)
    expect(stored()).toMatchObject({ visibility: 'space', published_at: null })
    expect(await feedIds()).toEqual([])
  })

  it('keeps the last instruction when two editors act on the same episode', async () => {
    const [a, b] = await Promise.all([publish('editor-a'), withdraw('editor-a2')])
    expect([a.ok, b.ok]).toEqual([true, true])
    expect(stored()).toMatchObject({ visibility: 'space', published_at: null })
    expect(await feedIds()).toEqual([])
    await Promise.all([withdraw('editor-a2'), publish('editor-a')])
    expect(await feedIds()).toEqual(['rec-a'])
  })

  it('takes a whole show out of its feed address when the show is withdrawn', async () => {
    await publish('editor-a')
    expect((await updateShow('editor-a', 'show-a', { status: 'archived' })).ok).toBe(true)
    expect(await assembleShowFeed('studio', 'river')).toBeNull()
    expect((await updateShow('editor-a', 'show-a', { status: 'published' })).ok).toBe(true)
    expect(await feedIds()).toEqual(['rec-a'])
  })
})

describe('an editor of another Space', () => {
  it('cannot publish, withdraw, edit or delete this Space\'s episodes and shows', async () => {
    const before = JSON.stringify(db.current.tables)
    expect(await publish('editor-b')).toMatchObject({ ok: false })
    expect(await withdraw('editor-b')).toMatchObject({ ok: false })
    expect(await deleteRecording('editor-b', 'rec-a')).toMatchObject({ ok: false })
    expect(await updateShow('editor-b', 'show-a', { status: 'archived' })).toMatchObject({ ok: false })
    expect(await deleteShow('editor-b', 'show-a')).toMatchObject({ ok: false })
    expect(await createShow('editor-b', { spaceId: 'studio', title: 'Borrowed' })).toMatchObject({ ok: false })
    expect(await createRecording('editor-b', { spaceId: 'studio', loomAssetId: 'file-a', mediaKind: 'audio', title: 'Borrowed' })).toMatchObject({ ok: false })
    expect(db.current.writes).toEqual([])
    expect(JSON.stringify(db.current.tables)).toBe(before)
  })

  it('cannot move their own recording into this Space\'s show', async () => {
    db.current.tables.recordings.push({
      id: 'rec-b', space_id: 'second', show_id: null, loom_asset_id: 'file-a', media_kind: 'audio', title: 'Harbor Notes',
      visibility: 'public', published_at: PAST, price: { mode: 'free' }, required_entitlement: null, sort_order: 0,
    })
    expect(await updateRecording('editor-b', 'rec-b', { showId: 'show-a' })).toMatchObject({ ok: false })
    expect(db.current.tables.recordings.find((row) => row.id === 'rec-b')?.show_id).toBeNull()
    expect(await createRecording('editor-b', { spaceId: 'second', loomAssetId: 'file-a', mediaKind: 'audio', title: 'Second try', showId: 'show-a' })).toMatchObject({ ok: false })
    expect(db.current.tables.recordings.some((row) => row.title === 'Second try')).toBe(false)
    expect((await updateRecording('editor-b', 'rec-b', { showId: 'show-b' })).ok).toBe(true)
    expect((await updateRecording('editor-b', 'rec-b', { showId: null })).ok).toBe(true)
  })
})

describe('an editor whose seat was removed', () => {
  it('is refused on the next request, with the earlier change left as it was', async () => {
    expect((await publish('editor-a')).ok).toBe(true)
    seats.editors.get('studio')!.delete('editor-a')
    const before = JSON.stringify(db.current.tables)
    db.current.writes.length = 0
    expect(await withdraw('editor-a')).toMatchObject({ ok: false })
    expect(await deleteRecording('editor-a', 'rec-a')).toMatchObject({ ok: false })
    expect(await updateShow('editor-a', 'show-a', { status: 'archived' })).toMatchObject({ ok: false })
    expect(await deleteShow('editor-a', 'show-a')).toMatchObject({ ok: false })
    expect(db.current.writes).toEqual([])
    expect(JSON.stringify(db.current.tables)).toBe(before)
    expect(await feedIds()).toEqual(['rec-a'])
  })

  it('is refused while the Space is suspended or archived, and allowed again once it is active', async () => {
    const studio = db.current.tables.spaces.find((row) => row.id === 'studio')!
    for (const status of ['suspended', 'archived', null]) {
      studio.status = status
      expect((await publish('editor-a')).ok).toBe(false)
      expect((await updateShow('editor-a', 'show-a', { title: 'Changed' })).ok).toBe(false)
    }
    expect(stored()).toMatchObject({ visibility: 'space', published_at: null })
    expect(db.current.tables.podcast_shows.find((row) => row.id === 'show-a')).toMatchObject({ title: 'River' })
    studio.status = 'active'
    expect((await publish('editor-a')).ok).toBe(true)
  })

  it('is refused when signed out', async () => {
    expect(await publish('')).toMatchObject({ ok: false })
    expect(await updateShow(null, 'show-a', { status: 'archived' })).toMatchObject({ ok: false })
    expect(db.current.writes).toEqual([])
  })
})
