// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SavedEpisodes } from './saved-episodes'

const load = vi.hoisted(() => vi.fn())
vi.mock('./actions', () => ({ loadBookmarks: load }))
// The account is out of reach here (signed out): the list stays in this browser, as before.
const account = vi.hoisted(() => ({ sync: vi.fn(), set: vi.fn() }))
vi.mock('@/lib/airwaves/bookmark-actions', () => ({ syncSavedEpisodes: account.sync, setEpisodeSaved: account.set }))
beforeEach(() => {
  account.sync.mockReset().mockResolvedValue(null)
  account.set.mockReset().mockResolvedValue(null)
})
vi.mock('@/components/airwaves/player', () => ({ AirwavesPlayer: () => null }))

const key = 'frequency.airwaves.saved.v1'
const ids = Array.from({ length: 9 }, (_, i) => '11111111-1111-1111-1111-11111111111' + i)

describe('Listen bookmarks', () => {
  const host = document.createElement('div')
  let root: ReturnType<typeof createRoot>
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    document.body.append(host)
    root = createRoot(host)
    localStorage.setItem(key, JSON.stringify(ids))
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    localStorage.clear()
    load.mockReset()
    vi.unstubAllGlobals()
  })

  it('keeps unavailable bookmarks until requested, with older pages untouched', async () => {
    load.mockResolvedValue([])
    await act(async () => { root.render(<SavedEpisodes />) })
    expect(load).toHaveBeenCalledWith(ids.slice(1).reverse())
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(ids)
    const remove = [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('Remove unavailable'))
    expect(remove?.textContent).toContain('(8)')
    await act(async () => { remove!.click() })
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual([ids[0]])
    expect(load).toHaveBeenLastCalledWith([ids[0]])
  })

  it('offers retry instead of cleanup when access could not be checked', async () => {
    load.mockResolvedValue(null)
    await act(async () => { root.render(<SavedEpisodes />) })
    expect(host.textContent).toContain('Try again')
    expect(host.textContent).not.toContain('Remove unavailable')
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(ids)
  })
})

// MOCKED: the account's list and the playback check are stand-ins. These prove what Listen does with
// their answers on a device that has never saved anything, and how a withdrawn episode reads.
describe('Listen bookmarks on the account', () => {
  const host = document.createElement('div')
  const synced = 'frequency.airwaves.synced.v1'
  const [drift, tide] = ids
  const episode = (id: string, title: string) => ({
    id, anchor: id, kind: 'audio' as const, src: `/api/airwaves/media/${id}/audio.mp3`, title,
    description: null, dateLabel: 'River', durationLabel: '',
  })
  let root: ReturnType<typeof createRoot>
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    document.body.append(host)
    root = createRoot(host)
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    localStorage.clear()
    load.mockReset()
    vi.unstubAllGlobals()
  })

  it('restores saved episodes on a device that has none, and says where they are kept', async () => {
    account.sync.mockResolvedValue({ ids: [drift, tide], labels: { [drift]: { title: 'Morning Drift', show: 'River' }, [tide]: { title: 'Evening Tide', show: 'River' } }, full: false })
    load.mockResolvedValue([episode(drift, 'Morning Drift'), episode(tide, 'Evening Tide')])
    await act(async () => { root.render(<SavedEpisodes />) })
    expect(account.sync).toHaveBeenCalledWith([], [])
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual([drift, tide])
    expect(JSON.parse(localStorage.getItem(synced)!)).toEqual([drift, tide])
    expect(load).toHaveBeenLastCalledWith([tide, drift])
    expect(host.textContent).toContain('Morning Drift')
    expect(host.textContent).toContain('Evening Tide')
    expect(host.textContent).toContain('Saved to your account')
    expect(host.textContent).not.toContain('unavailable')
  })

  it('names a withdrawn episode, says it is no longer available, and offers no player for it', async () => {
    localStorage.setItem(key, JSON.stringify([drift, tide]))
    localStorage.setItem(synced, JSON.stringify([drift, tide]))
    account.sync.mockResolvedValue({ ids: [drift, tide], labels: { [drift]: { title: 'Morning Drift', show: 'River' }, [tide]: { title: 'Evening Tide', show: 'River' } }, full: false })
    load.mockResolvedValue([episode(tide, 'Evening Tide')])
    await act(async () => { root.render(<SavedEpisodes />) })
    const gone = [...host.querySelectorAll('li')].find((item) => item.textContent?.includes('Morning Drift'))
    expect(gone?.textContent).toContain('River · No longer available')
    expect(gone?.querySelector('[aria-label^="Play"]')).toBeNull()
    expect(host.innerHTML).not.toContain(`/api/airwaves/media/${drift}`)
    expect(host.querySelector('[aria-label="Play Evening Tide"]')).not.toBeNull()
    expect(host.querySelector('[role="alert"]')).toBeNull()

    // Removing it here also removes it from the account: the next sync sends the agreed list without it.
    account.sync.mockResolvedValue({ ids: [tide], labels: { [tide]: { title: 'Evening Tide', show: 'River' } }, full: false })
    await act(async () => { gone!.querySelector('button')!.click() })
    expect(account.sync).toHaveBeenLastCalledWith([tide], [drift, tide])
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual([tide])
    expect(JSON.parse(localStorage.getItem(synced)!)).toEqual([tide])
    expect(host.textContent).not.toContain('Morning Drift')
  })

  it('still names an episode saved before the account kept titles', async () => {
    localStorage.setItem(key, JSON.stringify([drift]))
    account.sync.mockResolvedValue({ ids: [drift], labels: { [drift]: { title: null, show: null } }, full: false })
    load.mockResolvedValue([])
    await act(async () => { root.render(<SavedEpisodes />) })
    expect(host.textContent).toContain('Saved episode')
    expect(host.textContent).toContain('No longer available')
  })

  it('drops an episode removed on another device instead of sending it back', async () => {
    localStorage.setItem(key, JSON.stringify([drift, tide]))
    localStorage.setItem(synced, JSON.stringify([drift, tide]))
    account.sync.mockResolvedValue({ ids: [tide], labels: { [tide]: { title: 'Evening Tide', show: 'River' } }, full: false })
    load.mockResolvedValue([episode(tide, 'Evening Tide')])
    await act(async () => { root.render(<SavedEpisodes />) })
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual([tide])
    expect(load).toHaveBeenLastCalledWith([tide])
  })

  it('shows a waiting line, then an empty state that fits a signed-in account with nothing saved', async () => {
    let answer: (value: unknown) => void = () => {}
    account.sync.mockReturnValue(new Promise((resolve) => { answer = resolve }))
    await act(async () => { root.render(<SavedEpisodes />) })
    expect(host.textContent).toContain('Checking your saved episodes')
    await act(async () => { answer({ ids: [], labels: {}, full: false }) })
    expect(host.textContent).toContain('find it here on any device')
  })
})
