import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeAirwavesDb } from '@/test/fixtures/airwaves-db'
import { setSavedForProfile, syncSavedForProfile } from './bookmarks'
import { mergeSavedAfterSync } from './saved-sync'

// MOCKED: the database (including a stand-in for the save function) and the playback check. The real
// function's locking and limit are proven on PostgreSQL in test/local-db/airwaves_saved_episodes.py.
// These prove the account list across two devices and two members, with the real sync logic.

const db = vi.hoisted(() => ({ current: null as unknown as ReturnType<typeof import('@/test/fixtures/airwaves-db').fakeAirwavesDb> }))
const playable = vi.hoisted(() => ({ titles: new Map<string, string>() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => db.current.client() }))
vi.mock('./saved', () => ({
  savedEpisodes: async (_profile: string, ids: string[]) =>
    ids.flatMap((id) => (playable.titles.has(id) ? [{ id, title: playable.titles.get(id), dateLabel: 'River' }] : [])),
}))

const [drift, tide, dusk] = ['1', '2', '3'].map((n) => `${n.repeat(8)}-1111-4111-8111-111111111111`)

/** One browser: its list and the list it last agreed with the account. */
function device(profile: string) {
  const state = { local: [] as string[], base: [] as string[] }
  return {
    state,
    async sync() {
      const result = await syncSavedForProfile(profile, state.local, state.base)
      if (!result) return null
      state.local = mergeSavedAfterSync(state.local, state.base, result.ids)
      state.base = result.ids
      return result
    },
  }
}

beforeEach(() => {
  db.current = fakeAirwavesDb()
  db.current.tables = { airwaves_saved_episodes: [] }
  playable.titles = new Map([[drift, 'Morning Drift'], [tide, 'Evening Tide'], [dusk, 'Dusk Notes']])
})
const rows = (profile: string) => db.current.tables.airwaves_saved_episodes.filter((row) => row.profile_id === profile)

describe('saved episodes on the account', () => {
  it('restores on a second device what the first device saved, with the names taken by the server', async () => {
    const phone = device('local-member')
    phone.state.local = [drift, tide]
    expect((await phone.sync())?.ids).toEqual([drift, tide])

    const laptop = device('local-member')
    const restored = await laptop.sync()
    expect(laptop.state.local).toEqual([drift, tide])
    expect(restored?.labels[drift]).toEqual({ title: 'Morning Drift', show: 'River' })
  })

  it('keeps one row when the same save arrives twice or from two devices at once', async () => {
    const [phone, laptop] = [device('local-member'), device('local-member')]
    phone.state.local = [drift]
    laptop.state.local = [drift]
    await Promise.all([phone.sync(), laptop.sync(), setSavedForProfile('local-member', drift, true)])
    await setSavedForProfile('local-member', drift, true)
    expect(rows('local-member')).toHaveLength(1)
    expect((await phone.sync())?.ids).toEqual([drift])
  })

  it('carries a removal from one device to the other and never sends the episode back', async () => {
    const [phone, laptop] = [device('local-member'), device('local-member')]
    phone.state.local = [drift, tide]
    await phone.sync()
    await laptop.sync()

    laptop.state.local = [tide]
    await laptop.sync()
    expect(rows('local-member').map((row) => row.recording_id)).toEqual([tide])

    await phone.sync()
    expect(phone.state.local).toEqual([tide])
    expect(rows('local-member').map((row) => row.recording_id)).toEqual([tide])
  })

  it('keeps the name of an episode that was withdrawn after it was saved', async () => {
    const phone = device('local-member')
    phone.state.local = [drift]
    await phone.sync()
    playable.titles.delete(drift)
    const laptop = device('local-member')
    expect((await laptop.sync())?.labels[drift]).toEqual({ title: 'Morning Drift', show: 'River' })
    await setSavedForProfile('local-member', drift, true)
    expect(rows('local-member')[0]).toMatchObject({ title: 'Morning Drift' })
  })

  it('stores no name the browser could supply: an episode the member cannot play is a bare pointer', async () => {
    playable.titles.delete(dusk)
    expect(await setSavedForProfile('local-member', dusk, true)).toBe(true)
    expect(rows('local-member')[0]).toMatchObject({ recording_id: dusk, title: null, show_title: null })
  })

  it('keeps each member to their own list', async () => {
    await setSavedForProfile('local-member', drift, true)
    await setSavedForProfile('second-member', tide, true)
    const other = device('second-member')
    expect((await other.sync())?.ids).toEqual([tide])
    // A list sent from one account cannot remove another account's saves.
    other.state.base = [drift, tide]
    other.state.local = []
    await other.sync()
    expect(rows('local-member').map((row) => row.recording_id)).toEqual([drift])
    expect(rows('second-member')).toEqual([])
  })

  it('reports a full account and leaves the extra save in the browser', async () => {
    db.current.tables.airwaves_saved_episodes = Array.from({ length: 200 }, (_, n) => ({
      profile_id: 'local-member', recording_id: `${String(n).padStart(8, '0')}-1111-4111-8111-111111111111`, title: null, show_title: null, saved_at: '2027-01-01T00:00:00Z',
    }))
    const phone = device('local-member')
    phone.state.local = [drift]
    const result = await phone.sync()
    expect(result?.full).toBe(true)
    expect(rows('local-member')).toHaveLength(200)
    expect(phone.state.local.at(-1)).toBe(drift)
    expect(await setSavedForProfile('local-member', tide, true)).toBe(false)
  })

  it('refuses malformed input and a missing profile without writing', async () => {
    expect(await syncSavedForProfile('', [drift], [])).toBeNull()
    expect(await syncSavedForProfile('local-member', [drift, 'nope'], [])).toBeNull()
    expect(await syncSavedForProfile('local-member', 'everything', [])).toBeNull()
    expect(await setSavedForProfile('local-member', 'nope', true)).toBeNull()
    expect(await setSavedForProfile('local-member', drift, 'yes')).toBeNull()
    expect(await setSavedForProfile('', drift, true)).toBeNull()
    expect(db.current.writes).toEqual([])
  })

  it('answers null, not an error, when the account list cannot be reached', async () => {
    db.current.client = () => ({ from: () => { throw new Error('relation does not exist') }, rpc: async () => ({ data: null, error: { message: 'missing' } }) })
    expect(await syncSavedForProfile('local-member', [drift], [])).toBeNull()
    expect(await setSavedForProfile('local-member', drift, true)).toBeNull()
  })
})
